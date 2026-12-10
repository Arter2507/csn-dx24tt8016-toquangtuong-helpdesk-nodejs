import { z } from 'zod';
import { hasPermission, requirePermission } from '../organizations/permissions.js';
import { pool } from '../../database/pool.js';
import { receiveTicket, discardFailedUpload, prepareAttachments } from './attachments.js';
import { AppError } from '../../shared/errors.js';
import { validate } from '../../middlewares/validate.js';
import { idSchema } from '../categories/category.validator.js';
import { insertEvent, ticketsMysql } from './mysql.repository.js';
import { statuses, ticketListFields } from './tickets.js';
import { canHandle, canMonitorTickets, isAdmin, isDispatcher, isTechnician } from './ticket-access.js';
import { causeCodes, resolutionCodes } from './resolution.js';
import { assignmentDueAt, awaitingAssignment } from './assignment-policy.js';
import { externalHoldReasons, pauseResolution, resumeResolution, slaColumns } from '../sla/clock.js';
import { unitCanProcess } from './unit-scope.js';
import { publishTickets } from '../notifications/inbox.js';

const id = z.number().int().positive().safe();
const version = { version: id };
const note = z.string().trim().max(2000).optional();

async function visibleTicket(req, options) {
  const ticket = await ticketsMysql.find(req.validated.params.id, req.account, options);
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu');
  return ticket;
}

function requireDispatcher(req, res, next) {
  if (!isDispatcher(req.account)) return next(new AppError(403, 'FORBIDDEN'));
  next();
}

function requireAssigner(req, res, next) {
  if (!canMonitorTickets(req.account)) return next(new AppError(403, 'FORBIDDEN'));
  next();
}

function update(schema, toChanges) {
  return [
    validate(idSchema, 'params'),
    validate(schema.strict(), 'body'),
    async (req, res) => {
      if (!hasPermission(req.account, 'ticket:view')) throw new AppError(403, 'FORBIDDEN');
      const current = await visibleTicket(req);
      const attachments = await prepareAttachments([], req.files ?? [], [], true);
      if (attachments.length && req.validated.body.toStatus !== 'RESOLVED') throw new AppError(422, 'INVALID_UPLOAD');
      const data = await ticketsMysql.update(current, toChanges(req.validated.body), req.account, attachments);
      for (const file of req.files ?? []) file.committed = true;
      if (!data) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu');
      res.json({ success: true, data, meta: null });
    },
  ];
}

