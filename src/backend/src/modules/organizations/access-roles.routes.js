import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { idSchema } from '../categories/category.validator.js';
import { insertEvent } from '../tickets/mysql.repository.js';
import { publishTickets } from '../notifications/inbox.js';
import { manageOrganization } from './members.repository.js';
import {
  canManage, customPermissions, dataScopes, defaultPermissions, isAdmin, memberRoles, permissionsByRole, scopedPermissions,
  requireAdmin, requirePermission,
} from './permissions.js';

const roleCode = z.enum(memberRoles);
const params = z.object({ role: roleCode });
const description = z.string().trim().max(500);
const permissions = z.array(z.string()).max(64);
const roleInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: description.default(''),
  baseRole: z.enum(['USER', 'TECHNICIAN', 'DISPATCHER', 'ADMIN']).optional(),
  dataScope: z.enum(dataScopes).optional(),
  taskScope: z.enum(dataScopes).optional(),
  permissions,
}).strict().refine(input => Boolean(input.baseRole) !== Boolean(input.dataScope) && (!input.taskScope || Boolean(input.dataScope)) &&
  input.permissions.every(key => (input.dataScope ? scopedPermissions : customPermissions[input.baseRole] ?? []).includes(key)));
const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });
const invalid = () => new AppError(422, 'ACCESS_ROLE_INVALID');
const missing = () => new AppError(404, 'NOT_FOUND');

async function catalog(organizationId, choices = false) {
  const [[roles], [defaults], [counts]] = await Promise.all([
    pool.execute(`SELECT r.id, r.name, r.description, r.base_role AS baseRole, r.data_scope AS dataScope, r.task_scope AS taskScope, r.permissions,
      (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = r.organization_id AND m.access_role_id = r.id) AS members
      FROM access_roles r WHERE r.organization_id = ? AND r.archived_at IS NULL ORDER BY r.name, r.id`, [organizationId]),
    pool.execute(`SELECT role, description, extra_permissions AS extras, is_active AS active FROM default_access_roles
      WHERE organization_id=?`, [organizationId]),
    pool.execute(`SELECT role, COUNT(*) AS total FROM organization_members WHERE organization_id=?
      AND access_role_id IS NULL GROUP BY role`, [organizationId]),
  ]);
  const custom = roles.map(row => ({ ...row, id: Number(row.id), members: Number(row.members) }));
  const systemRoles = memberRoles.map(role => {
    const settings = defaults.find(row => row.role === role);
    return {
      role, description: settings?.description ?? '', active: settings ? Boolean(settings.active) : true,
      members: Number(counts.find(row => row.role === role)?.total ?? 0),
      permissions: [...new Set([...permissionsByRole[role], ...(settings?.extras ?? [])])],
    };
  });
  if (choices) return {
    roles: custom.map(({ id, name, baseRole }) => ({ id, name, baseRole })),
    activeDefaults: systemRoles.filter(row => row.active).map(row => row.role),
  };
  return { roles: custom, defaults: systemRoles, available: customPermissions, permissionKeys: scopedPermissions, defaultAvailable: defaultPermissions, system: permissionsByRole };
}

export const accessRoleRoutes = Router();
accessRoleRoutes.get('/choices', requirePermission('member:create', 'member:edit'), async (req, res) =>
  send(res, await catalog(req.account.organizationId, true)));
accessRoleRoutes.use(requireAdmin, requirePermission('roles:manage'));
accessRoleRoutes.get('/', async (req, res) => send(res, await catalog(req.account.organizationId)));

accessRoleRoutes.put('/default/:role', validate(params, 'params'),
  validate(z.object({ description, permissions }).strict(), 'body'), async (req, res) => {
    const { role } = req.validated.params;
    const input = req.validated.body;
    const core = permissionsByRole[role];
    if (core.some(key => !input.permissions.includes(key)) ||
        input.permissions.some(key => !defaultPermissions[role].includes(key))) throw invalid();
    await manageOrganization(req.account, async (conn, _actor, org) => {
      const [[current]] = await conn.execute(
        'SELECT extra_permissions AS extras FROM default_access_roles WHERE organization_id=? AND role=?', [org.id, role]);
      const extras = [...new Set([...(current?.extras ?? []), ...input.permissions.filter(key => !core.includes(key))])];
      await conn.execute(`INSERT INTO default_access_roles (organization_id,role,description,extra_permissions)
        VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE description=?, extra_permissions=?`,
      [org.id, role, input.description, JSON.stringify(extras), input.description, JSON.stringify(extras)]);
    });
    res.status(204).end();
  });

const state = z.object({
  active: z.boolean(),
  replacementRole: roleCode.optional(),
  replacementAccessRoleId: z.number().int().positive().safe().optional(),
}).strict().refine(row => !row.replacementRole || !row.replacementAccessRoleId);

