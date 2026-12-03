import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { publishTeamChat } from '../notifications/inbox.js';
import { hasPermission, isAdmin, isDispatcher, isTechnician } from './permissions.js';

const staff = account => hasPermission(account, 'ticket:view') &&
  (isAdmin(account) || isDispatcher(account) || isTechnician(account));
const target = z.object({ kind: z.enum(['direct', 'unit']), id: z.coerce.number().int().positive().safe() });
const message = z.object({ body: z.string().trim().min(1).max(2000) }).strict();
export const teamChatRoutes = Router();

async function directory(account, db = pool) {
  const [rows] = await db.execute(`SELECT m.user_id AS id, m.role, m.unit_id AS unitId,
    m.access_role_id AS accessRoleId, u.full_name AS name, r.data_scope AS dataScope, r.permissions,
    d.extra_permissions AS extraPermissions, d.is_active AS defaultActive
    FROM organization_members m JOIN users u ON u.id=m.user_id
    LEFT JOIN access_roles r ON r.id=m.access_role_id AND r.organization_id=m.organization_id AND r.archived_at IS NULL
    LEFT JOIN default_access_roles d ON d.organization_id=m.organization_id
      AND d.role=CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci
    WHERE m.organization_id=? AND u.is_active=1 AND u.password_hash IS NOT NULL ORDER BY u.full_name, m.user_id`,
  [account.organizationId]);
  return rows.filter(staff).map(({ id, name, unitId, role }) => ({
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
  const people = await directory(req.account);
  const units = await channels(req.account, people);
  res.json({ success: true, data: { people: people.filter(p => p.id !== req.account.id).map(({ id, name }) => ({ id, name })), units }, meta: null });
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

teamChatRoutes.get('/:kind/:id', validate(target, 'params'), async (req, res) => {
  const { account } = req;
  const { kind, id } = req.validated.params;
  await authorize(account, kind, id);
  const filter = kind === 'unit' ? 'm.unit_id=?' :
    '((m.sender_id=? AND m.recipient_id=?) OR (m.sender_id=? AND m.recipient_id=?))';
  const args = kind === 'unit' ? [id] : [account.id, id, id, account.id];
  const [rows] = await pool.execute(`SELECT m.id, m.body, m.sender_id AS senderId, u.full_name AS senderName, m.created_at AS createdAt
    FROM team_messages m JOIN users u ON u.id=m.sender_id
    WHERE m.organization_id=? AND ${filter} ORDER BY m.id DESC LIMIT 100`, [account.organizationId, ...args]);
  res.json({ success: true, data: rows.reverse().map(row => ({
    ...row, id: Number(row.id), senderId: Number(row.senderId),
  })), meta: null });
});

teamChatRoutes.post('/:kind/:id', validate(target, 'params'), validate(message, 'body'), async (req, res) => {
  const { account } = req;
  const { kind, id } = req.validated.params;
  const recipients = await authorize(account, kind, id);
  await pool.execute(`INSERT INTO team_messages (organization_id, sender_id, recipient_id, unit_id, body)
    VALUES (?,?,?,?,?)`, [account.organizationId, account.id, kind === 'direct' ? id : null,
    kind === 'unit' ? id : null, req.validated.body.body]);
  publishTeamChat(account.organizationId, recipients);
  res.status(204).end();
});
