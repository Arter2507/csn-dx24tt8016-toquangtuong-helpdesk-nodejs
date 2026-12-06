import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { allocateEmployeeCode } from './employee-numbering.js';
import { deliverInvitation, issueInvitation } from './activation.js';
import { canAssignRole, canManage, forbidden, hasPermission, isAdmin } from './permissions.js';
import { mailEnabled, sendEventMail } from '../notifications/mail-rules.js';

const statusSql = `CASE
  WHEN m.status IN ('INACTIVE','LOCKED') THEN m.status
  WHEN u.is_active = 0 THEN 'LOCKED'
  WHEN m.status = 'PENDING_ACTIVATION' THEN m.status
  WHEN u.password_hash IS NULL THEN 'PENDING_ACTIVATION'
  ELSE 'ACTIVE'
END`;
const memberFrom = `FROM organization_members m JOIN users u ON u.id = m.user_id
  LEFT JOIN user_profiles p ON p.user_id=u.id
  LEFT JOIN users manager ON manager.id=m.reports_to
  LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
  LEFT JOIN access_roles r ON r.organization_id = m.organization_id AND r.id = m.access_role_id AND r.archived_at IS NULL
  LEFT JOIN default_access_roles d ON d.organization_id = m.organization_id AND d.role = CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci`;
const memberSelect = `SELECT u.id, u.email, u.full_name AS fullName, COALESCE(u.phone,'') AS phone,
  m.employee_code AS employeeCode, COALESCE(unit.name, m.department) AS department,
  m.access_role_id AS accessRoleId, r.name AS accessRoleName, r.data_scope AS dataScope, r.permissions, d.extra_permissions AS extraPermissions, d.is_active AS defaultActive, m.unit_id AS unitId, m.position, m.customer_tier AS customerTier, m.role, m.joined_at AS joinedAt, u.updated_at AS updatedAt,
  m.reports_to AS managerId, manager.full_name AS managerName,
  DATE_FORMAT(m.employment_started, '%Y-%m-%d') AS employmentStarted, m.employment_status AS employmentStatus,
  p.details->>'$.birthDate' AS birthDate, IF(u.password_hash IS NULL, p.details->>'$.gender', NULL) AS gender,
  IF(u.password_hash IS NULL, p.details->>'$.personalEmail', NULL) AS personalEmail,
  IF(u.password_hash IS NULL, p.details->>'$.address', NULL) AS address,
  ${statusSql} AS status, m.end_reason AS endReason, u.password_hash IS NOT NULL AS hasPassword,
  u.activation_expires_at AS invitationExpiresAt, u.activation_sent_at AS invitationSentAt,
  EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = u.id AND p.avatar IS NOT NULL) AS hasAvatar
  ${memberFrom}`;

function view(row) {
  return { ...row, accessRoleId: row.accessRoleId == null ? null : Number(row.accessRoleId), id: Number(row.id), managerId: row.managerId == null ? null : Number(row.managerId), unitId: row.unitId == null ? null : Number(row.unitId), isActive: row.status === 'ACTIVE', hasAvatar: Boolean(row.hasAvatar) };
}

async function findMember(connection, id, organizationId) {
  const [[member]] = await connection.execute(memberSelect + ' WHERE u.id = ? AND m.organization_id = ?', [id, organizationId]);
  return member ? view(member) : null;
}

// Serialize staff mutations and recheck the actor under the same lock as the target.
export async function manageOrganization(account, action, permission) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[organization]] = await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
    if (!organization) throw forbidden();
    const actor = await findMember(conn, account.id, organization.id);
    if (actor?.status !== 'ACTIVE' || !(permission ? hasPermission(actor, permission) : isAdmin(actor))) throw forbidden();
    const result = await action(conn, actor, organization);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'MEMBER_DUPLICATE', 'Email hoặc mã nhân viên đã được sử dụng');
    throw error;
  } finally {
    conn.release();
  }
}

export async function manageableMember(connection, actor, id, organizationId) {
  const member = await findMember(connection, id, organizationId);
  if (!member) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhân sự');
  if (actor.id === member.id || !canManage(actor, member.role) || (!isAdmin(actor) && member.accessRoleId != null)) throw forbidden();
  return member;
}

