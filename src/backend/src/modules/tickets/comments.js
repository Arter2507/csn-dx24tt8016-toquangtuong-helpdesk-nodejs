import { slaColumns, resumeResolution } from '../sla/clock.js';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { insertEvent, saveAttachmentRows, ticketsMysql } from './mysql.repository.js';
import { canHandle, canMonitorTickets } from './ticket-access.js';
import { discardNotifications, notify, publishNotifications, publishTickets } from '../notifications/inbox.js';
import { queueEventMail } from '../notifications/mail-rules.js';
import { queueStatusMail, ticketMailStatus } from '../notifications/outgoing-mail.js';
import { chatExpiresAt } from './chat-session.js';
import { prepareAttachments } from './attachments.js';
import { hasPermission, isAdmin, isDispatcher, isTechnician } from '../organizations/permissions.js';
import { ticketParticipantScope, unitCanProcess } from './unit-scope.js';

async function visibleTicket(req) {
  const result = z.coerce.number().int().positive().safe().safeParse(req.params.ticketId);
  if (!result.success) throw new AppError(422, 'VALIDATION_ERROR');
  const ticket = await ticketsMysql.find(result.data, req.account);
  if (!ticket) throw new AppError(404, 'NOT_FOUND');
  return ticket;
}

const commentSelect = `SELECT c.id, u.full_name AS authorName, c.body, c.is_internal AS internal,
  c.is_system AS isSystem, c.kind, c.created_at AS createdAt
  FROM ticket_comments c JOIN users u ON u.id = c.author_id`;
const mapComment = ({ isSystem, ...row }) => ({ ...row, id: Number(row.id), internal: Boolean(row.internal), system: Boolean(isSystem) });

function commentInput(req, supplement) {
  const text = z.string().trim().min(1).max(5000);
  const schema = supplement
    ? z.object({ body: text, version: z.number().int().positive().safe() })
    : z.object({ body: text, internal: z.boolean().default(false), kind: z.literal('WORKLOG').optional(), mentions: z.array(z.number().int().positive().safe()).max(10).default([]) });
  const value = schema.strict().safeParse(req.body);
  if (!value.success) throw new AppError(422, 'VALIDATION_ERROR');
  return value.data;
}

async function mentionPeople(db, account, ticket, ids = []) {
  const [people] = await db.query(`SELECT m.user_id AS id, u.full_name AS name, m.role, m.access_role_id AS accessRoleId,
    r.data_scope AS dataScope, r.permissions, d.extra_permissions AS extraPermissions, d.is_active AS defaultActive
    FROM organization_members m JOIN users u ON u.id=m.user_id
    LEFT JOIN access_roles r ON r.id=m.access_role_id AND r.organization_id=m.organization_id AND r.archived_at IS NULL
    LEFT JOIN default_access_roles d ON d.organization_id=m.organization_id AND d.role=CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci
    WHERE m.organization_id=? AND m.user_id<>? AND m.status='ACTIVE' AND u.is_active=1 AND u.password_hash IS NOT NULL
    AND (m.role <> 'USER' OR m.access_role_id IS NOT NULL)${ids.length ? ' AND m.user_id IN (?)' : ''}
    ORDER BY u.full_name, m.user_id`,
  [account.organizationId, account.id, ...(ids.length ? [ids] : [])]);
  const eligible = [];
  for (const person of people) {
    person.id = Number(person.id);
    person.organizationId = account.organizationId;
    if (!hasPermission(person, 'ticket:view') || !(isAdmin(person) || isDispatcher(person) || isTechnician(person))) continue;
    // A mention may only notify someone who could already open and see the internal thread.
    if (canMonitorTickets(person) || (canHandle(person, ticket) &&
        await unitCanProcess(person, ticket.categoryId, db, ticket.handlingUnitId))) {
      const scope = ticketParticipantScope(person, 'tickets');
      const [[visible]] = await db.execute('SELECT id FROM tickets WHERE id=? AND ' + scope.sql, [ticket.id, ...scope.args]);
      if (visible) eligible.push({ id: person.id, name: person.name });
    }
  }
  return eligible;
}

