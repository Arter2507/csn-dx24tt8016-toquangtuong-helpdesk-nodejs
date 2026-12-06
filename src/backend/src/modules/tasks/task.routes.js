import { queueEventMail } from '../notifications/mail-rules.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { users } from '../users/users.js';
import { idSchema } from '../categories/category.validator.js';
import { hasPermission, isAdmin, isDispatcher, isTechnician } from '../organizations/permissions.js';
import { publishTickets } from '../notifications/inbox.js';
import { tickets } from '../tickets/tickets.js';
import { ticketParticipantScope } from '../tickets/unit-scope.js';

export const demoTasks = [];
const id = z.number().int().positive().safe();
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export const taskChecklist = z.array(z.object({ title: z.string().trim().min(1).max(160), done: z.boolean() }).strict()).max(30);
const task = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(3000),
  status: z.enum(['TODO', 'DOING', 'DONE']),
  assigneeId: id.nullable(),
  dueDate: z.iso.date().nullable(),
  priority: priority.optional(),
  checklist: taskChecklist.optional(),
  personal: z.boolean().optional(),
  ticketIds: z.array(id).max(20).refine(ids => new Set(ids).size === ids.length).optional(),
}).strict();

const select = `SELECT id, title, description, status, priority, checklist, is_personal AS personal, assignee_id AS assigneeId,
  DATE_FORMAT(due_date, '%Y-%m-%d') AS dueDate, created_by AS createdBy, version FROM task_items`;
const forbidden = () => new AppError(403, 'FORBIDDEN');
const missing = () => new AppError(404, 'NOT_FOUND');
const conflict = () => new AppError(409, 'CONFLICT', 'Nhiệm vụ vừa được cập nhật');

function staff(req, res, next) {
  if (req.account && !(hasPermission(req.account, 'task:list') || isDispatcher(req.account) &&
    req.method === 'GET' && req.path === '/' && hasPermission(req.account, 'ticket:list'))) return next(forbidden());
  next();
}

async function members(req) {
  if (!req.account) return users.filter(user => user.isActive && ['ADMIN', 'TECHNICIAN'].includes(user.role))
    .map(({ id, fullName, role }) => ({ id, fullName, role }));
  const account = req.account;
  const scope = account.taskScope ?? account.dataScope;
  const assignees = scope === 'PERSONAL' ? 'AND m.user_id = ?' :
    scope === 'DEPARTMENT' ? `AND (m.user_id = ? OR m.unit_id =
      (SELECT unit_id FROM organization_members WHERE organization_id = m.organization_id AND user_id = ?))` : '';
  const args = scope === 'PERSONAL' ? [account.id] :
    scope === 'DEPARTMENT' ? [account.id, account.id] : [];
  const [rows] = await pool.execute(
    `SELECT u.id, u.full_name AS fullName, m.role, EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = u.id AND p.avatar IS NOT NULL) AS hasAvatar FROM users u
      JOIN organization_members m ON m.user_id = u.id
      LEFT JOIN access_roles a ON a.id = m.access_role_id AND a.organization_id = m.organization_id AND a.archived_at IS NULL
      WHERE m.organization_id = ? AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL
        AND (m.role IN ('ADMIN', 'TECHNICIAN', 'DISPATCHER') OR
          (a.data_scope IS NOT NULL AND JSON_CONTAINS(a.permissions, JSON_QUOTE('task:edit'))))
        ${assignees} ORDER BY u.full_name`, [account.organizationId, ...args],
  );
  return rows;
}

function taskScope(account) {
  const scope = account.taskScope ?? account.dataScope;
  const predicates = ['(is_personal = 0 OR created_by = ?)',
    'created_by IN (SELECT user_id FROM organization_members WHERE organization_id = ?)'];
  const args = [account.id, account.organizationId];
  if (!scope && !isAdmin(account)) {
    predicates.push('assignee_id = ?');
    args.push(account.id);
  } else if (scope === 'PERSONAL' || scope === 'DEPARTMENT') {
    const participants = ['created_by = ?', 'assignee_id = ?'];
    args.push(account.id, account.id);
    if (scope === 'DEPARTMENT') {
      participants.push(`EXISTS (SELECT 1 FROM organization_members colleague JOIN organization_members actor
        ON actor.organization_id = colleague.organization_id AND actor.unit_id = colleague.unit_id
        WHERE actor.user_id = ? AND actor.organization_id = ?
        AND colleague.user_id IN (task_items.assignee_id, task_items.created_by))`);
      args.push(account.id, account.organizationId);
    }
    predicates.push('(' + participants.join(' OR ') + ')');
  }
  return { sql: predicates.join(' AND '), args };
}

