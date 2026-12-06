import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { prepareAttachments, receiveTicket, discardFailedUpload, sendStoredAttachment } from '../tickets/attachments.js';
import { publishTeamChat, technicianOnline } from '../notifications/inbox.js';
import { hasPermission, isAdmin, isDispatcher, isTechnician } from './permissions.js';

const staff = account => hasPermission(account, 'ticket:view') &&
  (isAdmin(account) || isDispatcher(account) || isTechnician(account));
const target = z.object({ kind: z.enum(['direct', 'unit']), id: z.coerce.number().int().positive().safe() });
const message = z.object({ body: z.string().trim().max(2000) }).strict();
const fileParams = target.extend({ file: z.string().regex(/^[a-f0-9]{32}$/), messageId: z.coerce.number().int().positive().safe() });
const readPosition = z.object({ messageId: z.number().int().positive().safe() }).strict();
export const teamChatRoutes = Router();

async function directory(account, db = pool) {
  const [rows] = await db.execute(`SELECT m.user_id AS id, m.role, m.unit_id AS unitId,
    m.access_role_id AS accessRoleId, u.full_name AS name,
    EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id=m.user_id AND p.avatar_mime IS NOT NULL) AS hasAvatar, r.data_scope AS dataScope, r.permissions,
    d.extra_permissions AS extraPermissions, d.is_active AS defaultActive
    FROM organization_members m JOIN users u ON u.id=m.user_id
    LEFT JOIN access_roles r ON r.id=m.access_role_id AND r.organization_id=m.organization_id AND r.archived_at IS NULL
    LEFT JOIN default_access_roles d ON d.organization_id=m.organization_id
      AND d.role=CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci
    WHERE m.organization_id=? AND m.status='ACTIVE' AND u.is_active=1 AND u.password_hash IS NOT NULL ORDER BY u.full_name, m.user_id`,
  [account.organizationId]);
  return rows.filter(staff).map(({ id, name, unitId, role, hasAvatar }) => ({
    hasAvatar: Boolean(hasAvatar),
    role,
    id: Number(id), name, unitId: unitId == null ? null : Number(unitId),
  }));
}

async function channels(account, people, db = pool) {
  const unitId = people.find(person => person.id === account.id)?.unitId;
  const [units] = await db.execute(`SELECT id, name FROM organization_units
    WHERE organization_id=? AND deleted_at IS NULL AND is_active=1 AND (? OR id=?) ORDER BY name`,
  [account.organizationId, isAdmin(account), unitId ?? null]);
  return units.map(({ id, name }) => ({ id: Number(id), name }));
}

teamChatRoutes.use((req, res, next) => {
  if (!staff(req.account)) throw new AppError(403, 'FORBIDDEN');
  next();
});

teamChatRoutes.get('/directory', async (req, res) => {
  const { account } = req;
  const people = await directory(account);
  const units = await channels(account, people);
  const [incoming] = await pool.query(`SELECT
    CASE WHEN m.unit_id IS NULL THEN 'direct' ELSE 'unit' END AS kind,
    COALESCE(m.unit_id, m.sender_id) AS targetId, MAX(m.id) AS latest
    FROM team_messages m WHERE m.organization_id=? AND m.sender_id<>?
    AND (m.recipient_id=? OR m.unit_id IN (?)) GROUP BY kind, targetId`,
  [account.organizationId, account.id, account.id, units.length ? units.map(unit => unit.id) : [0]]);
  const [reads] = await pool.execute(`SELECT kind, target_id AS targetId, message_id AS messageId
    FROM team_chat_reads WHERE organization_id=? AND user_id=?`, [account.organizationId, account.id]);
  const last = new Map(reads.map(row => [row.kind + ':' + row.targetId, Number(row.messageId)]));
  const unread = new Set(incoming.filter(row => Number(row.latest) > (last.get(row.kind + ':' + row.targetId) ?? 0))
    .map(row => row.kind + ':' + row.targetId));
  res.json({ success: true, data: {
    people: people.filter(p => p.id !== account.id).map(({ id, name, hasAvatar }) => ({
      id, name, hasAvatar, online: technicianOnline(id), unread: unread.has('direct:' + id),
    })),
    units: units.map(unit => ({
      ...unit, unread: unread.has('unit:' + unit.id),
      onlineCount: people.filter(person => person.unitId === unit.id && technicianOnline(person.id)).length,
    })),
  }, meta: null });
});