accessRoleRoutes.put('/default/:role/state', validate(params, 'params'), validate(state, 'body'), async (req, res) => {
  const { role } = req.validated.params;
  const { active, replacementRole, replacementAccessRoleId } = req.validated.body;
  if (role === 'OWNER' || role === 'ADMIN') throw invalid();
  await manageOrganization(req.account, async (conn, actor, org) => {
    if (!active) {
      const [members] = await conn.execute(`SELECT user_id AS id FROM organization_members
        WHERE organization_id=? AND role=? AND access_role_id IS NULL ORDER BY user_id FOR UPDATE`, [org.id, role]);
      if (members.length) {
        let target = replacementRole;
        if (replacementAccessRoleId) {
          const [[custom]] = await conn.execute(`SELECT base_role AS role FROM access_roles
            WHERE organization_id=? AND id=? AND archived_at IS NULL`, [org.id, replacementAccessRoleId]);
          target = custom?.role;
        }
        if (!target) throw new AppError(409, 'ACCESS_ROLE_REPLACEMENT_REQUIRED');
        if (!canManage(actor, target) || !replacementAccessRoleId && target === role) throw invalid();
        if (!replacementAccessRoleId) {
          const [[builtIn]] = await conn.execute(
            'SELECT is_active AS active FROM default_access_roles WHERE organization_id=? AND role=?', [org.id, target]);
          if (builtIn && !builtIn.active) throw invalid();
        }
        const ids = members.map(row => row.id);
        await conn.query('UPDATE organization_members SET role=?, access_role_id=? WHERE organization_id=? AND user_id IN (?)',
          [target, replacementAccessRoleId ?? null, org.id, ids]);
        await conn.query(`UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3), updated_at=UTC_TIMESTAMP(3)
          WHERE revoked_at IS NULL AND user_id IN (?)`, [ids]);
        if (role === 'TECHNICIAN' && target !== role) {
          const [tickets] = await conn.query(`SELECT id, assignee_id AS assigneeId FROM tickets
            WHERE assignee_id IN (?) AND archived_at IS NULL AND status IN ('NEW','IN_PROGRESS','PENDING_CUSTOMER')
            AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id=?) FOR UPDATE`, [ids, org.id]);
          if (tickets.length) {
            await conn.query(`UPDATE tickets SET assignee_id=NULL, manual_routing=TRUE, version=version+1,
              updated_at=UTC_TIMESTAMP(3) WHERE id IN (?)`, [tickets.map(ticket => ticket.id)]);
            for (const ticket of tickets)
              await insertEvent(conn, ticket.id, actor.id, 'ROUTING_CHANGED', { assigneeId: ticket.assigneeId },
                { assigneeId: null, action: 'ROLE_REASSIGNED' });
          }
        }
      }
    }
    await conn.execute(`INSERT INTO default_access_roles (organization_id,role,is_active,extra_permissions)
      VALUES (?,?,?,JSON_ARRAY()) ON DUPLICATE KEY UPDATE is_active=?`, [org.id, role, active, active]);
  });
  publishTickets(req.account.organizationId);
  res.status(204).end();
});

async function save(req, res) {
  const id = req.validated.params?.id;
  const { name, description, baseRole = 'USER', dataScope = null, taskScope = null, permissions } = req.validated.body;
  const keys = [...new Set(permissions)];
  const roleId = await manageOrganization(req.account, async (conn, actor, org) => {
    if (!isAdmin(actor)) throw invalid();
    if (id) {
      const [[role]] = await conn.execute(
        'SELECT base_role AS baseRole, data_scope AS dataScope, task_scope AS taskScope FROM access_roles WHERE organization_id=? AND id=? AND archived_at IS NULL',
        [org.id, id]);
      if (!role) throw missing();
      if (role.baseRole !== baseRole || Boolean(role.dataScope) !== Boolean(dataScope)) throw new AppError(409, 'ACCESS_ROLE_SCOPE_LOCKED');
      if (baseRole === 'ADMIN' && !canManage(actor, 'ADMIN')) {
        const [[usage]] = await conn.execute('SELECT 1 FROM organization_members WHERE organization_id=? AND access_role_id=? LIMIT 1', [org.id, id]);
        if (usage) throw new AppError(403, 'FORBIDDEN');
      }
      await conn.execute('UPDATE access_roles SET name=?, description=?, data_scope=?, task_scope=?, permissions=? WHERE organization_id=? AND id=?',
        [name, description, dataScope, taskScope ?? role.taskScope, JSON.stringify(keys), org.id, id]);
      return id;
    }
    const [result] = await conn.execute('INSERT INTO access_roles (organization_id,name,description,base_role,data_scope,task_scope,permissions) VALUES (?,?,?,?,?,?,?)',
      [org.id, name, description, baseRole, dataScope, taskScope, JSON.stringify(keys)]);
    return Number(result.insertId);
  }, 'roles:manage');
  send(res, { id: roleId, name, description, baseRole, dataScope, taskScope, permissions: keys }, id ? 200 : 201);
}

accessRoleRoutes.post('/', validate(roleInput, 'body'), save);
accessRoleRoutes.put('/:id', validate(idSchema, 'params'), validate(roleInput, 'body'), save);
accessRoleRoutes.delete('/:id', validate(idSchema, 'params'), async (req, res) => {
  const { id } = req.validated.params;
  await manageOrganization(req.account, async (conn, _actor, org) => {
    const [[usage]] = await conn.execute('SELECT 1 FROM organization_members WHERE organization_id=? AND access_role_id=? LIMIT 1', [org.id, id]);
    if (usage) throw new AppError(409, 'ACCESS_ROLE_IN_USE');
    const [result] = await conn.execute(
      'UPDATE access_roles SET archived_at=UTC_TIMESTAMP(3) WHERE organization_id=? AND id=? AND archived_at IS NULL', [org.id, id]);
    if (!result.affectedRows) throw missing();
  }, 'roles:manage');
  res.status(204).end();
});
