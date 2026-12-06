import { AppError } from '../../shared/errors.js';
import { effectivePermissions } from '../organizations/permissions.js';
import { pool } from '../../database/pool.js';

const accountColumns = 'u.id, u.email, u.username, u.full_name AS fullName, u.is_active AS isActive';
const validPassword = '(u.must_change_password = 0 OR u.temp_password_expires_at > UTC_TIMESTAMP(3))';

async function account(where, values) {
  const [rows] = await pool.execute(
    `SELECT ${accountColumns}, u.must_change_password AS mustChangePassword, u.temp_password_reason AS tempPasswordReason,
      m.role, m.position, m.organization_id AS organizationId, o.name AS organizationName, lifecycle.status AS membershipStatus,
      m.access_role_id AS accessRoleId, r.name AS accessRoleName, r.data_scope AS dataScope, r.task_scope AS taskScope, r.permissions, d.extra_permissions AS extraPermissions, d.is_active AS defaultActive,
      EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = u.id AND p.avatar_mime IS NOT NULL) AS hasAvatar
     FROM users u LEFT JOIN organization_members lifecycle ON lifecycle.user_id = u.id
     LEFT JOIN organization_members m ON m.user_id = u.id AND m.status = 'ACTIVE'
     LEFT JOIN organizations o ON o.id = m.organization_id
     LEFT JOIN access_roles r ON r.organization_id = m.organization_id AND r.id = m.access_role_id AND r.archived_at IS NULL
     LEFT JOIN default_access_roles d ON d.organization_id = m.organization_id AND d.role = CAST(m.role AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_ai_ci
     WHERE ${where} AND u.is_active = 1 AND u.password_hash IS NOT NULL AND ${validPassword}`,
    values,
  );
  if (!rows.length) return null;
  const { id, email, username, fullName, role, position, organizationId, organizationName, hasAvatar, accessRoleId, accessRoleName, dataScope, taskScope, permissions, extraPermissions, defaultActive } = rows[0];
  return {
    id: Number(id), email, username, fullName, role, position, organizationId, organizationName,
    accessRoleId: accessRoleId == null ? null : Number(accessRoleId), accessRoleName, dataScope, taskScope,
    permissions: effectivePermissions({ role, accessRoleId, dataScope, permissions, extraPermissions, defaultActive }),
    hasAvatar: Boolean(hasAvatar), isActive: true,
    mustChangePassword: Boolean(rows[0].mustChangePassword), tempPasswordReason: rows[0].tempPasswordReason,
    status: organizationId ? 'ACTIVE' : 'UNASSIGNED',
    membershipStatus: rows[0].membershipStatus,
    roleCodes: role ? [...new Set([role, 'USER'])] : [],
  };
}