async function revokeSessions(connection, id) {
  await connection.execute(
    'UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL',
    [id],
  );
}

async function assignedUnit(connection, organizationId, data, previous = null) {
  if (data.unitId === undefined) return Object.hasOwn(data, 'department') ? null : previous;
  if (data.unitId === null || data.unitId === previous) return data.unitId;
  const [[unit]] = await connection.execute(
    'SELECT id FROM organization_units WHERE organization_id = ? AND id = ? AND is_active = 1 AND deleted_at IS NULL',
    [organizationId, data.unitId],
  );
  if (!unit) throw new AppError(422, 'UNIT_UNAVAILABLE');
  return data.unitId;
}

async function assignedRole(connection, actor, organizationId, input, previous) {
  const accessRoleId = input.accessRoleId === undefined ? previous?.accessRoleId ?? null : input.accessRoleId;
  let role = input.role ?? previous?.role;
  if (accessRoleId !== (previous?.accessRoleId ?? null) || previous?.role !== role && previous) {
    if (!hasPermission(actor, 'roles:manage')) throw forbidden();
  }
  if (accessRoleId != null) {
    const [[custom]] = await connection.execute(
      'SELECT base_role AS baseRole FROM access_roles WHERE organization_id = ? AND id = ? AND archived_at IS NULL',
      [organizationId, accessRoleId],
    );
    if (!custom) throw new AppError(422, 'ACCESS_ROLE_INVALID');
    role = custom.baseRole;
  }
  if (accessRoleId === null) {
    const [[builtIn]] = await connection.execute(
      'SELECT is_active AS active FROM default_access_roles WHERE organization_id = ? AND role = ?', [organizationId, role],
    );
    if (builtIn && !builtIn.active) throw new AppError(422, 'ACCESS_ROLE_INVALID');
  }
  return { role, accessRoleId };
}

async function savePersonnel(conn, org, id, data) {
  if (data.managerId !== undefined && data.managerId !== null) {
    const [[manager]] = await conn.execute(`WITH RECURSIVE chain AS (
      SELECT user_id,reports_to FROM organization_members WHERE organization_id=? AND user_id=? AND status='ACTIVE'
      UNION DISTINCT SELECT m.user_id,m.reports_to FROM organization_members m
      JOIN chain c ON c.reports_to=m.user_id WHERE m.organization_id=?
    ) SELECT COUNT(*) AS total, SUM(user_id=?) AS cycle FROM chain`, [org,data.managerId,org,id]);
    if (!Number(manager.total) || Number(manager.cycle)) throw new AppError(422,'MEMBER_INVALID_MANAGER');
  }
  if (['managerId','employmentStarted','employmentStatus'].some(key => data[key] !== undefined)) {
    await conn.execute(`UPDATE organization_members SET
      reports_to=IF(?, ?, reports_to), employment_started=IF(?, ?, employment_started),
      employment_status=COALESCE(?,employment_status) WHERE user_id=? AND organization_id=?`,
    [data.managerId !== undefined, data.managerId ?? null, data.employmentStarted !== undefined,
      data.employmentStarted ?? null,data.employmentStatus ?? null,id,org]);
  }
  const details = Object.fromEntries(['birthDate','gender','personalEmail','address']
    .filter(key => data[key] !== undefined).map(key=>[key,data[key]]));
  if (Object.keys(details).length) await conn.execute(`INSERT INTO user_profiles (user_id,details)
    VALUES (?,?) AS saved ON DUPLICATE KEY UPDATE details=JSON_MERGE_PATCH(user_profiles.details,saved.details)`,
  [id, JSON.stringify(details)]);
}