async function save(req, res, supplement, share = false) {
  const ticket = await visibleTicket(req);
  const account = req.account;
  const { body, internal = false, kind = 'COMMENT', mentions = [], version = ticket.version } = commentInput(req, supplement);
  const requester = account.id === ticket.requesterId;
  const tech = canHandle(account, ticket) && ticket.canProcess;
  const staffShare = canMonitorTickets(account);
  if (share && !staffShare && (!tech || !ticket.canProcess)) throw new AppError(403, 'FORBIDDEN');
  if (share && !['NEW','IN_PROGRESS','PENDING_CUSTOMER'].includes(ticket.status)) throw new AppError(409, 'CONFLICT');
  if (supplement ? !requester : !tech && !staffShare && (!requester || internal)) throw new AppError(403, 'FORBIDDEN');
  if ((mentions.length && !internal) || (kind === 'WORKLOG' && (!tech || internal)) ||
      (req.files?.length && !supplement && kind !== 'WORKLOG')) throw new AppError(403, 'FORBIDDEN');
  const attachments = await prepareAttachments([], req.files ?? [], [], kind === 'WORKLOG');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (tech && (!staffShare || kind === 'WORKLOG')) {
      await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
      if (!await unitCanProcess(account, ticket.categoryId, conn, ticket.handlingUnitId)) throw new AppError(403, 'FORBIDDEN');
    }
    const [[current]] = await conn.execute(
      `SELECT status, version, resolved_at AS resolvedAt, closed_at AS closedAt, ${slaColumns} FROM tickets WHERE id = ? AND archived_at IS NULL FOR UPDATE`,
      [ticket.id],
    );
    if (!current || Number(current.version) !== version || (kind === 'WORKLOG' && current.status !== 'IN_PROGRESS') || (supplement && current.status !== 'PENDING_CUSTOMER')) {
      throw new AppError(409, 'CONFLICT');
    }
    if (requester && !supplement && current.status === 'PENDING_CUSTOMER') throw new AppError(409, 'SUPPLEMENT_REQUIRED');
    const expiresAt = chatExpiresAt(current);
    if (expiresAt && expiresAt.getTime() <= Date.now()) throw new AppError(409, 'CHAT_EXPIRED');
    const links = [...new Set(Array.from(body.matchAll(/(?:^|\s)\/knowledge\/(\d+)(?=\s|$)/g), match => match[1]))];
    if (links.length) {
      const [visibleLinks] = await conn.query(`SELECT id FROM knowledge_articles
        WHERE organization_id = ? AND status = 'PUBLISHED' AND archived_at IS NULL
        AND (? = 1 OR visibility = 'PUBLIC') AND id IN (?)`, [account.organizationId,internal,links]);
      if (visibleLinks.length !== links.length) throw new AppError(422, 'KB_INTERNAL_LINK');
    }
    const [result] = await conn.execute(
      'INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal, kind, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))',
      [ticket.id, account.id, body, internal, kind],
    );
    await saveAttachmentRows(conn, ticket.id, account.id, attachments, result.insertId);
    const firstResponse = !internal && !requester && !current.firstResponseAt && tech;
    if (firstResponse) {
      await conn.execute('UPDATE tickets SET first_response_at = (SELECT created_at FROM ticket_comments WHERE id = ?) WHERE id = ?',
        [result.insertId, ticket.id]);
    }
    if (kind === 'WORKLOG') {
      await conn.execute('UPDATE tickets SET updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [ticket.id]);
    }
    if (supplement) {
      await resumeResolution(conn, ticket.id, current, new Date());
      await conn.execute("UPDATE tickets SET status = 'IN_PROGRESS', version = version + 1, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [ticket.id]);
      await insertEvent(conn, ticket.id, account.id, 'STATUS_CHANGED', { status: 'PENDING_CUSTOMER' }, { status: 'IN_PROGRESS', supplemented: true });
      await queueStatusMail(conn, ticket, 'IN_PROGRESS');
    }
    const recipient = requester ? ticket.assigneeId : internal ? null : ticket.requesterId;
    const status = supplement ? 'IN_PROGRESS' : current.status;
    if (recipient && recipient !== account.id) {
      await notify(conn, { userId: recipient, ticketId: ticket.id, type: supplement ? 'INFO_RECEIVED' : 'COMMENT_ADDED', title: ticket.title, status });
    }
    if (!internal && !requester && !supplement) await queueEventMail(conn,ticket.requesterId,'TICKET_UPDATE',{
      title:ticket.title, code:ticket.code, status:ticketMailStatus(current.status), path:'/help-center/tickets/' + ticket.id + '/view',
    });
    if (mentions.length) {
      const people = await mentionPeople(conn, account, ticket, [...new Set(mentions)]);
      for (const person of people) {
        if (body.includes('@' + person.name)) {
          await notify(conn, { userId: person.id, ticketId: ticket.id, type: 'IT_MENTION', title: ticket.title });
        }
      }
    }
    const [[saved]] = await conn.execute(commentSelect + ' WHERE c.id = ?', [result.insertId]);
    await conn.commit();
    for (const file of req.files ?? []) file.committed = true;
    publishNotifications(conn);
    publishTickets(account.organizationId);
    const data = { ...mapComment(saved), attachments };
    if (firstResponse) data.firstResponseAt = data.createdAt;
    if (supplement) data.ticketUpdate = { status, version: version + 1, at: data.createdAt };
    res.status(201).json({ success: true, data, meta: null });
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    discardNotifications(conn);
    conn.release();
  }
}

export const ticketComments = {
  async mentions(req, res) {
    const ticket = await visibleTicket(req);
    if (!(canMonitorTickets(req.account) || (canHandle(req.account, ticket) && ticket.canProcess))) {
      throw new AppError(403, 'FORBIDDEN');
    }
    res.json({ success: true, data: await mentionPeople(pool, req.account, ticket), meta: null });
  },
  async list(req, res) {
    const ticket = await visibleTicket(req);
    const canReadInternal = canMonitorTickets(req.account) || canHandle(req.account, ticket) && ticket.canProcess;
    const [rows] = await pool.execute(
      commentSelect + ' WHERE c.ticket_id = ? AND (? OR c.is_internal = FALSE) ORDER BY c.id DESC LIMIT 100',
      [ticket.id, canReadInternal],
    );
    const { chatExpiresAt, status, version, firstResponseAt, resolvedAt } = ticket;
    const data = rows.reverse().map(row => ({
      ...mapComment(row), attachments: ticket.attachments.filter(file => file.commentId === Number(row.id)),
    }));
    res.json({ success: true, data, meta: { chatExpiresAt, status, version, firstResponseAt, resolvedAt } });
  },
  create: (req, res) => save(req, res, false),
  supplement: (req, res) => save(req, res, true),
  shareGuide: (req, res) => save(req, res, false, true),
};
