import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { allocateEmployeeCode } from './employee-numbering.js';
import { issueInvitation } from './activation.js';
import { canManage, forbidden, hasPermission, isAdmin } from './permissions.js';

const statusSql = `CASE
  WHEN u.is_active = 0 THEN 'DISABLED'
  WHEN u.password_hash IS NULL THEN 'PENDING_ACTIVATION'
  ELSE 'ACTIVE'
END`;
const memberFrom = `FROM organization_members m JOIN users u ON u.id = m.user_id
  LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
  LEFT JOIN access_roles r ON r.organization_id = m.organization_id AND r.id = m.access_role_id AND r.archived_at IS NULL
  LEFT JOIN default_access_roles d ON d.organization_id = m.organization_id AND d.role = CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci`;
const memberSelect = `SELECT u.id, u.email, u.full_name AS fullName, COALESCE(u.phone,'') AS phone,
  m.employee_code AS employeeCode, COALESCE(unit.name, m.department) AS department,
  m.access_role_id AS accessRoleId, r.name AS accessRoleName, r.data_scope AS dataScope, r.permissions, d.extra_permissions AS extraPermissions, d.is_active AS defaultActive, m.unit_id AS unitId, m.position, m.customer_tier AS customerTier, m.role, m.joined_at AS joinedAt, u.updated_at AS updatedAt,
  ${statusSql} AS status, u.activation_expires_at AS invitationExpiresAt,
  EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = u.id AND p.avatar IS NOT NULL) AS hasAvatar
  ${memberFrom}`;

function view(row) {
  return { ...row, accessRoleId: row.accessRoleId == null ? null : Number(row.accessRoleId), id: Number(row.id), unitId: row.unitId == null ? null : Number(row.unitId), isActive: row.status === 'ACTIVE', hasAvatar: Boolean(row.hasAvatar) };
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
    const [[organization]] = await conn.execute('SELECT id, owner_id AS ownerId FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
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

export const members = {
  batchState(ids, enabled, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const selected = [];
      for (const id of [...ids].sort((a, b) => a - b)) {
        selected.push(await manageableMember(conn, actor, id, organization.id));
      }
      for (const member of selected) {
        if (enabled === (member.status !== 'DISABLED')) continue;
        await conn.execute(
          `UPDATE users SET is_active = ?, activation_token_hash = NULL, activation_expires_at = NULL,
           password_reset_token_hash = NULL, password_reset_expires_at = NULL,
           updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [enabled, member.id],
        );
        if (!enabled) await revokeSessions(conn, member.id);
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
  create(data, files, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const { role, accessRoleId } = await assignedRole(conn, actor, organization.id, data);
      if (!canManage(actor, role) || (!isAdmin(actor) && role !== 'USER')) throw forbidden();
      const unitId = await assignedUnit(conn, organization.id, data);
      const [[existing]] = await conn.execute('SELECT id, is_active AS isActive, password_hash IS NOT NULL AS activated FROM users WHERE email = ? FOR UPDATE', [data.email]);
      let id = existing?.id;
      if (existing) {
        const [[membership]] = await conn.execute('SELECT user_id FROM organization_members WHERE user_id = ?', [id]);
        if (membership || !existing.isActive || !existing.activated) {
          throw new AppError(409, 'MEMBER_DUPLICATE', 'Email đã được dùng trong tổ chức');
        }
        await conn.execute('UPDATE users SET full_name = ?, phone = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [data.fullName, data.phone || null, id]);
        await revokeSessions(conn, id);
      } else {
        const [result] = await conn.execute(
          `INSERT INTO users (email, full_name, phone, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [data.email, data.fullName, data.phone || null],
        );
        id = result.insertId;
      }
      const employeeCode = await allocateEmployeeCode(conn, organization.id, data.fullName, unitId);
      await conn.execute(
        `INSERT INTO organization_members (organization_id, user_id, employee_code, department, unit_id, position, role, access_role_id, customer_tier, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [organization.id, id, employeeCode, data.department, unitId, data.position, role, accessRoleId, data.customerTier ?? 'STANDARD'],
      );
      const invitation = existing ? null : await issueInvitation(conn, id);
      return { ...(await findMember(conn, id, organization.id)), invitation };
    }, 'member:create');
  },
  update(id, changes, files, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const member = await manageableMember(conn, actor, id, organization.id);
      const next = { ...member, ...changes, ...await assignedRole(conn, actor, organization.id, changes, member) };
      if (next.email !== member.email && !isAdmin(actor)) throw forbidden();
      if (!canManage(actor, next.role)) throw forbidden();
      const unitId = await assignedUnit(conn, organization.id, changes, member.unitId);
      const department = changes.department ?? (changes.unitId === null ? '' : next.department);
      const enabled = changes.isActive ?? (member.status !== 'DISABLED');
      const emailChanged = next.email !== member.email;
      const revokeInvitation = emailChanged || !enabled;
      await conn.execute(
        `UPDATE users SET email = ?, full_name = ?, phone = ?, is_active = ?,
          activation_token_hash = IF(?, NULL, activation_token_hash),
          activation_expires_at = IF(?, NULL, activation_expires_at),
          password_reset_token_hash = IF(?, NULL, password_reset_token_hash),
          password_reset_expires_at = IF(?, NULL, password_reset_expires_at), updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [next.email, next.fullName, next.phone || null, enabled, revokeInvitation, revokeInvitation, revokeInvitation, revokeInvitation, id],
      );
      await conn.execute(
        'UPDATE organization_members SET employee_code = ?, department = ?, unit_id = ?, position = ?, role = ?, access_role_id = ?, customer_tier = ? WHERE user_id = ? AND organization_id = ?',
        [member.employeeCode, department, unitId, next.position, next.role, next.accessRoleId, next.customerTier, id, organization.id],
      );
      if (emailChanged || !enabled || next.role !== member.role || next.accessRoleId !== member.accessRoleId) await revokeSessions(conn, id);
      return findMember(conn, id, organization.id);
    }, 'member:edit');
  },
  invite(id, account) {
    return manageOrganization(account, async (conn, actor, organization) => {
      const member = await manageableMember(conn, actor, id, organization.id);
      if (member.status !== 'PENDING_ACTIVATION') throw new AppError(409, 'INVITATION_UNAVAILABLE', 'Nhân sự không ở trạng thái chờ kích hoạt');
      return issueInvitation(conn, id);
    }, 'member:edit');
  },
};
