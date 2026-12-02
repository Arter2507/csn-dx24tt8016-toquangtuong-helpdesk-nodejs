import { pool } from '../../database/pool.js';
import { isTechnician } from '../organizations/permissions.js';

export const unitAllows = category => `(
  m.unit_id IS NULL OR (unit.is_active = 1 AND unit.deleted_at IS NULL AND unit.can_process_tickets = 1
    AND (unit.scope_categories IS NULL OR JSON_CONTAINS(unit.scope_categories, JSON_ARRAY(${category}))))
)
`;

const membership = `FROM organization_members m
  LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id`;

// Individual specialties narrow the department's routing scope when configured.
export const specialtyAllows = (user, matches) => `(
  EXISTS (SELECT 1 FROM technician_categories tc WHERE tc.user_id = ${user}
    AND tc.category_id IN (${matches}))
  OR (unit.scope_categories IS NOT NULL AND
    NOT EXISTS (SELECT 1 FROM technician_categories tc WHERE tc.user_id = ${user}))
)`;

export const specialtyAncestors = category => `WITH RECURSIVE ancestor(id, parent_id) AS (
  SELECT id, parent_id FROM categories WHERE id = ${category}
  UNION ALL SELECT c.id, c.parent_id FROM categories c JOIN ancestor a ON c.id = a.parent_id
) SELECT id FROM ancestor`;

export function technicianWorkScope(account, ticket = 'tickets') {
  const category = ticket + '.category_id';
  return {
    sql: `EXISTS (SELECT 1 ${membership} WHERE m.user_id = ? AND m.organization_id = ?
      AND ${unitAllows(category)}
      AND (
        ${category} IN (WITH RECURSIVE eligible(id) AS (
          SELECT category_id FROM technician_categories WHERE user_id = ?
          UNION DISTINCT SELECT c.id FROM categories c JOIN eligible e ON e.id = c.parent_id
        ) SELECT id FROM eligible)
        OR (unit.scope_categories IS NOT NULL AND
          NOT EXISTS (SELECT 1 FROM technician_categories tc WHERE tc.user_id = m.user_id))
      ))`,
    args: [account.id, account.organizationId, account.id],
  };
}

export function ticketParticipantScope(account, ticket = 'tickets', work = false) {
  if (!isTechnician(account)) return { sql: `${ticket}.requester_id = ?`, args: [account.id] };
  const scope = technicianWorkScope(account, ticket);
  const participant = `(${ticket}.requester_id = ? OR ${ticket}.assignee_id = ? OR
    EXISTS (SELECT 1 FROM ticket_events e
      WHERE e.ticket_id = ${ticket}.id AND e.actor_id = ? AND e.event_type = 'STATUS_CHANGED')
    OR EXISTS (SELECT 1 FROM ticket_comments c WHERE c.ticket_id = ${ticket}.id AND c.author_id = ?))`;
  if (work) return { sql: `(${scope.sql} AND ${participant})`, args: [...scope.args, ...Array(4).fill(account.id)] };
  return {
    sql: `(${ticket}.requester_id = ? OR (${ticket}.assignee_id = ? AND ${scope.sql})
      OR EXISTS (SELECT 1 FROM ticket_events e WHERE e.ticket_id = ${ticket}.id AND e.actor_id = ? AND e.event_type = 'STATUS_CHANGED')
      OR EXISTS (SELECT 1 FROM ticket_comments c WHERE c.ticket_id = ${ticket}.id AND c.author_id = ?))`,
    args: [account.id, account.id, ...scope.args, account.id, account.id],
  };
}

export async function unitCanProcess(account, categoryId, conn = pool) {
  if (!isTechnician(account)) return false;
  const [[row]] = await conn.execute(`SELECT (${unitAllows('?')} AND
    ${specialtyAllows('m.user_id', specialtyAncestors('?'))}) AS allowed ${membership}
    WHERE m.user_id = ? AND m.organization_id = ? AND m.role = 'TECHNICIAN'`, [categoryId, categoryId, account.id, account.organizationId]);
  return Boolean(row?.allowed);
}
