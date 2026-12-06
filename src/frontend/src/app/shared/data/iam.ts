export const memberRoles = ['ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER'] as const;
export type MemberRole = (typeof memberRoles)[number];
export const memberStatuses = ['ACTIVE', 'PENDING_ACTIVATION', 'INACTIVE', 'LOCKED'] as const;
export type MemberStatus = (typeof memberStatuses)[number];
export const memberRoleLabel = (role: MemberRole) => 'member_role_' + role.toLowerCase();
export const memberStatusLabel = (status: MemberStatus | 'DISABLED') => 'member_status_' + status.toLowerCase();

export interface Invitation {
  path: string;
  expiresAt: string;
}

export interface Member {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  employeeCode: string | null;
  department: string;
  unitId: number | null;
  position: string;
  customerTier: 'STANDARD' | 'PRIORITY';
  role: MemberRole;
  accessRoleId: number | null;
  accessRoleName: string | null;
  dataScope?: DataScope | null;
  permissions?: string[] | null;
  joinedAt?: string;
  updatedAt?: string;
  status: MemberStatus;
  hasAvatar: boolean;
  hasPassword?: boolean;
  endReason?: string | null;
  accessDelivery?: 'SENT' | 'FAILED' | 'UNAVAILABLE';
  invitation?: Invitation | null;
  invitationSentAt?: string | null;
  activationDelivery?: 'SENT' | 'FAILED' | 'UNAVAILABLE';
  birthDate?: string | null;
  gender?: 'MALE' | 'FEMALE' | null;
  personalEmail?: string | null;
  address?: string;
  managerId?: number | null;
  managerName?: string | null;
  employmentStarted?: string | null;
  employmentStatus?: 'EMPLOYED' | 'PROBATION' | 'LEFT';
}

export interface OrganizationUnit {
  id: number;
  parentId: number | null;
  name: string;
  code: string;
  isActive: boolean;
  workLocation?: string;
  updatedAt?: string | null;
  canProcessTickets?: boolean;
  scopeCategories?: number[] | null;
}

export type DataScope = 'PERSONAL' | 'DEPARTMENT' | 'ORGANIZATION';

export interface AccessRole {
  id: number;
  name: string;
  baseRole: 'USER' | 'TECHNICIAN' | 'DISPATCHER' | 'ADMIN';
  dataScope?: DataScope | null;
  taskScope?: DataScope | null;
  description: string;
  permissions: string[];
  members?: number;
}

export interface DefaultAccessRole {
  role: MemberRole;
  description: string;
  permissions: string[];
  active: boolean;
  members: number;
}

export interface AccessRoleChoices {
  roles: Pick<AccessRole, 'id' | 'name' | 'baseRole'>[];
  activeDefaults: MemberRole[];
}
export interface AccessRoleCatalog {
  roles: AccessRole[];
  available: Record<AccessRole['baseRole'], string[]>;
  permissionKeys: string[];
  system: Record<MemberRole, string[]>;
  defaultAvailable: Record<MemberRole, string[]>;
  defaults: DefaultAccessRole[];
}
