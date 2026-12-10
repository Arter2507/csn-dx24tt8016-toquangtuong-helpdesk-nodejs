import { pool } from '../../database/pool.js';
import { isAdmin, isDispatcher, isTechnician } from '../organizations/permissions.js';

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
    sql: `EXISTS (SELECT 1 ${membership} WHERE m.user_id = ? AND m.organization_id = ? AND m.status = 'ACTIVE'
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

export const activeStatuses = "('NEW','IN_PROGRESS','PENDING_CUSTOMER','RESOLVED')";
export const queueStatuses = "('NEW','IN_PROGRESS','PENDING_CUSTOMER')";

export function technicianQueueScope(account, ticket = 'tickets') {
  const scope = technicianWorkScope(account, ticket);
  return {
    sql: `(${ticket}.assignee_id IS NULL AND ${ticket}.status IN ${queueStatuses}
      AND EXISTS (SELECT 1 FROM organization_members scope_member
        WHERE scope_member.user_id = ? AND scope_member.organization_id = ?
        AND ${ticket}.handling_unit_id <=> scope_member.unit_id
        AND (${ticket}.handling_unit_id IS NOT NULL OR ${ticket}.manual_routing = 0))
      AND ${scope.sql})`,
    args: [account.id, account.organizationId, ...scope.args],
  };
}

export function ticketParticipantScope(account, ticket = 'tickets', work = false, includeQueue = true) {
  if (account.dataScope === 'ORGANIZATION') return { sql: 'TRUE', args: [] };
  if (account.dataScope) {
    const conditions = [`${ticket}.assignee_id = ?`, `${ticket}.requester_id = ?`];
    const args = [account.id, account.id];
    if (account.dataScope === 'DEPARTMENT') {
      conditions.push(`${ticket}.handling_unit_id = (
        SELECT unit_id FROM organization_members WHERE user_id = ? AND organization_id = ?
      )`);
      args.push(account.id, account.organizationId);
    }
    return { sql: '(' + conditions.join(' OR ') + ')', args };
  }
  if (isAdmin(account)) return { sql: 'TRUE', args: [] };
  if (isDispatcher(account)) return {
    sql: `(${ticket}.status IN ${activeStatuses} OR ${ticket}.requester_id = ?)`, args: [account.id],
  };
  if (!isTechnician(account)) return { sql: `${ticket}.requester_id = ?`, args: [account.id] };
  const queue = includeQueue ? technicianQueueScope(account, ticket) : { sql: 'FALSE', args: [] };
  return {
    sql: `(${ticket}.assignee_id = ? OR ${queue.sql}${work ? '' : ` OR ${ticket}.requester_id = ?`})`,
    args: [account.id, ...queue.args, ...(work ? [] : [account.id])],
  };
}

export async function unitCanProcess(account, categoryId, conn = pool, handlingUnitId = null) {
  if (!isTechnician(account)) return false;
  const [[row]] = await conn.execute(`SELECT (${unitAllows('?')} AND
    ${specialtyAllows('m.user_id', specialtyAncestors('?'))}) AS allowed ${membership}
    WHERE m.user_id = ? AND m.organization_id = ? AND m.status = 'ACTIVE' AND (? IS NULL OR m.unit_id = ?)`,
    [categoryId, categoryId, account.id, account.organizationId, handlingUnitId, handlingUnitId]);
  return Boolean(row?.allowed);
}