export const authRepository = {
  async credentials(identifier) {
    const column = identifier.includes('@') ? 'email' : 'username';
    const [rows] = await pool.execute(`SELECT id, password_hash AS passwordHash FROM users u
      WHERE ${column} = ? AND is_active = 1 AND password_hash IS NOT NULL AND ${validPassword}`, [identifier]);
    return rows[0];
  },
  account(id) {
    return account('u.id = ?', [id]);
  },
  async temporaryCredentials(session) {
    const [[row]] = await pool.execute(`SELECT u.password_hash AS passwordHash FROM users u
      JOIN auth_sessions s ON s.user_id = u.id
      WHERE s.id = ? AND u.id = ? AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP(3)
        AND u.is_active = 1 AND u.must_change_password = 1 AND ${validPassword}`,
    [session.id, session.userId]);
    return row;
  },
  async register({ email, fullName }, passwordHash) {
    try {
      await pool.execute(
        `INSERT INTO users (email, full_name, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`, [email, fullName, passwordHash],
      );
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'MEMBER_DUPLICATE', 'Email đã được sử dụng');
      throw error;
    }
  },
  async activate(tokenHash, passwordHash) {
    const [result] = await pool.execute(
      `UPDATE users u JOIN organization_members m ON m.user_id = u.id
       SET u.password_hash = COALESCE(u.activation_password_hash, ?), u.activation_token_hash = NULL,
           u.activation_expires_at = NULL, u.activation_password_hash = NULL, u.updated_at = UTC_TIMESTAMP(3),
           m.status = IF(? IS NULL, 'PENDING_ACTIVATION', 'ACTIVE')
       WHERE u.activation_token_hash = ? AND u.activation_expires_at > UTC_TIMESTAMP(3)
         AND u.is_active = 1 AND u.password_hash IS NULL AND m.status = 'PENDING_ACTIVATION'
         AND (u.activation_password_hash IS NOT NULL) = (? IS NULL)`, [passwordHash, passwordHash, tokenHash, passwordHash],
    );
    return result.affectedRows > 0;
  },
  async issueRecovery(email, passwordHash, deliver) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[user]] = await conn.execute(`SELECT u.id, m.organization_id AS organizationId FROM users u
        LEFT JOIN organization_members m ON m.user_id = u.id
        WHERE u.email = ? AND u.is_active = 1 AND u.password_hash IS NOT NULL
          AND NOT COALESCE(u.temp_password_reason = 'RECOVERY'
            AND u.temp_password_expires_at > UTC_TIMESTAMP(3) + INTERVAL 29 MINUTE, FALSE)
        FOR UPDATE OF u`, [email]);
      if (user && await deliver(user.organizationId)) {
        await conn.execute(`UPDATE users SET password_hash = ?, must_change_password = 1,
          temp_password_reason = 'RECOVERY', temp_password_expires_at = UTC_TIMESTAMP(3) + INTERVAL 30 MINUTE,
          password_reset_token_hash = NULL, password_reset_expires_at = NULL, updated_at = UTC_TIMESTAMP(3)
          WHERE id = ?`, [passwordHash, user.id]);
        await revokeUserSessions(conn, user.id);
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
  async resetPassword(tokenHash, passwordHash) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[user]] = await conn.execute(
        `SELECT u.id,u.email,m.organization_id AS organizationId FROM users u
         LEFT JOIN organization_members m ON m.user_id=u.id
         WHERE password_reset_token_hash = ? AND password_reset_expires_at > UTC_TIMESTAMP(3)
           AND is_active = 1 AND password_hash IS NOT NULL FOR UPDATE`,
        [tokenHash],
      );
      if (user) {
        await conn.execute(
          `UPDATE users SET password_hash = ?, must_change_password = 0, temp_password_expires_at = NULL,
              temp_password_reason = NULL, password_reset_token_hash = NULL,
              password_reset_expires_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
          [passwordHash, user.id],
        );
        await revokeUserSessions(conn, user.id);
      }
      await conn.commit();
      return user ?? null;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
  session(id, userId) {
    return account(`u.id = ? AND EXISTS (
      SELECT 1 FROM auth_sessions s WHERE s.id = ? AND s.user_id = u.id
        AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP(3)
    )`, [userId, id]);
  },
  async create(userId, passwordHash, hash, days) {
    const [result] = await pool.execute(
      `INSERT INTO auth_sessions (user_id, refresh_token_hash, expires_at, created_at, updated_at)
       SELECT id, ?, TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       FROM users u WHERE id = ? AND is_active = 1 AND password_hash = ? AND ${validPassword}`, [hash, days, userId, passwordHash],
    );
    return result.affectedRows ? String(result.insertId) : null;
  },
  async rotate(previous, replacement) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute(
        `SELECT s.id, s.user_id AS userId FROM auth_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.refresh_token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP(3)
           AND u.is_active = 1 AND ${validPassword} FOR UPDATE`, [previous],
      );
      if (rows[0]) {
        await conn.execute('UPDATE auth_sessions SET refresh_token_hash = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [replacement, rows[0].id]);
      }
      await conn.commit();
      return rows[0];
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
  async revoke(hash, session) {
    if (!hash && !session) return;
    await pool.execute(
      `UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
       WHERE revoked_at IS NULL AND (refresh_token_hash = ? OR (id = ? AND user_id = ?))`,
      [hash ?? null, session?.id ?? null, session?.userId ?? null],
    );
  },
  async updateProfile(id, input) {
    try {
      await pool.execute('UPDATE users SET full_name = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND is_active = 1', [input.fullName, id]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'CONFLICT', 'Email đã tồn tại');
      throw error;
    }
    return this.account(id);
  },
  async changePassword(id, currentHash, newHash, temporary = false) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute(
        `UPDATE users u SET password_hash = ?, must_change_password = 0, temp_password_expires_at = NULL,
            temp_password_reason = NULL, password_reset_token_hash = NULL,
            password_reset_expires_at = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND is_active = 1 AND password_hash = ? AND must_change_password = ? AND ${validPassword}`,
        [newHash, id, currentHash, temporary],
      );
      if (result.affectedRows) {
        await conn.execute("UPDATE organization_members SET status = 'ACTIVE' WHERE user_id = ? AND status = 'PENDING_ACTIVATION'", [id]);
        await revokeUserSessions(conn, id);
      }
      await conn.commit();
      return Boolean(result.affectedRows);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
};

function revokeUserSessions(conn, id) {
  return conn.execute(
    'UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL',
    [id],
  );
}
