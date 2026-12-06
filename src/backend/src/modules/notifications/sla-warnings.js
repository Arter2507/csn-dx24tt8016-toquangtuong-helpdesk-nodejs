import { pool } from '../../database/pool.js';
import { discardNotifications, notify, publishNotifications } from './inbox.js';
import { assignmentDueAt, awaitingAssignment } from '../tickets/assignment-policy.js';

import { unitAllows } from '../tickets/unit-scope.js';
const warning = prefix => `(${prefix}_due_at > UTC_TIMESTAMP(3)
  AND COALESCE(${prefix}_risk_at, TIMESTAMPADD(MINUTE, -30, ${prefix}_due_at)) <= UTC_TIMESTAMP(3)
  AND NOT (${prefix}_warning_due_at <=> ${prefix}_due_at))`;
const breach = (prefix, asOf) => `(${prefix}_due_at < ${asOf}
  AND NOT (${prefix}_breached_due_at <=> ${prefix}_due_at))`;
const signals = {
  responseSoon: `(first_response_at IS NULL AND ${warning('response')})`,
  resolutionSoon: `(resolved_at IS NULL AND sla_hold_at IS NULL AND ${warning('resolution')})`,
  responseBreached: `(first_response_at IS NULL AND ${breach('response', 'UTC_TIMESTAMP(3)')})`,
  resolutionBreached: `(resolved_at IS NULL AND ${breach('resolution', 'COALESCE(sla_hold_at, UTC_TIMESTAMP(3))')})`,
};
const signalColumns = Object.entries(signals).map(([key, sql]) => sql + ' AS ' + key).join(', ');

export async function warnUpcomingSla() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(`SELECT id, title, priority, category_id AS categoryId,
        assignee_id AS assigneeId, requester_id AS requesterId, ${signalColumns}
      FROM tickets WHERE archived_at IS NULL AND status NOT IN ('RESOLVED', 'CLOSED')
        AND (${Object.values(signals).join(' OR ')})
      ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED`);
    for (const ticket of rows) {
      const urgent = ['URGENT', 'HIGH'].includes(ticket.priority);
      const [recipients] = await conn.execute(
        `SELECT u.id, m.role FROM organization_members m JOIN users u ON u.id = m.user_id
         LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
         WHERE m.organization_id = (SELECT organization_id FROM organization_members WHERE user_id = ?)
           AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL
           AND (m.role = 'ADMIN' OR (u.id = ? AND m.role = 'TECHNICIAN' AND ${unitAllows('?')}))`,
        [ticket.requesterId, ticket.assigneeId, ticket.categoryId],
      );
      const events = [
        ['responseSoon', 'SLA_RESPONSE_DUE', false],
        ['resolutionSoon', 'SLA_RESOLUTION_DUE', false],
        ['responseBreached', 'SLA_RESPONSE_BREACHED', true],
        ['resolutionBreached', 'SLA_RESOLUTION_BREACHED', true],
      ];
      for (const user of recipients) {
        for (const [flag, type, breached] of events) {
          if (!ticket[flag] || (!urgent && !breached && user.role !== 'TECHNICIAN')) continue;
          await notify(conn, { ticketId: ticket.id, title: ticket.title, userId: user.id, type });
        }
      }
      await conn.execute(
        `UPDATE tickets SET response_warning_due_at = IF(?, response_due_at, response_warning_due_at),
          resolution_warning_due_at = IF(?, resolution_due_at, resolution_warning_due_at),
          response_breached_due_at = IF(?, response_due_at, response_breached_due_at),
          resolution_breached_due_at = IF(?, resolution_due_at, resolution_breached_due_at) WHERE id = ?`,
        [Boolean(ticket.responseSoon), Boolean(ticket.resolutionSoon), Boolean(ticket.responseBreached), Boolean(ticket.resolutionBreached), ticket.id],
      );
    }
    await conn.commit();
    publishNotifications(conn);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    discardNotifications(conn);
    conn.release();
  }
}

export async function warnUpcomingAssignment() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(`SELECT id, title, requester_id AS requesterId FROM tickets
      WHERE ${awaitingAssignment} AND assignment_warning_at IS NULL
        AND ${assignmentDueAt} > UTC_TIMESTAMP(3)
        AND ${assignmentDueAt} <= TIMESTAMPADD(MINUTE, 3, UTC_TIMESTAMP(3))
      LIMIT 50 FOR UPDATE SKIP LOCKED`);
    for (const row of rows) {
      const [staff] = await conn.execute(`SELECT u.id FROM organization_members m JOIN users u ON u.id = m.user_id
        JOIN organization_members sender ON sender.organization_id = m.organization_id
        WHERE sender.user_id = ? AND m.role = 'DISPATCHER' AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL`, [row.requesterId]);
      for (const { id } of staff) await notify(conn, { userId: id, ticketId: row.id, title: row.title, type: 'ASSIGNMENT_DUE' });
      await conn.execute('UPDATE tickets SET assignment_warning_at = UTC_TIMESTAMP(3) WHERE id = ?', [row.id]);
    }
    await conn.commit();
    publishNotifications(conn);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    discardNotifications(conn);
    conn.release();
  }
}