teamChatRoutes.get('/avatar/:id', validate(z.object({ id: z.coerce.number().int().positive().safe() }), 'params'), async (req, res) => {
  const { id } = req.validated.params;
  if (!(await directory(req.account)).some(person => person.id === id && person.hasAvatar)) {
    throw new AppError(404, 'NOT_FOUND');
  }
  const [[profile]] = await pool.execute(`SELECT p.avatar, p.avatar_mime AS mime
    FROM user_profiles p JOIN organization_members m ON m.user_id=p.user_id
    WHERE p.user_id=? AND m.organization_id=?`, [id, req.account.organizationId]);
  if (!profile?.avatar) throw new AppError(404, 'NOT_FOUND');
  res.set('X-Content-Type-Options', 'nosniff').type(profile.mime).send(profile.avatar);
});

async function authorize(account, kind, id) {
  const people = await directory(account);
  const available = kind === 'unit' ? await channels(account, people) : people;
  if ((kind === 'direct' && account.id === id) || !available.some(item => item.id === id)) {
    throw new AppError(404, 'NOT_FOUND');
  }
  return kind === 'direct' ? [account.id, id] :
    people.filter(person => person.unitId === id || isAdmin(person)).map(person => person.id);
}

function channelMessages(account, kind, id) {
  return kind === 'unit'
    ? { where: 'm.organization_id=? AND m.unit_id=?', args: [account.organizationId, id] }
    : {
      where: 'm.organization_id=? AND ((m.sender_id=? AND m.recipient_id=?) OR (m.sender_id=? AND m.recipient_id=?))',
      args: [account.organizationId, account.id, id, id, account.id],
    };
}

teamChatRoutes.get('/:kind/:id', validate(target, 'params'), async (req, res) => {
  const { account } = req;
  const { kind, id } = req.validated.params;
  await authorize(account, kind, id);
  const { where, args } = channelMessages(account, kind, id);
  const [rows] = await pool.execute(`SELECT m.id, m.body, m.sender_id AS senderId, u.full_name AS senderName,
    m.created_at AS createdAt, m.attachments
    FROM team_messages m JOIN users u ON u.id=m.sender_id
    WHERE ${where} ORDER BY m.id DESC LIMIT 100`, args);
  res.json({ success: true, data: rows.reverse().map(row => ({
    ...row, id: Number(row.id), senderId: Number(row.senderId), attachments: row.attachments ?? [],
  })), meta: null });
});

teamChatRoutes.put('/:kind/:id/read', validate(target, 'params'), validate(readPosition, 'body'), async (req, res) => {
  const { account } = req;
  const { kind, id } = req.validated.params;
  await authorize(account, kind, id);
  const { where, args } = channelMessages(account, kind, id);
  const [[row]] = await pool.execute('SELECT id FROM team_messages m WHERE ' + where + ' AND m.id=?',
    [...args, req.validated.body.messageId]);
  if (!row) throw new AppError(404, 'NOT_FOUND');
  await pool.execute(`INSERT INTO team_chat_reads (organization_id,user_id,kind,target_id,message_id)
    VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE message_id=GREATEST(message_id,?)`,
  [account.organizationId, account.id, kind, id, row.id, row.id]);
  res.status(204).end();
});

teamChatRoutes.get('/:kind/:id/messages/:messageId/attachments/:file', validate(fileParams, 'params'), async (req, res, next) => {
  const { account } = req;
  const { kind, id, messageId, file } = req.validated.params;
  await authorize(account, kind, id);
  const { where, args } = channelMessages(account, kind, id);
  const [[row]] = await pool.execute('SELECT attachments FROM team_messages m WHERE ' + where + ' AND m.id=?', [...args, messageId]);
  return sendStoredAttachment(row?.attachments?.find(item => item.id === file), req, res, next);
});

teamChatRoutes.post('/:kind/:id', validate(target, 'params'), async (req, res, next) => {
  const { kind, id } = req.validated.params;
  res.locals.teamRecipients = await authorize(req.account, kind, id);
  next();
}, receiveTicket, validate(message, 'body'), async (req, res) => {
  const { account } = req;
  const { kind, id } = req.validated.params;
  const attachments = await prepareAttachments([], req.files ?? [], [], true);
  const { body } = req.validated.body;
  if (!body && !attachments.length) throw new AppError(422, 'VALIDATION_ERROR');
  await pool.execute(`INSERT INTO team_messages (organization_id, sender_id, recipient_id, unit_id, body, attachments)
    VALUES (?,?,?,?,?,?)`, [account.organizationId, account.id, kind === 'direct' ? id : null,
    kind === 'unit' ? id : null, body, attachments.length ? JSON.stringify(attachments) : null]);
  for (const file of req.files ?? []) file.committed = true;
  publishTeamChat(account.organizationId, res.locals.teamRecipients);
  res.status(204).end();
}, discardFailedUpload);