async function lookupAccount(conn, email, organizationId, lock = false) {
  const [[account]] = await conn.execute(
    "SELECT u.id AS userId, u.full_name AS fullName, u.phone, u.is_active AS isActive, u.password_hash IS NOT NULL AS hasPassword," +
    " p.details->>'$.birthDate' AS birthDate, p.avatar_mime IS NOT NULL AS hasAvatar" +
    " FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.email = ?" + (lock ? ' FOR UPDATE OF u' : ''),
    [email],
  );
  if (!account) return { kind: 'NEW' };
  const [[member]] = await conn.execute(
    'SELECT status, end_reason AS endReason, position, organization_id AS organizationId FROM organization_members WHERE user_id = ?',
    [account.userId],
  );
  if (!account.isActive || (member && Number(member.organizationId) !== Number(organizationId)) ||
      (member && !['LOCKED', 'INACTIVE'].includes(member.status)) || (!member && !account.hasPassword)) {
    return { kind: 'CONFLICT' };
  }
  const kind = member?.status === 'LOCKED' ? 'LOCKED' : member ? 'RETURNING' : 'LINK';
  return {
    kind, userId: Number(account.userId), fullName: account.fullName, phone: account.phone ?? '',
    birthDate: account.birthDate, hasAvatar: Boolean(account.hasAvatar), hasPassword: Boolean(account.hasPassword),
    position: member?.position ?? '', endReason: member?.endReason ?? null,
  };
}

