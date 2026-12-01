import { pool } from '../../database/pool.js';
import { isTechnician } from '../organizations/permissions.js';

export const unitAllows = category => `(
  m.unit_id IS NULL OR (unit.is_active = 1 AND unit.deleted_at IS NULL AND unit.can_process_tickets = 1
    AND (unit.scope_categories IS NULL OR JSON_CONTAINS(unit.scope_categories, JSON_ARRAY(${category}))))
)
`;

const membership = `FROM organization_members m
  LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id`;

export function ticketParticipantScope(account, ticket = 'tickets') {
  if (!isTechnician(account)) return { sql: `${ticket}.requester_id = ?`, args: [account.id] };
  return {
    sql: `(${ticket}.requester_id = ? OR (
      ${ticket}.assignee_id = ? AND EXISTS (SELECT 1 ${membership}
        WHERE m.user_id = ? AND ${unitAllows(ticket + '.category_id')})
    ) OR EXISTS (SELECT 1 FROM ticket_events e
      WHERE e.ticket_id = ${ticket}.id AND e.actor_id = ? AND e.event_type = 'STATUS_CHANGED')
    OR EXISTS (SELECT 1 FROM ticket_comments c WHERE c.ticket_id = ${ticket}.id AND c.author_id = ?))`,
    args: Array(5).fill(account.id),
  };
}

export async function unitCanProcess(account, categoryId, conn = pool) {
  if (!isTechnician(account)) return false;
  const [[row]] = await conn.execute(`SELECT ${unitAllows('?')} AS allowed ${membership}
    WHERE m.user_id = ? AND m.organization_id = ? AND m.role = 'TECHNICIAN'`, [categoryId, account.id, account.organizationId]);
  return Boolean(row?.allowed);
}
