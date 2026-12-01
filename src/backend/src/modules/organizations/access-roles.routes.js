import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { idSchema } from '../categories/category.validator.js';
import { manageOrganization } from './members.repository.js';
import { customPermissions, permissionsByRole, requirePermission } from './permissions.js';

const roleInput = z.object({
  name: z.string().trim().min(1).max(80),
  baseRole: z.enum(['USER', 'TECHNICIAN', 'DISPATCHER']),
  permissions: z.array(z.string()).max(64),
}).strict().refine(input => input.permissions.every(key => customPermissions[input.baseRole].includes(key)));

const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });

export const accessRoleRoutes = Router();
accessRoleRoutes.get('/', requirePermission('roles:manage', 'member:create', 'member:edit'), async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id, name, base_role AS baseRole, permissions,
      (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = r.organization_id AND m.access_role_id = r.id) AS members
      FROM access_roles r WHERE r.organization_id = ? AND r.archived_at IS NULL ORDER BY name, id`,
    [req.account.organizationId],
  );
  send(res, { roles: rows.map(row => ({ ...row, id: Number(row.id), members: Number(row.members) })),
    available: customPermissions, system: permissionsByRole });
});

async function save(req, res) {
  const id = req.validated.params?.id;
  const { name, baseRole, permissions } = req.validated.body;
  const keys = [...new Set(permissions)];
  const roleId = await manageOrganization(req.account, async (conn, _actor, organization) => {
    if (id) {
      const [[role]] = await conn.execute(
        'SELECT base_role AS baseRole FROM access_roles WHERE organization_id = ? AND id = ? AND archived_at IS NULL', [organization.id, id]);
      if (!role) throw new AppError(404, 'NOT_FOUND');
      if (role.baseRole !== baseRole) throw new AppError(409, 'ACCESS_ROLE_SCOPE_LOCKED');
      await conn.execute('UPDATE access_roles SET name = ?, permissions = ? WHERE organization_id = ? AND id = ?',
        [name, JSON.stringify(keys), organization.id, id]);
      return id;
    }
    const [result] = await conn.execute('INSERT INTO access_roles (organization_id, name, base_role, permissions) VALUES (?, ?, ?, ?)',
      [organization.id, name, baseRole, JSON.stringify(keys)]);
    return Number(result.insertId);
  }, 'roles:manage');
  send(res, { id: roleId, name, baseRole, permissions: keys }, id ? 200 : 201);
}

accessRoleRoutes.post('/', requirePermission('roles:manage'), validate(roleInput, 'body'), save);
accessRoleRoutes.put('/:id', requirePermission('roles:manage'), validate(idSchema, 'params'), validate(roleInput, 'body'), save);
accessRoleRoutes.delete('/:id', requirePermission('roles:manage'), validate(idSchema, 'params'), async (req, res) => {
  const { id } = req.validated.params;
  await manageOrganization(req.account, async (conn, _actor, organization) => {
    const [[usage]] = await conn.execute('SELECT 1 FROM organization_members WHERE organization_id = ? AND access_role_id = ? LIMIT 1', [organization.id, id]);
    if (usage) throw new AppError(409, 'ACCESS_ROLE_IN_USE');
    const [result] = await conn.execute(
      'UPDATE access_roles SET archived_at = UTC_TIMESTAMP(3) WHERE organization_id = ? AND id = ? AND archived_at IS NULL', [organization.id, id]);
    if (!result.affectedRows) throw new AppError(404, 'NOT_FOUND');
  }, 'roles:manage');
  res.status(204).end();
});
