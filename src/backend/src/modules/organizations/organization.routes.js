import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { asyncResourceRoutes } from '../../shared/async-resource.routes.js';
import { idSchema } from '../categories/category.validator.js';
import { avatarImage, receiveAvatar, saveAvatar } from '../accounts/profile.routes.js';
import { manageableMember, manageOrganization, members } from './members.repository.js';
import { memberRoles, requireAdmin, requirePermission } from './permissions.js';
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
  role: z.enum(memberRoles),
  birthDate: z.iso.date().nullable().optional(),
  gender: z.enum(['MALE','FEMALE']).nullable().optional(),
  personalEmail: email.nullable().optional(),
  address: text(255).optional(),
  managerId: z.number().int().positive().safe().nullable().optional(),
  employmentStarted: z.iso.date().nullable().optional(),
  employmentStatus: z.enum(['EMPLOYED','PROBATION','LEFT']).optional(),
}).strict();
const memberStatus = z.enum(['ACTIVE', 'PENDING_ACTIVATION', 'INACTIVE', 'LOCKED']);
const reason = text(500).min(1);
const organizationInput = z.object({
  name: text(150).min(1),
  code: text(30).toUpperCase().regex(/^[A-Z0-9_-]+$/),
  description: text(1000),
}).strict();

async function organizationInfo(id, connection = pool) {
  const [[row]] = await connection.execute(
    `SELECT o.id, o.name, o.code, o.description, o.created_at AS createdAt,
       (SELECT COUNT(*) FROM organization_members m JOIN users u ON u.id=m.user_id
        WHERE m.organization_id=o.id AND m.role='ADMIN' AND m.access_role_id IS NULL
          AND m.status='ACTIVE' AND u.is_active=1 AND u.password_hash IS NOT NULL) AS adminCount
     FROM organizations o WHERE o.id = ?`,
    [id],
  );
  return row ? { ...row, adminCount: Number(row.adminCount) } : null;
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
organizationRoutes.put('/', requireAdmin, requirePermission('organization:edit'), validate(organizationInput, 'body'), async (req, res) => {
  const { name, code, description } = req.validated.body;
  const data = await manageOrganization(req.account, async (connection, _actor, organization) => {
    await connection.execute('UPDATE organizations SET name = ?, code = ?, description = ? WHERE id = ?', [name, code, description, organization.id]);
    return organizationInfo(organization.id, connection);
  }, 'organization:edit');
  res.json({ success: true, data, meta: null });
});

export const memberRoutes = Router();

memberRoutes.patch('/batch-state', requirePermission('member:edit'), validate(batchStateSchema.extend({ reason: reason.optional() }), 'body'), async (req, res) => {
  const { ids, isActive, reason } = req.validated.body;
  const count = await members.batchState(ids, isActive, reason, req.account);
  res.json({ success: true, data: { count }, meta: null });
});
memberRoutes.post('/account-lookup', requireAdmin, requirePermission('member:create'),
  validate(z.object({ email }).strict(), 'body'), async (req, res) => {
    res.json({ success: true, data: await members.lookup(req.validated.body.email, req.account), meta: null });
  });
memberRoutes.patch('/:id/membership', requireAdmin, requirePermission('member:edit'), validate(idSchema, 'params'),
  validate(z.object({ status: z.enum(['INACTIVE', 'LOCKED']), reason }).strict(), 'body'), async (req, res) => {
    const { status, reason } = req.validated.body;
    const data = await members.end(req.validated.params.id, status, reason, req.account);
    res.json({ success: true, data, meta: null });
  });
memberRoutes.get('/manager-choices', requirePermission('member:list'), async (req,res) => {
  const [rows] = await pool.execute(`SELECT m.user_id AS id,u.full_name AS fullName,m.employee_code AS employeeCode
    FROM organization_members m JOIN users u ON u.id=m.user_id
    WHERE m.organization_id=? AND m.status='ACTIVE' AND u.is_active=1 ORDER BY u.full_name,u.id`, [req.account.organizationId]);
  res.json({success:true,data:rows.map(row=>({...row,id:Number(row.id)})),meta:null});
});
memberRoutes.post('/:id/invitation', requirePermission('member:edit'), validate(idSchema, 'params'),
  validate(z.object({ sendEmail:z.boolean().default(false) }).strict(),'body'), async (req, res) => {
  const data = await members.invite(req.validated.params.id, req.account,req.validated.body.sendEmail);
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
    if ((await manageableMember(connection, actor, id, organization.id)).hasPassword) throw new AppError(403, 'PERSONAL_IDENTITY_READ_ONLY');
    await saveAvatar(connection, id, image, mime);
  }, 'member:edit');
  res.status(204).end();
});

memberRoutes.delete('/:id/avatar', requirePermission('member:edit'), validate(idSchema, 'params'), async (req, res) => {
  const { id } = req.validated.params;
  await manageOrganization(req.account, async (connection, actor, organization) => {
    if ((await manageableMember(connection, actor, id, organization.id)).hasPassword) throw new AppError(403, 'PERSONAL_IDENTITY_READ_ONLY');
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
    sendActivation: z.boolean().optional(),
    sendAccessNotice: z.boolean().optional(),
    confirmAccount: z.object({ userId: z.number().int().positive().safe(), kind: z.enum(['LINK', 'RETURNING', 'LOCKED']) }).strict().optional(),
  }).refine(input => input.employmentStatus !== 'LEFT' && (input.sendActivation === undefined || input.unitId != null), {
    path:['unitId'], message:'Chọn phòng ban cho nhân sự',
  }),
  updateInput: employee.partial().extend({ isActive: z.boolean().optional(), endReason: reason.optional() }),
  searchable: ['fullName', 'email'],
  filters: { values: memberRoles },
  queryFields: { status: memberStatus.optional() },
}));
