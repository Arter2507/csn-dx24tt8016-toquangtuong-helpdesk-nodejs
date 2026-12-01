export const memberRoles = ['OWNER', 'ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER'] as const;
export type MemberRole = (typeof memberRoles)[number];
export const memberStatuses = ['ACTIVE', 'PENDING_ACTIVATION', 'DISABLED'] as const;
export type MemberStatus = (typeof memberStatuses)[number];
export const memberRoleLabel = (role: MemberRole) => 'member_role_' + role.toLowerCase();
export const memberStatusLabel = (status: MemberStatus) => 'member_status_' + status.toLowerCase();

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
  joinedAt?: string;
  updatedAt?: string;
  status: MemberStatus;
  hasAvatar: boolean;
  invitation?: Invitation | null;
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

export interface AccessRole {
  id: number;
  name: string;
  baseRole: 'USER' | 'TECHNICIAN' | 'DISPATCHER';
  permissions: string[];
  members?: number;
}

export interface AccessRoleCatalog {
  roles: AccessRole[];
  available: Record<AccessRole['baseRole'], string[]>;
  system: Record<MemberRole, string[]>;
}