async function endMembership(conn, actor, organizationId, member, status, reason) {
  if (!isAdmin(actor)) throw forbidden();
  if (!reason?.trim()) throw new AppError(422, 'MEMBERSHIP_REASON_REQUIRED');
  if (!['ACTIVE', 'PENDING_ACTIVATION'].includes(member.status)) {
    throw new AppError(409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
  }
  await conn.execute(
    "INSERT INTO organization_membership_periods (user_id, organization_id, department, position, role, status, end_reason, " +
    " joined_by, ended_by, joined_at, left_at)" +
    " SELECT m.user_id, m.organization_id, COALESCE(u.name, m.department), m.position, m.role, ?, ?, m.joined_by, ?, m.joined_at, UTC_TIMESTAMP(3)" +
    " FROM organization_members m LEFT JOIN organization_units u ON u.id = m.unit_id AND u.organization_id = m.organization_id" +
    " WHERE m.user_id = ? AND m.organization_id = ?",
    [status, reason, actor.id, member.id, organizationId],
  );
  await conn.execute(
    "UPDATE organization_members SET status = ?, end_reason = ?, reports_to = NULL," +
    " department = IF(? = 'INACTIVE', '', department), unit_id = IF(? = 'INACTIVE', NULL, unit_id)," +
    " employment_status = IF(? = 'INACTIVE', 'LEFT', employment_status) WHERE user_id = ? AND organization_id = ?",
    [status, reason, status, status, status, member.id, organizationId],
  );
  await conn.execute('UPDATE organization_members SET reports_to = NULL WHERE organization_id = ? AND reports_to = ?', [organizationId, member.id]);
  await conn.execute(
    'UPDATE users SET activation_token_hash = NULL, activation_expires_at = NULL, activation_password_hash = NULL, activation_sent_at = NULL WHERE id = ?',
    [member.id],
  );
}

export const members = {
  lookup(email, account) {
    if (!isAdmin(account)) throw forbidden();
    return lookupAccount(pool, email, account.organizationId);
  },
  end(id, status, reason, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const member = await manageableMember(conn, actor, id, organization.id);
      await endMembership(conn, actor, organization.id, member, status, reason);
      return findMember(conn, id, organization.id);
    }, 'member:edit');
  },
  batchState(ids, enabled, reason, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const selected = [];
      for (const id of [...ids].sort((a, b) => a - b)) {
        selected.push(await manageableMember(conn, actor, id, organization.id));
      }
      for (const member of selected) {
        if (enabled && !['ACTIVE', 'PENDING_ACTIVATION'].includes(member.status)) {
          throw new AppError(409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
        }
        if (!enabled && member.status !== 'LOCKED') await endMembership(conn, actor, organization.id, member, 'LOCKED', reason);
      }
      return selected.length;
    }, 'member:edit');
  },
  async list(query, account) {
    const clauses = ['m.organization_id = ?'];
    const args = [account.organizationId];
    if (query.search) {
      clauses.push('(LOCATE(?, u.full_name) OR LOCATE(?, u.email) OR LOCATE(?, m.employee_code))');
      args.push(query.search, query.search, query.search);
    }
    if (query.filter) {
      clauses.push('m.role = ?');
      args.push(query.filter);
    }
    if (query.status) {
      clauses.push(statusSql + ' = ?');
      args.push(query.status);
    }
    const where = ' WHERE ' + clauses.join(' AND ');
    const sort = { id: 'u.id', fullName: 'u.full_name', email: 'u.email' }[query.sortBy] ?? 'u.id';
    const direction = query.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const [[count]] = await pool.execute('SELECT COUNT(*) AS total ' + memberFrom + where, args);
    const [rows] = await pool.execute(
      memberSelect + where + ` ORDER BY ${sort} ${direction}, u.id LIMIT ? OFFSET ?`,
      [...args, query.pageSize, (query.page - 1) * query.pageSize],
    );
    return { items: rows.map(view), total: Number(count.total) };
  },
  find(id, account) {
    return findMember(pool, id, account.organizationId);
  },
  async create(data, files, account) {
    const created = await manageOrganization(account, async (conn, actor, organization) => {
      const { role, accessRoleId } = await assignedRole(conn, actor, organization.id, data);
      if (!canAssignRole(actor, role) || (!isAdmin(actor) && role !== 'USER')) throw forbidden();
      const unitId = await assignedUnit(conn, organization.id, data);
      const existing = await lookupAccount(conn, data.email, organization.id, true);
      if (existing.kind === 'CONFLICT') throw new AppError(409, 'MEMBER_DUPLICATE');
      const linked = existing.kind !== 'NEW';
      let id = existing.userId;
      if (linked) {
        if (!isAdmin(actor)) throw forbidden();
        if (!unitId) throw new AppError(422, 'UNIT_UNAVAILABLE');
        if (existing.userId !== data.confirmAccount?.userId || existing.kind !== data.confirmAccount?.kind) {
          throw new AppError(409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
        }
        if (existing.kind !== 'LINK') await manageableMember(conn, actor, id, organization.id);
      } else {
        if (data.confirmAccount) throw new AppError(409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
        const [result] = await conn.execute(
          `INSERT INTO users (email, full_name, phone, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [data.email, data.fullName, data.phone || null],
        );
        id = result.insertId;
      }
      const employeeCode = await allocateEmployeeCode(conn, organization.id, existing.fullName ?? data.fullName, unitId);
      const status = existing.hasPassword ? 'ACTIVE' : 'PENDING_ACTIVATION';
      const fields = [employeeCode, data.department, unitId, data.position, role, accessRoleId, data.customerTier ?? 'STANDARD', status, actor.id];
      if (existing.kind === 'RETURNING' || existing.kind === 'LOCKED') {
        await conn.execute(
          `UPDATE organization_members SET employee_code = ?, department = ?, unit_id = ?,
            position = ?, role = ?, access_role_id = ?, customer_tier = ?, status = ?, joined_by = ?,
            joined_at = UTC_TIMESTAMP(3), end_reason = NULL, reports_to = NULL, employment_started = NULL,
            employment_status = 'EMPLOYED' WHERE user_id = ? AND organization_id = ?`,
          [...fields, id, organization.id],
        );
      } else {
        await conn.execute(
          `INSERT INTO organization_members (organization_id, user_id, employee_code, department, unit_id, position, role,
            access_role_id, customer_tier, status, joined_by, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
          [organization.id, id, ...fields],
        );
      }
      const { managerId, employmentStarted, employmentStatus } = data;
      await savePersonnel(conn, organization.id, id, linked ? { managerId, employmentStarted, employmentStatus } : data);
      if (linked) {
        await conn.execute('DELETE FROM technician_categories WHERE user_id = ?', [id]);
        await revokeSessions(conn, id);
      }
      const invitation = existing.hasPassword || data.sendActivation === false ? null : await issueInvitation(conn, id, data.sendActivation === true);
      return { ...(await findMember(conn, id, organization.id)), invitation };
    }, 'member:create');
    if (data.sendActivation === true && created.invitation) {
      const { invitation, ...person } = created;
      const { delivery, sentAt } = await deliverInvitation(account.organizationId,person,invitation);
      return { ...person, invitationExpiresAt:invitation.expiresAt, invitationSentAt:sentAt, activationDelivery:delivery };
    }
    if (data.confirmAccount && data.sendAccessNotice && created.status === 'ACTIVE') {
      const event = 'MEMBERSHIP_GRANTED';
      let accessDelivery = 'UNAVAILABLE';
      try {
        if (await mailEnabled(account.organizationId, event)) {
          await sendEventMail(account.organizationId, event, created.email, { name: created.fullName, organization: account.organizationName });
          accessDelivery = 'SENT';
        }
      } catch {
        accessDelivery = 'FAILED';
      }
      return { ...created, accessDelivery };
    }
    return created;
  },
  update(id, changes, files, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const member = await manageableMember(conn, actor, id, organization.id);
      if (changes.isActive === false) {
        await endMembership(conn, actor, organization.id, member, 'LOCKED', changes.endReason);
        return findMember(conn, id, organization.id);
      }
      if (['LOCKED', 'INACTIVE'].includes(member.status) || changes.employmentStatus === 'LEFT') {
        throw new AppError(409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
      }
      const next = { ...member, ...changes, ...await assignedRole(conn, actor, organization.id, changes, member) };
      if (next.email !== member.email && !isAdmin(actor)) throw forbidden();
      if (!canAssignRole(actor, next.role)) throw forbidden();
      const unitId = await assignedUnit(conn, organization.id, changes, member.unitId);
      const department = changes.department ?? (changes.unitId === null ? '' : next.department);
      const emailChanged = next.email !== member.email;
      if (member.hasPassword && emailChanged) throw new AppError(403, 'PERSONAL_IDENTITY_READ_ONLY');
      if (!member.hasPassword) await conn.execute(
        `UPDATE users SET email = ?, full_name = ?, phone = ?,
          activation_token_hash = IF(?, NULL, activation_token_hash),
          activation_expires_at = IF(?, NULL, activation_expires_at),
          activation_password_hash = IF(?, NULL, activation_password_hash),
          activation_sent_at = IF(?, NULL, activation_sent_at),
          password_reset_token_hash = IF(?, NULL, password_reset_token_hash),
          password_reset_expires_at = IF(?, NULL, password_reset_expires_at), updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [next.email, next.fullName, next.phone || null, emailChanged, emailChanged, emailChanged, emailChanged, emailChanged, emailChanged, id],
      );
      await conn.execute(
        'UPDATE organization_members SET employee_code = ?, department = ?, unit_id = ?, position = ?, role = ?, access_role_id = ?, customer_tier = ? WHERE user_id = ? AND organization_id = ?',
        [member.employeeCode, department, unitId, next.position, next.role, next.accessRoleId, next.customerTier, id, organization.id],
      );
      if (emailChanged || next.role !== member.role || next.accessRoleId !== member.accessRoleId) await revokeSessions(conn, id);
      const { managerId, employmentStarted, employmentStatus } = changes;
      await savePersonnel(conn, organization.id, id, member.hasPassword ? { managerId, employmentStarted, employmentStatus } : changes);
      return findMember(conn, id, organization.id);
    }, 'member:edit');
  },
  async invite(id, account, sendEmail = false) {
    const { person, invitation } = await manageOrganization(account, async (conn, actor, organization) => {
      const member = await findMember(conn, id, organization.id);
      if (!member) throw new AppError(404, 'NOT_FOUND');
      const mayRenewAdmin = member.role === 'ADMIN' && member.status === 'PENDING_ACTIVATION' &&
        canAssignRole(actor, 'ADMIN');
      if (!mayRenewAdmin && (actor.id === member.id || !canManage(actor, member.role) ||
          (!isAdmin(actor) && member.accessRoleId != null))) throw forbidden();
      if (member.status !== 'PENDING_ACTIVATION') throw new AppError(409, 'INVITATION_UNAVAILABLE', 'Nhân sự không ở trạng thái chờ kích hoạt');
      return { person:member, invitation:await issueInvitation(conn,id,sendEmail) };
    }, 'member:edit');
    if (!sendEmail) return invitation;
    return { expiresAt:invitation.expiresAt, ...await deliverInvitation(account.organizationId,person,invitation) };
  },
};