export function registerTicketActions(app) {
  app.get('/api/v1/tickets/dispatch-overview', requirePermission('ticket:list'), requirePermission('chat:queue'), requireDispatcher, async (req, res) => {
    const org = req.account.organizationId;
    const scope = 'archived_at IS NULL AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)';
    const [[[counts]], [tickets], [chats]] = await Promise.all([
      pool.execute(`SELECT COUNT(CASE WHEN assignee_id IS NULL AND status IN ('NEW','IN_PROGRESS','PENDING_CUSTOMER') THEN 1 END) AS unassigned,
        COUNT(CASE WHEN ${awaitingAssignment} AND manual_routing=0 AND ${assignmentDueAt} > UTC_TIMESTAMP(3) AND ${assignmentDueAt} < TIMESTAMPADD(MINUTE, 3, UTC_TIMESTAMP(3)) THEN 1 END) AS dueSoon,
        COUNT(CASE WHEN status = 'PENDING_CUSTOMER' THEN 1 END) AS waiting FROM tickets WHERE ${scope}`, [org]),
      pool.execute(`SELECT id, display_code AS code, title, priority, IF(manual_routing, NULL, ${assignmentDueAt}) AS autoAssignAt
        FROM tickets WHERE ${scope} AND assignee_id IS NULL AND status IN ('NEW','IN_PROGRESS','PENDING_CUSTOMER')
        ORDER BY autoAssignAt IS NULL, autoAssignAt, id LIMIT 12`, [org]),
      pool.execute(`SELECT s.id, s.state, u.full_name AS requesterName, s.dispatcher_id AS dispatcherId, COUNT(*) OVER () AS total,
          SUM(s.state = 'WAITING_AGENT') OVER () AS queueTotal
        FROM live_support_sessions s JOIN users u ON u.id = s.requester_id
        WHERE s.organization_id = ? AND (s.state = 'WAITING_AGENT' OR (s.state = 'HUMAN' AND s.dispatcher_id = ?))
          AND s.last_activity_at > TIMESTAMPADD(MINUTE, -10, UTC_TIMESTAMP(3))
        ORDER BY s.state = 'WAITING_AGENT' DESC, s.last_activity_at, s.id LIMIT 12`, [org, req.account.id]),
    ]);
    res.json({ success: true, data: { ...counts, activeChats: Number(chats[0]?.total ?? 0), waitingChats: Number(chats[0]?.queueTotal ?? 0), tickets, chats }, meta: null });
  });
  app.get('/api/v1/tickets/folders', requirePermission('ticket:list'),
    validate(z.object({
      ...ticketListFields, search: z.string().trim().max(100).optional(), filter: z.enum(statuses).optional(),
    }), 'query'),
    async (req, res) => {
      if (!canMonitorTickets(req.account) && !isTechnician(req.account)) throw new AppError(403, 'FORBIDDEN');
      const data = await ticketsMysql.folders(req.account, req.validated.query);
      res.json({ success: true, data, meta: null });
    });
  app.get('/api/v1/tickets/overview-workload', requirePermission('ticket:list'), async (req, res) => {
    if (!isAdmin(req.account)) throw new AppError(403, 'FORBIDDEN');
    const org = req.account.organizationId;
    const [rows] = await pool.execute(`
      SELECT u.id, u.full_name AS name, COUNT(t.id) AS count
      FROM organization_members m JOIN users u ON u.id = m.user_id
      LEFT JOIN tickets t ON t.assignee_id = u.id AND t.archived_at IS NULL
        AND t.status IN ('NEW', 'IN_PROGRESS')
        AND t.requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)
      WHERE m.organization_id = ? AND m.role = 'TECHNICIAN' AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL
      GROUP BY u.id, u.full_name
      ORDER BY count DESC, name, u.id LIMIT 5`, [org, org]);
    res.json({ success: true, data: rows.map(row => ({ ...row, id: Number(row.id), count: Number(row.count) })), meta: null });
  });
  app.get('/api/v1/tickets/technicians', requirePermission('ticket:assign'), requireAssigner,
    validate(z.object({ categoryId: z.coerce.number().int().positive().safe() }), 'query'),
    async (req, res) => {
      const data = await ticketsMysql.technicians(req.validated.query.categoryId, req.account.organizationId);
      res.json({ success: true, data, meta: null });
    });
  const selection = z.array(z.object({ id, ...version }).strict()).min(2).max(100)
    .refine(rows => new Set(rows.map(row => row.id)).size === rows.length);
  app.post('/api/v1/tickets/batch', validate(z.object({
    selection,
    update: z.union([z.object({ assigneeId: id }).strict(), z.object({ targetId: id }).strict()]),
  }).strict(), 'body'), async (req, res) => {
    const { selection, update } = req.validated.body;
    if (!hasPermission(req.account, 'targetId' in update ? 'ticket:merge' : 'ticket:assign')) {
      throw new AppError(403, 'FORBIDDEN');
    }
    const data = await ticketsMysql.batch(selection, update, req.account);
    res.json({ success: true, data, meta: null });
  });
  app.get('/api/v1/tickets/routing-options', requirePermission('ticket:assign'), requireAssigner,
    validate(z.object({ categoryId: z.coerce.number().int().positive().safe() }), 'query'), async (req, res) => {
      const data = await ticketsMysql.routingOptions(req.validated.query.categoryId, req.account.organizationId);
      res.json({ success: true, data, meta: null });
    });
  app.get('/api/v1/tickets/handling-units', requirePermission('ticket:assign'), requireAssigner, async (req, res) => {
    const [data] = await pool.execute(`SELECT id, name FROM organization_units
      WHERE organization_id=? AND deleted_at IS NULL AND can_process_tickets=1 ORDER BY name`, [req.account.organizationId]);
    res.json({ success: true, data, meta: null });
  });

  const route = '/api/v1/tickets/:id/';
  const routing = z.object({ ...version, unitId: id.nullable(), assigneeId: id.nullable(), note }).strict();
  const transfer = z.object({ ...version, unitId: id.nullable(), note: z.string().trim().min(1).max(2000) }).strict();
  app.get(route + 'routing-options', requirePermission('ticket:assign', 'ticket:route'), validate(idSchema, 'params'), async (req, res) => {
    const ticket = await visibleTicket(req);
    const monitor = canMonitorTickets(req.account);
    if (!monitor && ticket.assigneeId !== req.account.id) throw new AppError(403, 'FORBIDDEN');
    const data = await ticketsMysql.routingOptions(ticket.categoryId, req.account.organizationId, monitor);
    res.json({ success: true, data, meta: null });
  });
  for (const [action, schema, permission] of [
    ['routing', routing, 'ticket:assign'],
    ['claim', z.object(version).strict(), 'ticket:claim'],
    ['transfer', transfer, 'ticket:route'],
  ]) {
    app.put(route + action, requirePermission(permission), validate(idSchema, 'params'), validate(schema, 'body'),
      async (req, res) => {
        const actor = req.account;
        if (action === 'routing' ? !canMonitorTickets(actor) : !isTechnician(actor)) throw new AppError(403, 'FORBIDDEN');
        const current = await visibleTicket(req, { allowClaim: action === 'claim' });
        const data = await ticketsMysql.route(current, req.validated.body, actor, action);
        res.json({ success: true, data, meta: null });
      });
  }
  app.get(route + 'assignee', requirePermission('ticket:assign'), requireAssigner, validate(idSchema, 'params'), async (req, res) => {
    const ticket = await visibleTicket(req);
    const data = await ticketsMysql.technicians(ticket.categoryId, req.account.organizationId, pool, ticket.handlingUnitId);
    res.json({ success: true, data, meta: null });
  });
  app.put(route + 'assignee', requirePermission('ticket:assign'), requireAssigner,
    ...update(z.object({ ...version, assigneeId: id.nullable() }), body => body));
  app.put(route + 'priority', requirePermission('ticket:priority'), requireAssigner,
    ...update(z.object({ ...version, priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) }), body => body));
  app.put(route + 'triage', requirePermission('ticket:assign'), requirePermission('ticket:priority'), requireAssigner,
    ...update(z.object({ ...version, priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']), assigneeId: id.nullable() }),
      body => body));
  app.put(route + 'classification', requirePermission('ticket:view'), requirePermission('category:manage'),
    validate(idSchema, 'params'), validate(z.object({ ...version, categoryId: id }).strict(), 'body'),
    async (req, res) => {
      if (!isAdmin(req.account)) throw new AppError(403, 'FORBIDDEN');
      const current = await visibleTicket(req);
      const data = await ticketsMysql.classify(current, req.validated.body, req.account);
      res.json({ success: true, data, meta: null });
    });
  app.post(route + 'transitions', requirePermission('ticket:edit', 'ticket:close'), receiveTicket, ...update(z.object({
    ...version, toStatus: z.enum(statuses), note, cause: z.string().trim().max(800).optional(),
    causeCode: z.enum(causeCodes).optional(), resolutionCode: z.enum(resolutionCodes).optional(), firstContact: z.boolean().optional(),
  }).refine(body => body.toStatus === 'RESOLVED' || !body.cause && !body.causeCode && !body.resolutionCode && body.firstContact === undefined),
  ({ toStatus, ...body }) => ({ ...body, status: toStatus })), discardFailedUpload);
  app.put(route + 'sla-hold', requirePermission('ticket:edit', 'settings:sla'), validate(idSchema, 'params'), validate(z.object({
    ...version,
    reason: z.enum(externalHoldReasons).nullable(),
    note: z.string().trim().min(1).max(2000),
  }).strict(), 'body'), async (req, res) => {
    const ticket = await visibleTicket(req);
    const account = req.account;
    if (!isAdmin(account) && !canHandle(account, ticket)) throw new AppError(403, 'FORBIDDEN');
    const { version: expected, reason, note } = req.validated.body;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (!isAdmin(account)) {
        await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
        if (!await unitCanProcess(account, ticket.categoryId, conn, ticket.handlingUnitId)) throw new AppError(403, 'FORBIDDEN');
      }
      const [[current]] = await conn.execute(`SELECT version, status, ${slaColumns}
        FROM tickets WHERE id = ? AND archived_at IS NULL FOR UPDATE`, [ticket.id]);
      if (Number(current?.version) !== expected) throw new AppError(409, 'CONFLICT');
      if (!current.resolutionDueAt || current.status !== 'IN_PROGRESS' || Boolean(current.slaHoldAt) === Boolean(reason)) {
        throw new AppError(409, 'SLA_HOLD_UNAVAILABLE');
      }
      const now = new Date();
      if (reason) await pauseResolution(conn, ticket.id, reason, now);
      else await resumeResolution(conn, ticket.id, current, now);
      await insertEvent(conn, ticket.id, account.id, reason ? 'SLA_PAUSED' : 'SLA_RESUMED',
        { reason: current.slaHoldReason }, { reason }, note);
      await conn.execute('UPDATE tickets SET version = version + 1, updated_at = ? WHERE id = ?', [now, ticket.id]);
      await conn.commit();
      publishTickets(account.organizationId);
      res.json({ success: true, data: await ticketsMysql.find(ticket.id, account), meta: null });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  });
  app.post(route + 'feedback', requirePermission('ticket:close'), validate(idSchema, 'params'), validate(z.object({
    helpful: z.boolean(), rating: z.number().int().min(1).max(5).optional(), note: z.string().trim().max(500).optional(),
  }).strict(), 'body'), async (req, res) => {
    const ticket = await visibleTicket(req);
    if (ticket.requesterId !== req.account.id) throw new AppError(403, 'FORBIDDEN');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[current]] = await conn.execute('SELECT status FROM tickets WHERE id = ? AND archived_at IS NULL FOR UPDATE', [ticket.id]);
      const [[given]] = await conn.execute("SELECT id FROM ticket_events WHERE ticket_id = ? AND event_type = 'FEEDBACK_GIVEN' LIMIT 1", [ticket.id]);
      if (current?.status !== 'CLOSED' || given) throw new AppError(409, 'CONFLICT');
      const { helpful, rating, note } = req.validated.body;
      await insertEvent(conn, ticket.id, req.account.id, 'FEEDBACK_GIVEN', null, { helpful, ...(rating ? { rating } : {}) }, note);
      await conn.commit();
      publishTickets(req.account.organizationId);
      res.json({ success: true, data: { helpful }, meta: null });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  });
  app.get(route + 'history', requirePermission('ticket:view'), validate(idSchema, 'params'), async (req, res) => {
    const ticket = await visibleTicket(req);
    const [rows] = await pool.execute(
      `SELECT e.id, e.event_type AS type, e.old_value AS oldValue, e.new_value AS newValue,
         e.note, e.created_at AS createdAt, u.full_name AS actorName
       FROM ticket_events e LEFT JOIN users u ON u.id = e.actor_id
       WHERE e.ticket_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 100`, [ticket.id],
    );
    res.json({ success: true, data: rows.reverse().map(row => ({ ...row, id: Number(row.id) })), meta: null });
  });
}
