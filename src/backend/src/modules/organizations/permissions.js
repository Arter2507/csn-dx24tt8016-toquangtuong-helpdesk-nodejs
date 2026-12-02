import { AppError } from '../../shared/errors.js';

export const memberRoles = ['OWNER', 'ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER'];
const rank = new Map(memberRoles.map((role, index) => [role, index]));

export const isOwner = account => account?.role === 'OWNER';
export const isAdmin = account => isOwner(account) || account?.role === 'ADMIN';
export const isTechnician = account => account?.role === 'TECHNICIAN';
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

export const permissionsByRole = {
  OWNER: [...common, ...management, 'ticket:assign'],
  ADMIN: [...common, ...management, 'ticket:assign'],
  DISPATCHER: [...common, ...coordination],
  TECHNICIAN: [...common, 'ticket:edit'],
  USER: common,
};

// A custom role may delegate an operation only where its scope supports it.
export const customPermissions = Object.fromEntries(['USER', 'TECHNICIAN', 'DISPATCHER'].map(role => [
  role, [...permissionsByRole[role], ...management.filter(key => key !== 'roles:manage' &&
    (role === 'DISPATCHER' || !['ticket:archive', 'ticket:merge', 'report:list', 'settings:sla'].includes(key)))],
]));

export function effectivePermissions(account) {
  if (account?.accessRoleId != null) return account.permissions ?? [];
  return permissionsByRole[account?.role] ?? [];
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
