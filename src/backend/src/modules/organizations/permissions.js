import { AppError } from '../../shared/errors.js';

export const memberRoles = ['OWNER', 'ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER'];
const rank = new Map(memberRoles.map((role, index) => [role, index]));

export const isOwner = account => account?.role === 'OWNER';
export const isAdmin = account => isOwner(account) || account?.role === 'ADMIN';
export const isTechnician = account => account?.role === 'TECHNICIAN' || Boolean(account?.dataScope &&
  ['ticket:edit', 'ticket:claim', 'ticket:route'].some(key => hasPermission(account, key)));
export const isDispatcher = account => account?.role === 'DISPATCHER';
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');

export function requireMember(req, res, next) {
  if (req.account.status !== 'ACTIVE' || !req.account.organizationId) {
    return next(new AppError(403, 'ORGANIZATION_REQUIRED', 'Tài khoản chưa thuộc tổ chức'));
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!isAdmin(req.account)) return next(forbidden());
  next();
}

export function requireOwner(req, res, next) {
  if (!isOwner(req.account)) return next(forbidden());
  next();
}

const common = [
  'ticket:list', 'ticket:view', 'ticket:create', 'ticket:close', 'ticket:comment',
  'chat:list', 'chat:view', 'chat:create', 'chat:edit',
];
const management = [
  'ticket:archive', 'ticket:merge', 'member:list', 'member:view', 'member:create',
  'member:edit', 'department:list', 'department:create', 'department:edit', 'department:archive',
  'report:list', 'settings:sla', 'settings:numbering', 'category:manage', 'roles:manage',
];
const coordination = ['ticket:assign', 'ticket:priority', 'chat:queue', 'chat:claim', 'chat:close', 'chat:convert'];

const readGuides = ['knowledge:list'];
const work = ['task:list', 'task:edit', 'knowledge:contribute'];
const adminExtras = ['ticket:assign', 'ticket:priority', 'knowledge:review'];

export const permissionsByRole = {
  OWNER: [...common, ...management, ...readGuides, ...work, ...adminExtras],
  ADMIN: [...common, ...management, ...readGuides, ...work, ...adminExtras],
  DISPATCHER: [...common, ...coordination, ...readGuides],
  TECHNICIAN: [...common, ...readGuides, ...work, 'ticket:edit', 'ticket:claim', 'ticket:route'],
  USER: [...common, ...readGuides],
};

const extensions = management.filter(key => key !== 'roles:manage');
// Scopes govern row access independently of the capabilities chosen here.
export const customPermissions = {
  ADMIN: permissionsByRole.ADMIN,
  DISPATCHER: [...permissionsByRole.DISPATCHER, ...extensions],
  TECHNICIAN: [...permissionsByRole.TECHNICIAN, ...extensions.filter(key =>
    !['ticket:archive', 'ticket:merge', 'report:list', 'settings:sla'].includes(key))],
  USER: [...permissionsByRole.USER, ...extensions.filter(key =>
    !['ticket:archive', 'ticket:merge', 'report:list', 'settings:sla', 'category:manage'].includes(key))],
};
export const dataScopes = ['PERSONAL', 'DEPARTMENT', 'ORGANIZATION'];
export const scopedPermissions = [...new Set([
  ...common, ...readGuides, ...work, 'ticket:edit', 'ticket:claim', 'ticket:route',
  'ticket:assign', 'ticket:priority', 'ticket:archive', 'ticket:merge',
  ...extensions.filter(key => key.startsWith('member:') || key.startsWith('department:') ||
    key === 'settings:numbering' || key === 'category:manage'),
])];
export const defaultPermissions = { ...customPermissions, OWNER: permissionsByRole.OWNER };

export function effectivePermissions(account) {
  if (account?.accessRoleId != null) {
    const allowed = account.dataScope ? scopedPermissions : (customPermissions[account.role] ?? []);
    return (account.permissions ?? []).filter(key => allowed.includes(key));
  }
  if (account?.defaultActive === 0 || account?.defaultActive === false) return [];
  const role = account?.role;
  const extras = (account?.extraPermissions ?? account?.permissions ?? []).filter(key =>
    defaultPermissions[role]?.includes(key));
  return [...new Set([...(permissionsByRole[role] ?? []), ...extras])];
}

export const hasPermission = (account, key) => effectivePermissions(account).includes(key);

export const requirePermission = (...keys) => (req, res, next) => {
  if (!keys.some(key => hasPermission(req.account, key))) return next(forbidden());
  next();
};

export function canManage(actor, targetRole) {
  return rank.has(targetRole) && (isAdmin(actor)
    ? rank.get(actor.role) < rank.get(targetRole)
    : actor?.accessRoleId != null && rank.get(targetRole) > rank.get('ADMIN'));
}
