import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { asyncResourceRoutes } from '../../shared/async-resource.routes.js';
import { idSchema } from '../categories/category.validator.js';
import { avatarImage, receiveAvatar, saveAvatar } from '../accounts/profile.routes.js';
import { manageableMember, manageOrganization, members } from './members.repository.js';
import { forbidden, isOwner, memberRoles, requirePermission, requireOwner } from './permissions.js';
import { batchStateSchema } from '../../shared/batch-state.js';
import { readEmployeeRule, employeeNumberRule, storeEmployeeRule, previewEmployeeCode } from './employee-numbering.js';
import { accessRoleRoutes } from './access-roles.routes.js';
import { unitRoutes } from './units.routes.js';

const text = max => z.string().trim().max(max);
const email = z.email().max(254).transform(value => value.toLowerCase());
const employee = z.object({
  fullName: text(150).min(1),
  email,
  phone: text(30),
  employeeCode: text(64).transform(code => code.toUpperCase()),
  department: text(100),
  accessRoleId: z.number().int().positive().safe().nullable().optional(),
  unitId: z.number().int().positive().safe().nullable().optional(),
  position: text(100),
  customerTier: z.enum(['STANDARD', 'PRIORITY', 'VIP']).transform(value => value === 'VIP' ? 'PRIORITY' : value).optional(),
  role: z.enum(['ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER']),
}).strict();
const memberStatus = z.enum(['ACTIVE', 'PENDING_ACTIVATION', 'DISABLED']);
const organizationInput = z.object({
  name: text(150).min(1),
  code: text(30).toUpperCase().regex(/^[A-Z0-9_-]+$/),
  description: text(1000),
}).strict();

async function organizationInfo(id, connection = pool) {
  const [[row]] = await connection.execute(
    `SELECT o.id, o.name, o.code, o.description, u.full_name AS ownerName, o.created_at AS createdAt
     FROM organizations o LEFT JOIN users u ON u.id = o.owner_id WHERE o.id = ?`,
    [id],
  );
  return row;
}

export const organizationRoutes = Router();
organizationRoutes.use('/roles', accessRoleRoutes);
organizationRoutes.use('/units', unitRoutes);
organizationRoutes.get('/employee-numbering/preview', requirePermission('member:create'), validate(z.object({
  fullName: text(150).default(''),
  unitId: z.coerce.number().int().positive().safe().optional(),
}), 'query'), async (req, res) => {
  const { fullName, unitId = null } = req.validated.query;
  const code = await previewEmployeeCode(pool, req.account.organizationId, fullName, unitId);
  res.json({ success: true, data: { code }, meta: null });
});
organizationRoutes.get('/employee-numbering', requirePermission('settings:numbering'), async (req, res) => {
  const data = await readEmployeeRule(pool, req.account.organizationId);
  res.json({ success: true, data, meta: null });
});
organizationRoutes.put('/employee-numbering', requirePermission('settings:numbering'), validate(employeeNumberRule, 'body'), async (req, res) => {
  const data = req.validated.body;
  await manageOrganization(req.account, (conn, _actor, organization) => storeEmployeeRule(conn, organization.id, data), 'settings:numbering');
  res.json({ success: true, data, meta: null });
});
organizationRoutes.get('/', requirePermission('department:list', 'member:list'), async (req, res) => {
  res.json({ success: true, data: await organizationInfo(req.account.organizationId), meta: null });
});
organizationRoutes.put('/', requireOwner, validate(organizationInput, 'body'), async (req, res) => {
  const { name, code, description } = req.validated.body;
  const data = await manageOrganization(req.account, async (connection, actor, organization) => {
    if (!isOwner(actor)) throw forbidden();
    await connection.execute('UPDATE organizations SET name = ?, code = ?, description = ? WHERE id = ?', [name, code, description, organization.id]);
    return organizationInfo(organization.id, connection);
  });
  res.json({ success: true, data, meta: null });
});

export const memberRoutes = Router();

memberRoutes.patch('/batch-state', requirePermission('member:edit'), validate(batchStateSchema, 'body'), async (req, res) => {
  const { ids, isActive } = req.validated.body;
  const count = await members.batchState(ids, isActive, req.account);
  res.json({ success: true, data: { count }, meta: null });
});
memberRoutes.post('/:id/invitation', requirePermission('member:edit'), validate(idSchema, 'params'), async (req, res) => {
  const data = await members.invite(req.validated.params.id, req.account);
  res.json({ success: true, data, meta: null });
});
memberRoutes.get('/:id/avatar', requirePermission('member:view'), validate(idSchema, 'params'), async (req, res) => {
  const [[avatar]] = await pool.execute(
    `SELECT p.avatar, p.avatar_mime AS mime FROM user_profiles p
     JOIN organization_members m ON m.user_id = p.user_id WHERE p.user_id = ? AND m.organization_id = ?`,
    [req.validated.params.id, req.account.organizationId],
  );
  if (!avatar?.avatar) throw new AppError(404, 'NOT_FOUND', 'Chưa có ảnh đại diện');
  res.set('X-Content-Type-Options', 'nosniff').type(avatar.mime).send(avatar.avatar);
});
memberRoutes.post('/:id/avatar', requirePermission('member:edit'), validate(idSchema, 'params'), receiveAvatar, async (req, res) => {
  const { id } = req.validated.params;
  const { image, mime } = avatarImage(req.file);
  await manageOrganization(req.account, async (connection, actor, organization) => {
    await manageableMember(connection, actor, id, organization.id);
    await saveAvatar(connection, id, image, mime);
  }, 'member:edit');
  res.status(204).end();
});

memberRoutes.delete('/:id/avatar', requirePermission('member:edit'), validate(idSchema, 'params'), async (req, res) => {
  const { id } = req.validated.params;
  await manageOrganization(req.account, async (connection, actor, organization) => {
    await manageableMember(connection, actor, id, organization.id);
    await connection.execute('UPDATE user_profiles SET avatar = NULL, avatar_mime = NULL WHERE user_id = ?', [id]);
  }, 'member:edit');
  res.status(204).end();
});

memberRoutes.use(asyncResourceRoutes({
  authorize: Object.fromEntries(['list', 'view', 'create', 'edit'].map(action => [action, requirePermission('member:' + action)])),
  repository: members,
  input: employee.extend({
    phone: employee.shape.phone.default(''),
    employeeCode: employee.shape.employeeCode.default(''),
    department: employee.shape.department.default(''),
    position: employee.shape.position.default(''),
  }),
  updateInput: employee.partial().extend({ isActive: z.boolean().optional() }),
  searchable: ['fullName', 'email'],
  filters: { values: memberRoles },
  queryFields: { status: memberStatus.optional() },
}));