async function find(req, taskId, db = pool) {
  if (!req.account) return demoTasks.find(item => item.id === taskId && !item.archivedAt);
  const { sql, args } = taskScope(req.account);
  const [rows] = await db.execute(select + ` WHERE archived_at IS NULL AND id = ? AND ${sql}`, [taskId, ...args]);
  return rows[0];
}
const canEdit = (req, row) => !req.account || hasPermission(req.account, 'task:edit') &&
  (Boolean(req.account.dataScope) || isAdmin(req.account) || isTechnician(req.account) && req.account.id === row.assigneeId);
const taskView = (req, { ticketIds: _ticketIds, ...row }) => ({
  ...row,
  priority: row.priority ?? 'MEDIUM',
  checklist: typeof row.checklist === 'string' ? JSON.parse(row.checklist) : row.checklist ?? [],
  personal: Boolean(row.personal),
  canEdit: canEdit(req, row),
});

function ticketScope(req) {
  const scope = req.account.dataScope && !hasPermission(req.account, 'ticket:view')
    ? { sql: 'FALSE', args: [] }
    : !req.account.dataScope && isTechnician(req.account) ? { sql: 't.assignee_id = ?', args: [req.account.id] } :
    ticketParticipantScope(req.account, 't');
  return {
    where: `t.archived_at IS NULL AND t.requester_id IN
      (SELECT user_id FROM organization_members WHERE organization_id = ?)
      AND ${scope.sql}`,
    values: [req.account.organizationId, ...scope.args],
  };
}

const reference = 't.id, t.display_code AS code, t.title, t.status';

async function taskViews(req, rows, db = pool) {
  if (!rows.length) return [];
  if (!req.account) return rows.map(row => ({
    ...taskView(req, row),
    tickets: tickets.filter(ticket => !ticket.archivedAt && row.ticketIds?.includes(ticket.id))
      .map(({ id, code, title, status }) => ({ id, code, title, status })),
  }));
  const { where, values } = ticketScope(req);
  const [links] = await db.query(
    `SELECT l.task_id AS taskId, ${reference}
     FROM task_ticket_links l JOIN tickets t ON t.id = l.ticket_id
     WHERE l.task_id IN (?) AND ${where} ORDER BY l.ticket_id`, [rows.map(row => row.id), ...values],
  );
  const byTask = Map.groupBy(links, row => row.taskId);
  return rows.map(row => ({ ...taskView(req, row), tickets: byTask.get(row.id) ?? [] }));
}

async function linkTickets(req, conn, taskId, ids) {
  if (ids === undefined) return;
  const { where, values } = ticketScope(req);
  if (ids.length) {
    const [rows] = await conn.query(`SELECT t.id FROM tickets t WHERE t.id IN (?) AND ${where} FOR UPDATE`, [ids, ...values]);
    if (rows.length !== ids.length) throw new AppError(422, 'TASK_TICKET_INVALID');
  }
  const [existing] = await conn.execute(
    `SELECT t.id FROM task_ticket_links l JOIN tickets t ON t.id = l.ticket_id
      WHERE l.task_id = ? AND ${where}`, [taskId, ...values],
  );
  if (existing.length) {
    await conn.query('DELETE FROM task_ticket_links WHERE task_id = ? AND ticket_id IN (?)', [taskId, existing.map(row => row.id)]);
  }
  if (ids.length) await conn.query('INSERT INTO task_ticket_links (task_id, ticket_id) VALUES ?', [ids.map(id => [taskId, id])]);
}

