import { pool } from '../../database/pool.js';

export async function membershipHistory(userId, page, pageSize) {
  const [[total]] = await pool.execute(
    "SELECT (SELECT COUNT(*) FROM organization_membership_periods WHERE user_id = ?) + " +
    "(SELECT COUNT(*) FROM organization_members WHERE user_id = ? AND status IN ('ACTIVE','PENDING_ACTIVATION')) AS count",
    [userId, userId],
  );
  const [data] = await pool.execute(
    `SELECT h.*, o.name AS organizationName FROM (
      SELECT CONCAT('current-', m.organization_id) AS periodId, m.organization_id AS organizationId,
        COALESCE(unit.name, m.department) COLLATE utf8mb4_0900_ai_ci AS department,
        m.position COLLATE utf8mb4_0900_ai_ci AS position, m.status COLLATE utf8mb4_0900_ai_ci AS status,
        NULL AS endReason, m.joined_at AS joinedAt, NULL AS leftAt
      FROM organization_members m
      LEFT JOIN organization_units unit ON unit.organization_id = m.organization_id AND unit.id = m.unit_id
      WHERE m.user_id = ? AND m.status IN ('ACTIVE','PENDING_ACTIVATION')
      UNION ALL
      SELECT CONCAT('past-', id), organization_id, department COLLATE utf8mb4_0900_ai_ci,
        position COLLATE utf8mb4_0900_ai_ci, status COLLATE utf8mb4_0900_ai_ci, end_reason, joined_at, left_at
      FROM organization_membership_periods WHERE user_id = ?
    ) h JOIN organizations o ON o.id = h.organizationId
    ORDER BY (h.status = 'ACTIVE') DESC, h.joinedAt DESC, h.periodId DESC LIMIT ? OFFSET ?`,
    [userId, userId, pageSize, (page - 1) * pageSize],
  );
  const totalItems = Number(total.count);
  return { success: true, data, meta: { page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize) } };
}