async function transaction(operation) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await operation(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

function checkDemoLinks(ids) {
  if (ids?.some(id => !tickets.some(ticket => ticket.id === id && !ticket.archivedAt))) {
    throw new AppError(422, 'TASK_TICKET_INVALID');
  }
}

async function validateAssignee(req, assigneeId) {
  if (assigneeId !== null && !(await members(req)).some(member => member.id === assigneeId)) {
    throw new AppError(422, 'INVALID_ASSIGNEE');
  }
}

export const taskRoutes = Router();
taskRoutes.use(staff);
taskRoutes.get('/tickets', validate(z.object({ q: z.string().trim().max(100).default('') }), 'query'), async (req, res) => {
  const { q } = req.validated.query;
  const term = q.replace(/^#/, '');
  let rows;
  if (req.account) {
    const { where, values } = ticketScope(req);
    [rows] = await pool.execute(`SELECT ${reference} FROM tickets t WHERE ${where}
      AND (? = '' OR LOCATE(?, t.display_code) > 0 OR LOCATE(?, t.title) > 0)
      ORDER BY t.id DESC LIMIT 12`, [...values, term, term, term]);
  } else {
    rows = tickets.filter(ticket => !ticket.archivedAt && (String(ticket.code).toLowerCase().includes(term.toLowerCase()) ||
      ticket.title.toLowerCase().includes(term.toLowerCase()))).slice(-12)
      .map(({ id, code, title, status }) => ({ id, code, title, status }));
  }
  res.json({ success: true, data: rows, meta: null });
});
taskRoutes.get('/', async (req, res) => {
  let rows = [];
  if (!req.account) rows = demoTasks.filter(item => !item.archivedAt).reverse();
  else if (!isDispatcher(req.account)) {
    const { sql, args } = taskScope(req.account);
    [rows] = await pool.execute(select + ` WHERE archived_at IS NULL AND ${sql} ORDER BY id DESC`, args);
  }
  res.json({ success: true, data: { tasks: await taskViews(req, rows), members: await members(req) }, meta: null });
});
taskRoutes.post('/', validate(task, 'body'), async (req, res) => {
  const fields = req.validated.body;
  if (req.account && (!hasPermission(req.account, 'task:edit') || isDispatcher(req.account) ||
    (!req.account.dataScope && isTechnician(req.account) || fields.personal) && fields.assigneeId !== req.account.id)) throw forbidden();
  await validateAssignee(req, fields.assigneeId);
  const { title, description, status, dueDate, assigneeId, priority = 'MEDIUM', checklist = [], personal = false } = fields;
  let row;
  if (req.account) {
    row = await transaction(async conn => {
      const [result] = await conn.execute(
        'INSERT INTO task_items (title, description, status, due_date, assignee_id, created_by, priority, checklist, is_personal, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
        [title, description, status, dueDate, assigneeId, req.account.id, priority, JSON.stringify(checklist), personal],
      );
      await linkTickets(req, conn, result.insertId, fields.ticketIds);
      if (!personal && assigneeId !== req.account.id)
        await queueEventMail(conn,assigneeId,'TASK_SLA',{ title, path:'/admin-management/tasks' });
      return find(req, result.insertId, conn);
    });
  } else {
    checkDemoLinks(fields.ticketIds);
    row = { ...fields, id: demoTasks.reduce((max, item) => Math.max(max, item.id), 0) + 1, version: 1, createdBy: 3 };
    demoTasks.push(row);
  }
  if (req.account) publishTickets(req.account.organizationId);
  res.status(201).json({ success: true, data: (await taskViews(req, [row]))[0], meta: null });
});
taskRoutes.patch('/:id', validate(idSchema, 'params'), validate(
  task.omit({ personal: true }).partial().extend({ version: id }).strict(), 'body',
), async (req, res) => {
  const { id: taskId } = req.validated.params;
  const { version, ticketIds, ...changes } = req.validated.body;
  const previous = await find(req, taskId);
  if (!previous) throw missing();
  if (!canEdit(req, previous)) throw forbidden();
  if (version !== previous.version) throw conflict();
  const next = { ...previous, ...changes, version: version + 1 };
  if (!req.account?.dataScope && isTechnician(req.account) && next.assigneeId !== req.account.id) throw forbidden();
  if (next.assigneeId !== previous.assigneeId) {
    if (previous.personal) throw forbidden();
    await validateAssignee(req, next.assigneeId);
  }
  if (req.account) {
    await transaction(async conn => {
      const [result] = await conn.execute(
        'UPDATE task_items SET title=?, description=?, status=?, due_date=?, assignee_id=?, priority=?, checklist=?, version=version+1 WHERE id=? AND version=? AND archived_at IS NULL',
        [next.title, next.description, next.status, next.dueDate, next.assigneeId, next.priority, JSON.stringify(taskView(req, next).checklist), taskId, version],
      );
      if (!result.affectedRows) throw conflict();
      await linkTickets(req, conn, taskId, ticketIds);
      if (next.assigneeId !== previous.assigneeId && next.assigneeId !== req.account.id)
        await queueEventMail(conn,next.assigneeId,'TASK_SLA',{ title:next.title, path:'/admin-management/tasks' });
    });
  } else {
    if (previous.version !== version) throw conflict();
    checkDemoLinks(ticketIds);
    Object.assign(previous, next);
    if (ticketIds !== undefined) previous.ticketIds = ticketIds;
  }
  if (req.account) publishTickets(req.account.organizationId);
  res.json({ success: true, data: (await taskViews(req, [req.account ? next : previous]))[0], meta: null });
});

taskRoutes.delete('/:id', validate(idSchema, 'params'), validate(z.object({ version: id }).strict(), 'body'), async (req, res) => {
  const { id: taskId } = req.validated.params;
  const { version } = req.validated.body;
  const row = await find(req, taskId);
  if (!row) throw missing();
  if (!canEdit(req, row)) throw forbidden();
  if (row.version !== version) throw conflict();
  if (req.account) {
    const [result] = await pool.execute(
      'UPDATE task_items SET archived_at=CURRENT_TIMESTAMP(3), version=version+1 WHERE id=? AND version=? AND archived_at IS NULL',
      [taskId, version],
    );
    if (!result.affectedRows) throw conflict();
    publishTickets(req.account.organizationId);
  } else {
    row.archivedAt = new Date().toISOString();
    row.version += 1;
  }
  res.status(204).end();
});
