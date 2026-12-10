import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { estimatePriority } from './priority.js';
import { prepareAttachments } from './attachments.js';
import { authorizeUpdate, canMonitorTickets, isAdmin, isTechnician } from './ticket-access.js';
import { discardNotifications, notify, publishNotifications, publishTickets, technicianOnline } from '../notifications/inbox.js';
import { queueEventMail } from '../notifications/mail-rules.js';
import { queueStatusMail } from '../notifications/outgoing-mail.js';
import { allocateMysqlCode } from './numbering.js';
import { canUpdateStatus } from './ticket-status.js';
import { chatExpiresAt } from './chat-session.js';
import { ticketSla, slaColumns, pauseResolution, resumeResolution } from '../sla/clock.js';
import { coverageTimestamp, ticketDeadlines } from '../sla/policy.js';
import { validateResolution } from './resolution.js';
import { assignmentDueAt, awaitingAssignment } from './assignment-policy.js';
import { activeStatuses, specialtyAllows, technicianQueueScope, technicianWorkScope, ticketParticipantScope, unitAllows, unitCanProcess } from './unit-scope.js';

function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapAttachment(row) {
  return {
    id: row.storageKey,
    name: row.originalName,
    type: row.mimeType,
    size: Number(row.sizeBytes),
    ...(row.commentId ? { commentId: Number(row.commentId) } : {}),
  };
}

const readJson = value => typeof value === 'string' ? JSON.parse(value) : value;

function mapStatusEvent(row) {
  const value = readJson(row.newValue);
  return {
    id: Number(row.id), status: value?.status ?? 'NEW', at: toIso(row.createdAt), note: row.note,
    ...(typeof value?.firstContact === 'boolean' ? { firstContact: value.firstContact } : {}),
    ...(Number.isInteger(value?.rating) ? { rating: value.rating } : {}),
    ...(value?.resolutionCode ? { resolutionCode: value.resolutionCode, causeCode: value.causeCode, cause: value.cause } : {}),
  };
}

function mapAssignmentEvent(row) {
  const to = readJson(row.newValue);
  const from = readJson(row.oldValue);
  const person = (entry, name, position) => entry?.assignee ?? (entry?.assigneeId
    ? { name, position, id: Number(entry.assigneeId) }
    : null);
  return {
    id: Number(row.id), at: toIso(row.createdAt), automatic: to?.source === 'AUTO',
    from: person(from, row.fromName, row.fromPosition), to: person(to, row.toName, row.toPosition),
  };
}

function mapTicket(row, attachments, history, assignments) {
  const resolutions = history.filter(event => event.status === 'RESOLVED');
  return {
    id: Number(row.id),
    code: row.code,
    title: row.title,
    description: row.description,
    categoryId: Number(row.categoryId),
    requesterId: Number(row.requesterId),
    requesterName: row.requesterName,
    requireResolutionImage: Boolean(row.requireResolutionImage),
    requesterDepartment: row.requesterDepartment ?? null,
    requesterUnitId: row.requesterUnitId == null ? null : Number(row.requesterUnitId),
    assigneeId: row.assigneeId == null ? null : Number(row.assigneeId),
    assigneeName: row.assigneeName ?? null,
    handlingUnitId: row.handlingUnitId == null ? null : Number(row.handlingUnitId),
    handlingUnitName: row.handlingUnitName ?? null,
    assigneePosition: row.assigneePosition ?? null,
    priority: row.priority,
    status: row.status,
    version: Number(row.version),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    responseDueAt: toIso(row.responseDueAt),
    resolutionDueAt: toIso(row.resolutionDueAt),
    firstResponseAt: toIso(row.firstResponseAt),
    sla: ticketSla(row),
    feedbackSubmitted: row.feedbackAnswer != null,
    firstContactResolved: row.resolvedAt ? (resolutions.length > 1 ? false : resolutions[0]?.firstContact ?? null) : null,
    feedbackHelpful: row.feedbackAnswer == null ? null : row.feedbackAnswer === 'true',
    autoAssignAt: row.status === 'NEW' && row.assigneeId == null ? toIso(row.autoAssignAt) : null,
    resolvedAt: toIso(row.resolvedAt),
    closedAt: toIso(row.closedAt),
    chatExpiresAt: toIso(chatExpiresAt(row)),
    archivedAt: row.archivedAt ? toIso(row.archivedAt) : null,
    attachments,
    history,
    assignments,
  };
}

async function mapTickets(rows, summary = false) {
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);
  const placeholders = ids.map(() => '?').join(',');
  const statusHistory = pool.execute(
    `SELECT id, ticket_id AS ticketId, new_value AS newValue, ${summary ? 'NULL AS note' : 'note'}, created_at AS createdAt
     FROM ticket_events WHERE ticket_id IN (${placeholders}) AND event_type IN ('CREATED', 'STATUS_CHANGED')
     ORDER BY created_at, id`,
    ids,
  );
  const [[attachments], [assignments], [history]] = await Promise.all([
    summary ? [[]] : pool.execute(
      `SELECT ticket_id AS ticketId, storage_key AS storageKey, original_name AS originalName,
              mime_type AS mimeType, size_bytes AS sizeBytes, comment_id AS commentId
       FROM ticket_attachments WHERE ticket_id IN (${placeholders}) AND archived_at IS NULL ORDER BY id`,
      ids,
    ),
    summary ? [[]] : pool.execute(
      `SELECT e.id, e.ticket_id AS ticketId, e.old_value AS oldValue, e.new_value AS newValue, e.created_at AS createdAt,
              former.full_name AS fromName, fm.position AS fromPosition,
              assignedUser.full_name AS toName, tm.position AS toPosition
       FROM ticket_events e
       LEFT JOIN users former ON former.id = JSON_VALUE(e.old_value, '$.assigneeId' RETURNING UNSIGNED)
       LEFT JOIN organization_members fm ON fm.user_id = former.id
       LEFT JOIN users assignedUser ON assignedUser.id = JSON_VALUE(e.new_value, '$.assigneeId' RETURNING UNSIGNED)
       LEFT JOIN organization_members tm ON tm.user_id = assignedUser.id
       WHERE e.ticket_id IN (${placeholders}) AND e.event_type = 'ASSIGNEE_CHANGED'
       ORDER BY e.created_at, e.id`, ids,
    ),
    statusHistory,
  ]);
  const filesByTicket = Map.groupBy(attachments, row => Number(row.ticketId));
  const historyByTicket = Map.groupBy(history, row => Number(row.ticketId));
  const assignmentsByTicket = Map.groupBy(assignments, row => Number(row.ticketId));
  return rows.map(row => mapTicket(
    row,
    (filesByTicket.get(Number(row.id)) ?? []).map(mapAttachment),
    (historyByTicket.get(Number(row.id)) ?? []).map(mapStatusEvent),
    (assignmentsByTicket.get(Number(row.id)) ?? []).map(mapAssignmentEvent),
  ));
}

const ticketColumns = `
    id, display_code AS code, title, category_id AS categoryId, requester_id AS requesterId,
    assignee_id AS assigneeId, priority, status, version, IF(manual_routing, NULL, ${assignmentDueAt}) AS autoAssignAt,
    handling_unit_id AS handlingUnitId,
    EXISTS(SELECT 1 FROM categories c WHERE c.id=tickets.category_id AND c.require_resolution_image=1) AS requireResolutionImage,
    (SELECT ou.name FROM organization_units ou WHERE ou.id = tickets.handling_unit_id) AS handlingUnitName,
    (SELECT JSON_UNQUOTE(JSON_EXTRACT(e.new_value, '$.helpful'))
      FROM ticket_events e WHERE e.ticket_id = tickets.id AND e.event_type = 'FEEDBACK_GIVEN' ORDER BY e.id DESC LIMIT 1) AS feedbackAnswer,
    (SELECT u.full_name FROM users u WHERE u.id = tickets.assignee_id) AS assigneeName,
    (SELECT u.full_name FROM users u WHERE u.id = tickets.requester_id) AS requesterName,
    (SELECT unit.name FROM organization_members m JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
      WHERE m.user_id = tickets.requester_id) AS requesterDepartment,
    (SELECT m.unit_id FROM organization_members m WHERE m.user_id = tickets.requester_id) AS requesterUnitId,
    (SELECT m.position FROM organization_members m WHERE m.user_id = tickets.assignee_id) AS assigneePosition,
    created_at AS createdAt, updated_at AS updatedAt, archived_at AS archivedAt, resolved_at AS resolvedAt, closed_at AS closedAt,
    ${slaColumns}
`;
const selectBase = `SELECT description, ${ticketColumns} FROM tickets`;
const selectSummary = `SELECT ${ticketColumns} FROM tickets`;

const categoryBranch = predicate => `category_id IN (
  WITH RECURSIVE branch (id) AS (
    SELECT id FROM categories WHERE ${predicate}
    UNION ALL SELECT c.id FROM categories c JOIN branch p ON c.parent_id = p.id
  )
  SELECT id FROM branch
)`;

const vietnamCreatedAt = "CONVERT_TZ(tickets.created_at, '+00:00', '+07:00')";
const utcStart = "CONVERT_TZ(?, '+07:00', '+00:00')";
const dateRange = unit => `created_at >= ${utcStart} AND created_at < CONVERT_TZ(DATE_ADD(?, INTERVAL 1 ${unit}), '+07:00', '+00:00')`;


function ticketListConditions(q, account) {
  const conditions = ['archived_at IS NULL'];
  const values = [];
  if (account) {
    conditions.push('requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)');
    values.push(account.organizationId);
  }
  if (account) {
    const scope = ticketParticipantScope(account, 'tickets', q.work === '1');
    if (q.deskScope === 'queue' && isTechnician(account)) {
      const queue = technicianQueueScope(account);
      conditions.push(queue.sql);
      values.push(...queue.args);
      if (account.dataScope) {
        conditions.push(scope.sql);
        values.push(...scope.args);
      }
    } else {
      conditions.push(scope.sql);
      values.push(...scope.args);
    }
    if (q.work === '1') conditions.push(`status IN ${activeStatuses}`);
    if (isTechnician(account) && q.deskScope === 'assigned') {
      conditions.push('assignee_id = ?');
      values.push(account.id);
    }
    if (isTechnician(account) && q.deskScope === 'requested') {
      conditions.push('requester_id = ?');
      values.push(account.id);
    }
    if (q.handlingUnitId !== undefined && canMonitorTickets(account)) {
      conditions.push(q.handlingUnitId ? 'handling_unit_id = ?' : 'handling_unit_id IS NULL');
      if (q.handlingUnitId) values.push(q.handlingUnitId);
    }
  }

  if (q.ticketCode) {
    conditions.push('display_code = ?');
    values.push(q.ticketCode);
  }
  if (q.search) {
    const byCode = q.search.startsWith('#');
    const text = byCode ? q.search.slice(1) : q.search;
    const pattern = '%' + text.replace(/[!%_]/g, character => '!' + character) + '%';
    const matches = "COLLATE utf8mb4_0900_ai_ci LIKE ? ESCAPE '!'";
    if (byCode) {
      conditions.push(`display_code ${matches}`);
      values.push(pattern);
    } else {
      const restrictQueueDetails = isTechnician(account) && !account.dataScope;
      const detail = restrictQueueDetails ? ticketParticipantScope(account, 'tickets', false, false) : null;
      const description = detail ? `(${detail.sql} AND description ${matches})` : `description ${matches}`;
      conditions.push(`(display_code ${matches} OR title ${matches} OR ${description}
        OR ${categoryBranch(`name ${matches} OR code ${matches}`)})`);
      values.push(pattern, pattern, ...(detail?.args ?? []), pattern, pattern, pattern);
    }
  }
  if (q.filter) {
    conditions.push('status = ?');
    values.push(q.filter);
  }
  if (q.priority) {
    conditions.push('priority = ?');
    values.push(q.priority);
  }
  if (q.categoryId) {
    conditions.push(categoryBranch('id = ?'));
    values.push(q.categoryId);
  }
  if (q.catalogCategoryId || q.createdYear || q.createdMonth || q.unitId !== undefined) {
    if (!canMonitorTickets(account) && !isTechnician(account)) throw new AppError(403, 'FORBIDDEN');
    conditions.push(`requester_id IN (SELECT user_id FROM organization_members
      WHERE organization_id = ? ${q.unitId === 0 ? 'AND unit_id IS NULL' : q.unitId ? 'AND unit_id = ?' : ''})`);
    values.push(account.organizationId);
    if (q.unitId) values.push(q.unitId);
    if (q.catalogCategoryId) {
      conditions.push('category_id = ?');
      values.push(q.catalogCategoryId);
    }
    if (q.createdMonth || q.createdYear) {
      const start = (q.createdMonth ?? q.createdYear + '-01') + '-01 00:00:00';
      conditions.push(dateRange(q.createdMonth ? 'MONTH' : 'YEAR'));
      values.push(start, start);
    }
  }
  if (q.requesterId) {
    conditions.push('requester_id = ?');
    values.push(q.requesterId);
  }
  if (q.assigneeId !== undefined) {
    if (Number(q.assigneeId) === 0) conditions.push('assignee_id IS NULL');
    else {
      conditions.push('assignee_id = ?');
      values.push(q.assigneeId);
    }
  }
  if (q.createdOn) {
    const start = q.createdOn + ' 00:00:00';
    conditions.push(dateRange('DAY'));
    values.push(start, start);
  }

  if (q.createdSince) {
    conditions.push(`created_at >= CONVERT_TZ(?, '+07:00', '+00:00')`);
    values.push(q.createdSince + ' 00:00:00');
  }
  if (q.createdThrough) {
    conditions.push(`created_at < DATE_ADD(CONVERT_TZ(?, '+07:00', '+00:00'), INTERVAL 1 DAY)`);
    values.push(q.createdThrough + ' 00:00:00');
  }
  if (q.reportFrom && q.reportTo) {
    const inPeriod = column => `(${column} >= CONVERT_TZ(?, '+07:00', '+00:00')
      AND ${column} < DATE_ADD(CONVERT_TZ(?, '+07:00', '+00:00'), INTERVAL 1 DAY))`;
    conditions.push(`(${inPeriod('created_at')} OR ${inPeriod('resolved_at')} OR ${inPeriod('closed_at')})`);
    values.push(q.reportFrom, q.reportTo, q.reportFrom, q.reportTo, q.reportFrom, q.reportTo);
  }
  if (q.critical) {
    conditions.push(`status NOT IN ('RESOLVED', 'CLOSED') AND (
      priority = 'URGENT' OR
      (first_response_at IS NULL AND response_due_at IS NOT NULL AND
        UTC_TIMESTAMP(3) >= COALESCE(response_risk_at, TIMESTAMPADD(MINUTE, -30, response_due_at))) OR
      (resolved_at IS NULL AND resolution_due_at IS NOT NULL AND (
        sla_hold_at > resolution_due_at OR (sla_hold_at IS NULL AND
        UTC_TIMESTAMP(3) >= COALESCE(resolution_risk_at, TIMESTAMPADD(MINUTE, -30, resolution_due_at)))
      ))
    )`);
  }
  return { where: ` WHERE ${conditions.join(' AND ')}`, values };
}

async function assertActiveCategory(categoryId, db = pool) {
  const [rows] = await db.execute(
    'SELECT id FROM categories WHERE id = ? AND is_active = 1',
    [categoryId],
  );
  if (!rows[0]) throw new AppError(422, 'INVALID_CATEGORY', 'Danh mục không hoạt động');
}

async function assertActiveRequester(requesterId, db = pool) {
  const [rows] = await db.execute(
    "SELECT u.id, m.customer_tier AS tier, m.organization_id AS organizationId FROM users u JOIN organization_members m ON m.user_id = u.id WHERE u.id = ? AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL",
    [requesterId],
  );
  if (!rows[0]) throw new AppError(422, 'INVALID_REQUESTER', 'Người gửi không hoạt động');
  return rows[0];
}

const activeTechnicians = `WITH RECURSIVE specialties (id, parent_id) AS (
  SELECT id, parent_id FROM categories WHERE id = ?
  UNION ALL SELECT c.id, c.parent_id FROM categories c JOIN specialties s ON c.id = s.parent_id
)
SELECT u.id, u.full_name AS fullName, m.position, m.unit_id AS unitId,
       (SELECT COUNT(*) FROM tickets t WHERE t.assignee_id = u.id AND t.archived_at IS NULL AND t.status NOT IN ('RESOLVED','CLOSED')) AS workload
     FROM users u
     JOIN organization_members m ON m.user_id = u.id
     LEFT JOIN organization_units unit ON unit.id = m.unit_id AND unit.organization_id = m.organization_id
     LEFT JOIN access_roles ar ON ar.id = m.access_role_id AND ar.organization_id = m.organization_id AND ar.archived_at IS NULL
     WHERE m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL
       AND (m.role = 'TECHNICIAN' OR (ar.data_scope IS NOT NULL AND
         JSON_CONTAINS(ar.permissions, JSON_ARRAY('ticket:view', 'ticket:edit'))))
       AND m.organization_id = ?
       AND ${unitAllows('?')}
       AND ${specialtyAllows('u.id', 'SELECT id FROM specialties')}`;

const unassignedAndDue = awaitingAssignment + ' AND manual_routing = 0 AND ' + assignmentDueAt + ' <= UTC_TIMESTAMP(3)';

async function assertActiveTechnician(assigneeId, categoryId, organizationId, connection = pool, unitId = null) {
  const [rows] = await connection.execute(
    activeTechnicians + ' AND u.id = ? AND (? IS NULL OR m.unit_id = ?)',
    [categoryId, organizationId, categoryId, assigneeId, unitId, unitId],
  );
  if (!rows[0]) throw new AppError(422, 'INVALID_ASSIGNEE', 'Chọn kỹ thuật viên đang hoạt động');
}

async function recordAssignment(conn, ticket, assigneeId, actorId = null, source = actorId === null ? 'AUTO' : 'DISPATCHER') {
  const [people] = await conn.execute(
    `SELECT u.id, u.full_name AS name, m.position FROM users u LEFT JOIN organization_members m ON m.user_id = u.id
     WHERE u.id IN (?, ?)`, [ticket.assigneeId, assigneeId],
  );
  const snapshot = value => {
    const id = value == null ? null : Number(value);
    const person = people.find(person => Number(person.id) === id);
    return { assigneeId: id, assignee: person ? { ...person, id } : null };
  };
  await insertEvent(conn, ticket.id, actorId, 'ASSIGNEE_CHANGED', snapshot(ticket.assigneeId),
    { ...snapshot(assigneeId), source });
  const recipients = new Set([ticket.requesterId, assigneeId]);
  for (const userId of recipients) {
    if (userId && Number(userId) !== actorId) {
      await notify(conn, { userId, ticketId: ticket.id, type: 'ASSIGNEE_CHANGED', title: ticket.title, status: ticket.status });
      if (userId === assigneeId) await queueEventMail(conn,userId,'TICKET_ASSIGNMENT',{
        title:ticket.title, path:'/admin-management/tickets/' + ticket.id + '/view',
      });
    }
  }
}

export async function insertEvent(conn, ticketId, actorId, eventType, oldValue, newValue, note = null) {
  await conn.execute(
    `INSERT INTO ticket_events
      (ticket_id, actor_id, event_type, old_value, new_value, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      ticketId,
      actorId,
      eventType,
      oldValue == null ? null : JSON.stringify(oldValue),
      newValue == null ? null : JSON.stringify(newValue),
      note,
    ],
  );
}

export async function saveAttachmentRows(conn, ticketId, uploaderId, attachments, commentId = null) {
  for (const file of attachments) {
    await conn.execute(
      `INSERT INTO ticket_attachments
        (ticket_id, uploader_id, original_name, storage_key, mime_type, size_bytes, comment_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [ticketId, uploaderId, file.name, file.id, file.type, file.size, commentId],
    );
  }
}

export const ticketsMysql = {
  async overdueAssignments(afterId, limit) {
    const [rows] = await pool.execute(
      `SELECT id FROM tickets WHERE id > ? AND ${unassignedAndDue} ORDER BY id LIMIT ?`, [afterId, limit],
    );
    return rows;
  },

  async assignAutomatically(id) {
    const [[scope]] = await pool.execute(`SELECT m.organization_id AS organizationId
      FROM tickets t JOIN organization_members m ON m.user_id = t.requester_id WHERE t.id = ?`, [id]);
    if (!scope) return false;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [scope.organizationId]);
      const [[ticket]] = await conn.execute(
        `SELECT id, requester_id AS requesterId, category_id AS categoryId, assignee_id AS assigneeId, handling_unit_id AS handlingUnitId, title, status
         FROM tickets WHERE id = ? AND ${unassignedAndDue}
         AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?) FOR UPDATE`,
        [id, scope.organizationId],
      );
      if (!ticket) { await conn.commit(); return false; }
      const [candidates] = await conn.execute(activeTechnicians + `
        AND u.id <> ? AND JSON_CONTAINS(unit.scope_categories, JSON_ARRAY(?)) AND (? IS NULL OR m.unit_id = ?)
        ORDER BY workload,
        EXISTS (SELECT 1 FROM technician_categories exact_match WHERE exact_match.user_id = u.id AND exact_match.category_id = ?) DESC,
        u.id`, [ticket.categoryId, scope.organizationId, ticket.categoryId, ticket.requesterId, ticket.categoryId, ticket.handlingUnitId, ticket.handlingUnitId, ticket.categoryId]);
      const assignee = candidates.find(person => technicianOnline(person.id));
      if (!assignee) { await conn.commit(); return false; }
      await conn.execute('UPDATE tickets SET assignee_id = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
        [assignee.id, id]);
      await recordAssignment(conn, ticket, Number(assignee.id));
      await conn.commit();
      publishNotifications(conn);
      publishTickets(scope.organizationId);
      return true;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      discardNotifications(conn);
      conn.release();
    }
  },

  async folders(account, q = {}) {
    const { where, values } = ticketListConditions(q, account);
    const [rows] = await pool.execute(
      `SELECT c.id AS categoryId, c.name AS categoryName, c.code AS categoryCode,
              u.id AS unitId, u.name AS unitName, DATE_FORMAT(${vietnamCreatedAt}, '%Y-%m') AS period,
              tickets.assignee_id AS assigneeId, a.full_name AS assigneeName,
              SUM(tickets.status = 'IN_PROGRESS') AS processing, COUNT(*) AS total
       FROM (SELECT id, category_id, requester_id, assignee_id, created_at, status FROM tickets${where}) AS tickets
       JOIN categories c ON c.id = tickets.category_id
       JOIN organization_members m ON m.user_id = tickets.requester_id AND m.organization_id = ?
       LEFT JOIN organization_units u ON u.organization_id = m.organization_id AND u.id = m.unit_id
       LEFT JOIN users a ON a.id = tickets.assignee_id
       GROUP BY c.id, c.name, c.code, u.id, u.name, period, tickets.assignee_id, a.full_name
       ORDER BY period DESC, c.name, u.name, a.full_name`, [...values, account.organizationId],
    );
    return rows.map(row => ({
      ...row, categoryId: Number(row.categoryId), unitId: Number(row.unitId),
      assigneeId: row.assigneeId == null ? null : Number(row.assigneeId),
      total: Number(row.total), processing: Number(row.processing),
    }));
  },
  async technicians(categoryId, organizationId, db = pool, unitId = null) {
    const [rows] = await db.execute(activeTechnicians + ` AND (? IS NULL OR m.unit_id = ?) ORDER BY
      EXISTS (SELECT 1 FROM technician_categories exact_match WHERE exact_match.user_id = u.id AND exact_match.category_id = ?) DESC,
      workload, u.full_name, u.id`, [categoryId, organizationId, categoryId, unitId, unitId, categoryId]);
    return rows.map(row => ({ ...row, id: Number(row.id), workload: Number(row.workload), online: technicianOnline(row.id) }));
  },
  async reportRows(q, account) {
    const { where, values } = ticketListConditions({
      reportFrom: q.from, reportTo: q.to, assigneeId: q.assigneeId,
    }, account);
    const conditions = [];
    if (q.categoryId !== undefined) {
      conditions.push('tickets.category_id = ?');
      values.push(q.categoryId);
    }
    if (q.departmentId !== undefined) {
      conditions.push(`EXISTS (SELECT 1 FROM organization_members m WHERE m.user_id = tickets.requester_id
        AND m.organization_id = ? AND COALESCE(m.unit_id, 0) = ?)`);
      values.push(account.organizationId, q.departmentId);
    }
    const [rows] = await pool.execute(`${selectSummary}${where}${conditions.map(sql => ' AND ' + sql).join('')}
      ORDER BY tickets.id DESC`, values);
    return rows.map(row => {
      const { id, code, title, categoryId, status, assigneeId, assigneeName, requesterUnitId, requesterDepartment,
        createdAt, resolvedAt, closedAt, updatedAt, sla } = mapTicket(row, [], [], []);
      return { id, code, title, categoryId, status, assigneeId, assigneeName, requesterUnitId, requesterDepartment,
        createdAt, resolvedAt, closedAt, updatedAt, sla };
    });
  },

  async list(q, account) {
    const { where, values } = ticketListConditions(q, account);
    const summary = q.view === 'summary';
    const sortMap = {
      id: 'id',
      title: 'title',
      description: 'description',
      updatedAt: 'updated_at',
    };
    const restrictQueueDetails = isTechnician(account) && !account.dataScope;
    const detailSort = restrictQueueDetails && q.sortBy === 'description'
      ? ticketParticipantScope(account, 'tickets', false, false) : null;
    const sortCol = detailSort ? `CASE WHEN ${detailSort.sql} THEN description END` : sortMap[q.sortBy] || 'id';
    const [[countRows], [rows]] = await Promise.all([
      pool.execute(`SELECT COUNT(*) AS total FROM tickets${where}`, values),
      pool.execute(`${summary ? selectSummary : selectBase}${where}
       ORDER BY ${sortCol} ${q.sortOrder.toUpperCase()}, id ASC
       LIMIT ? OFFSET ?`,
        [...values, ...(detailSort?.args ?? []), q.pageSize, (q.page - 1) * q.pageSize]),
    ]);

    const readable = restrictQueueDetails ? rows.filter(row =>
      Number(row.assigneeId) === account.id || Number(row.requesterId) === account.id) : rows;
    const details = await mapTickets(readable, summary);
    const byTicket = new Map(details.map(ticket => [ticket.id, ticket]));
    const items = rows.map(row => byTicket.get(Number(row.id)) ?? mapTicket({ ...row, description: '' }, [], [], []));
    if (items.length && isTechnician(account)) {
      const queue = technicianQueueScope(account);
      const process = technicianWorkScope(account);
      const [access] = await pool.query(`SELECT id, ${queue.sql} AS canClaim,
        (assignee_id = ? AND ${process.sql} AND (handling_unit_id IS NULL OR handling_unit_id = (
          SELECT unit_id FROM organization_members WHERE user_id = ? AND organization_id = ?
        ))) AS canProcess FROM tickets WHERE id IN (?)`,
      [...queue.args, account.id, ...process.args, account.id, account.organizationId, items.map(ticket => ticket.id)]);
      const byId = new Map(access.map(row => [Number(row.id), row]));
      for (const ticket of items) {
        const flags = byId.get(ticket.id);
        ticket.canClaim = Boolean(flags?.canClaim);
        ticket.canProcess = Boolean(flags?.canProcess);
      }
    }
    return {
      items: summary ? items.map(({ description: _description, attachments: _attachments, history, assignments: _assignments, ...item }) => ({
        ...item,
        pendingCustomerSince: item.status === 'PENDING_CUSTOMER'
          ? history.findLast(event => event.status === 'PENDING_CUSTOMER')?.at ?? null : null,
      })) : items,
      total: Number(countRows[0].total),
    };
  },

  async find(id, account, { allowClaim = false } = {}) {
    const scope = !account ? { sql: 'TRUE', args: [] } :
      ticketParticipantScope(account, 'tickets', false, allowClaim);
    const [rows] = await pool.execute(`${selectBase} WHERE id = ? AND (archived_at IS NULL OR EXISTS (
      SELECT 1 FROM ticket_events e WHERE e.ticket_id = tickets.id AND e.event_type = 'MERGED_INTO'))
      ${account ? 'AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)' : ''}
      AND ${scope.sql}`,
    account ? [id, account.organizationId, ...scope.args] : [id]);
    const row = rows[0];
    if (!row) return null;
    const canSeeMerge = !account || isAdmin(account) || Number(row.requesterId) === account.id;
    if (!canSeeMerge && row.archivedAt) return null;
    const [ticket] = await mapTickets(rows);
    const [[transcript]] = await pool.execute('SELECT 1 FROM live_support_sessions WHERE ticket_id = ? LIMIT 1', [id]);
    ticket.hasLiveTranscript = Boolean(transcript);
    ticket.canProcess = !!account && ticket.assigneeId === account.id && await unitCanProcess(account, ticket.categoryId, pool, ticket.handlingUnitId);
    if (isTechnician(account) && !ticket.archivedAt && ticket.assigneeId === null) {
      const queue = technicianQueueScope(account, 'tickets');
      const [[row]] = await pool.execute('SELECT 1 AS allowed FROM tickets WHERE id = ? AND ' + queue.sql, [id, ...queue.args]);
      ticket.canClaim = Boolean(row?.allowed);
    }
    if (!canSeeMerge) return ticket;
    const [links] = await pool.execute(
      "SELECT event_type AS type, new_value AS link FROM ticket_events WHERE ticket_id = ? AND event_type IN ('MERGED_INTO', 'MERGED_TICKET') ORDER BY id",
      [id],
    );
    for (const { type, link } of links) {
      const reference = typeof link === 'string' ? JSON.parse(link) : link;
      if (type === 'MERGED_INTO') ticket.mergedInto = reference;
      else (ticket.mergedTickets ??= []).push(reference);
    }
    return ticket;
  },

  async routingUnits(categoryId, organizationId, db = pool, scopedOnly = false) {
    const [units] = await db.execute(`SELECT id, name FROM organization_units unit
      WHERE organization_id = ? AND is_active = 1 AND deleted_at IS NULL AND can_process_tickets = 1
        AND ((NOT ? AND scope_categories IS NULL) OR JSON_CONTAINS(scope_categories, JSON_ARRAY(?))) ORDER BY name`,
    [organizationId, scopedOnly, categoryId]);
    return units;
  },

  async routingOptions(categoryId, organizationId, includeTechnicians = true) {
    return { units: await this.routingUnits(categoryId, organizationId),
      technicians: includeTechnicians ? await this.technicians(categoryId, organizationId) : [] };
  },

  async routeInTransaction(conn, current, input, account, action) {
    const { id, categoryId, status } = current;
    if (Number(current.version ?? 1) !== input.version ||
      !['NEW', 'IN_PROGRESS', 'PENDING_CUSTOMER'].includes(status)) throw new AppError(409, 'CONFLICT');
    let unitId = input.unitId ?? null;
    let assigneeId = input.assigneeId ?? null;
    if (action === 'claim') {
      const scope = technicianQueueScope(account);
      const [[latest]] = await conn.execute('SELECT version, ' + scope.sql + ' AS eligible FROM tickets WHERE id = ? FOR UPDATE',
        [...scope.args, id]);
      if (Number(latest?.version) !== input.version) throw new AppError(409, 'CONFLICT');
      if (!latest.eligible) throw new AppError(403, 'FORBIDDEN');
      unitId = current.handlingUnitId;
      assigneeId = account.id;
    }
    if (action === 'transfer' && current.assigneeId !== account.id) throw new AppError(403, 'FORBIDDEN');
    if (unitId) {
      const [[unit]] = await conn.execute(`SELECT id FROM organization_units
        WHERE id = ? AND organization_id = ? AND is_active = 1 AND deleted_at IS NULL AND can_process_tickets = 1
          AND (scope_categories IS NULL OR JSON_CONTAINS(scope_categories, JSON_ARRAY(?)))`,
      [unitId, account.organizationId, categoryId]);
      if (!unit) throw new AppError(422, 'UNIT_UNAVAILABLE');
    }
    if (assigneeId !== null) await assertActiveTechnician(assigneeId, categoryId, account.organizationId, conn, unitId);
    const [result] = await conn.execute(`UPDATE tickets SET handling_unit_id = ?, assignee_id = ?,
      manual_routing = TRUE, version = version + 1, updated_at = UTC_TIMESTAMP(3)
      WHERE id = ? AND version = ? AND archived_at IS NULL`, [unitId, assigneeId, id, input.version]);
    if (!result.affectedRows) throw new AppError(409, 'CONFLICT');
    await insertEvent(conn, id, account.id, 'ROUTING_CHANGED',
      { unitId: current.handlingUnitId, assigneeId: current.assigneeId }, { unitId, assigneeId, action }, input.note);
    if (current.assigneeId !== assigneeId)
      await recordAssignment(conn, current, assigneeId, account.id, action.toUpperCase());
    if (action === 'transfer') {
      const [dispatchers] = await conn.execute("SELECT user_id AS id FROM organization_members WHERE organization_id=? AND role='DISPATCHER' AND status='ACTIVE'", [account.organizationId]);
      for (const member of dispatchers) await notify(conn, {
        userId: member.id, ticketId: id, type: 'ASSIGNMENT_DUE', title: current.title, status,
      });
    }
    return { ...current, assigneeId, handlingUnitId: unitId, version: input.version + 1 };
  },

  async route(current, input, account, action) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
      const routed = await this.routeInTransaction(conn, current, input, account, action);
      await conn.commit();
      publishNotifications(conn);
      publishTickets(account.organizationId);
      return (await this.find(current.id, account)) ?? {
        id: routed.id, version: routed.version, status: routed.status, assigneeId: routed.assigneeId,
        handlingUnitId: routed.handlingUnitId, accessLost: true,
      };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      discardNotifications(conn);
      conn.release();
    }
  },

  async createInTransaction(conn, input, files = []) {
    const { mailFingerprint } = input;
    await assertActiveCategory(input.categoryId, conn);
    const requester = await assertActiveRequester(input.requesterId, conn);
    const attachments = await prepareAttachments([], files);
    if (mailFingerprint) {
      await conn.execute('INSERT INTO inbound_ticket_mail (fingerprint, created_at) VALUES (?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE fingerprint = fingerprint', [mailFingerprint]);
      const [[delivered]] = await conn.execute('SELECT ticket_id AS ticketId FROM inbound_ticket_mail WHERE fingerprint = ? FOR UPDATE', [mailFingerprint]);
      if (delivered.ticketId != null) return Number(delivered.ticketId);
    }
    const code = await allocateMysqlCode(conn, input.categoryId);
    const createdAt = new Date();
    const detected = estimatePriority(input);
    const priority = requester.tier === 'PRIORITY' && ['LOW', 'MEDIUM'].includes(detected) ? 'HIGH' : detected;
    const sla = await ticketDeadlines(conn, input.requesterId, priority, createdAt);
    const eligibleUnits = requester.organizationId
      ? await this.routingUnits(input.categoryId, requester.organizationId, conn, true) : [];
    const unitId = eligibleUnits.length === 1 ? eligibleUnits[0].id : null;
    const [result] = await conn.execute(
      `INSERT INTO tickets
        (display_code, requester_id, assignee_id, handling_unit_id, category_id, title, description, priority, status, version,
         resolved_at, closed_at, archived_at, response_due_at, resolution_due_at, response_risk_at, resolution_risk_at, sla_plan, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'NEW', 1, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [code, input.requesterId, unitId, input.categoryId, input.title, input.description, priority,
        sla?.responseDueAt ?? null, sla?.resolutionDueAt ?? null, sla?.responseRiskAt ?? null,
        sla?.resolutionRiskAt ?? null, sla ? JSON.stringify(sla.plan) : null, createdAt, createdAt],
    );
    const ticketId = Number(result.insertId);
    if (mailFingerprint) await conn.execute('UPDATE inbound_ticket_mail SET ticket_id = ? WHERE fingerprint = ?', [ticketId, mailFingerprint]);
    await insertEvent(conn, ticketId, input.requesterId, 'CREATED', null, { status: 'NEW' });
    await saveAttachmentRows(conn, ticketId, input.requesterId, attachments);
    const [recipients] = await conn.execute(
      `SELECT u.id FROM users u JOIN organization_members m ON m.user_id = u.id
       JOIN organization_members sender ON sender.organization_id = m.organization_id
       WHERE sender.user_id = ? AND u.id <> sender.user_id
         AND (m.role = 'DISPATCHER' OR (? = 'URGENT' AND m.role = 'ADMIN'))
         AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL`, [input.requesterId, priority],
    );
    for (const { id: userId } of recipients) {
      await notify(conn, { userId, ticketId, type: 'TICKET_CREATED', title: input.title, status: 'NEW' });
    }
    return ticketId;
  },

  async create(input, files = [], account) {
    const conn = await pool.getConnection();
    let ticketId;
    try {
      await conn.beginTransaction();
      ticketId = await this.createInTransaction(conn, input, files);
      const [[member]] = account ? [[account]] : await conn.execute(
        'SELECT organization_id AS organizationId FROM organization_members WHERE user_id = ?', [input.requesterId],
      );
      await conn.commit();
      for (const file of files) file.committed = true;
      publishNotifications(conn);
      publishTickets(member.organizationId);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      discardNotifications(conn);
      conn.release();
    }
    return this.find(ticketId);
  },

  async classify(current, { categoryId, version }, account) {
    if (current.version !== version) throw new AppError(409, 'CONFLICT');
    if (current.archivedAt || ['RESOLVED', 'CLOSED'].includes(current.status)) {
      throw new AppError(409, 'TICKET_IMMUTABLE');
    }
    if (current.categoryId === categoryId) return current;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
      const [[category]] = await conn.execute('SELECT id FROM categories WHERE id = ? AND is_active = 1 FOR SHARE', [categoryId]);
      if (!category) throw new AppError(422, 'INVALID_CATEGORY');
      if (current.assigneeId !== null) {
        await assertActiveTechnician(current.assigneeId, categoryId, account.organizationId, conn, current.handlingUnitId);
      }
      const [result] = await conn.execute(`UPDATE tickets SET category_id = ?, version = version + 1,
        updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND version = ? AND archived_at IS NULL`,
      [categoryId, current.id, version]);
      if (!result.affectedRows) throw new AppError(409, 'CONFLICT');
      await insertEvent(conn, current.id, account.id, 'CATEGORY_CHANGED',
        { categoryId: current.categoryId }, { categoryId });
      await conn.commit();
      publishTickets(account.organizationId);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
    return this.find(current.id, account);
  },

  async update(current, patch, account, proof = []) {
    if (current.archivedAt) return null;

    const { id, categoryId, assigneeId, priority, status } = current;
    const input = { categoryId, assigneeId, priority, status, ...patch };
    const { version, note, ...changes } = input;
    if (
      current.version !== version ||
      !canUpdateStatus(current.status, input.status)
    ) {
      throw new AppError(409, 'CONFLICT', 'Phiên bản hoặc chuyển trạng thái không hợp lệ');
    }
    authorizeUpdate(account, current, input);
    validateResolution(current, input);
    if (input.status === 'RESOLVED' && current.status !== 'RESOLVED' &&
        current.requireResolutionImage && !proof.some(file => file.type.startsWith('image/'))) {
      throw new AppError(422, 'TICKET_RESOLUTION_IMAGE_REQUIRED');
    }
    if (input.status !== 'NEW' && input.assigneeId === null) {
      throw new AppError(422, 'INVALID_ASSIGNEE', 'Chọn kỹ thuật viên đang hoạt động');
    }
    const actorId = account.id;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const assign = input.assigneeId !== null && input.assigneeId !== assigneeId;
      const process = current.status !== input.status && current.status !== 'RESOLVED';
      if (assign || process) {
        await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
        if (assign) await assertActiveTechnician(input.assigneeId, categoryId, account.organizationId, conn, current.handlingUnitId);
        if (process && !await unitCanProcess(account, categoryId, conn, current.handlingUnitId)) throw new AppError(403, 'FORBIDDEN');
      }
      const [[clock]] = await conn.execute(`SELECT version, ${slaColumns} FROM tickets WHERE id = ? FOR UPDATE`, [id]);
      if (Number(clock?.version) !== version) throw new AppError(409, 'CONFLICT');
      const now = new Date();
      const goingOnHold = input.status === 'PENDING_CUSTOMER' && current.status !== input.status;
      if (process && clock.slaHoldAt && clock.slaHoldReason !== 'CUSTOMER') throw new AppError(409, 'SLA_RESUME_REQUIRED');
      const newDeadlines = changes.priority === priority || ['RESOLVED', 'CLOSED'].includes(current.status)
        ? null
        : await ticketDeadlines(conn, current.requesterId, changes.priority, new Date(current.createdAt));
      if (newDeadlines) {
        if (clock.firstResponseAt || (clock.responseDueAt && clock.responseDueAt < now)) {
          newDeadlines.responseDueAt = null;
          newDeadlines.responseRiskAt = null;
          newDeadlines.plan.response = clock.slaPlan?.response ?? null;
        }
        const endOfActive = clock.slaHoldAt ?? now;
        if (clock.resolutionDueAt && clock.resolutionDueAt < endOfActive) {
          newDeadlines.resolutionDueAt = null;
          newDeadlines.resolutionRiskAt = null;
          newDeadlines.plan.resolution = clock.slaPlan?.resolution ?? null;
        } else if (clock.slaExcludedMs > 0) {
          const { target, schedule } = newDeadlines.plan.resolution;
          const excludedMinutes = Number(clock.slaExcludedMs) / 60000;
          newDeadlines.resolutionDueAt = coverageTimestamp(new Date(current.createdAt), target + excludedMinutes, schedule);
          newDeadlines.resolutionRiskAt = coverageTimestamp(new Date(current.createdAt), target * 0.75 + excludedMinutes, schedule);
        }
      }
      const [result] = await conn.execute(
        `UPDATE tickets SET
           assignee_id = ?, priority = ?,
           response_due_at = COALESCE(?, response_due_at), resolution_due_at = COALESCE(?, resolution_due_at),
           response_risk_at = COALESCE(?, response_risk_at), resolution_risk_at = COALESCE(?, resolution_risk_at),
           sla_plan = COALESCE(?, sla_plan),
           assignment_warning_at = IF(priority = ?, assignment_warning_at, NULL),
           version = version + 1,
           resolved_at = CASE
             WHEN ? = 'RESOLVED' AND status <> 'RESOLVED' THEN UTC_TIMESTAMP(3)
             WHEN ? = 'IN_PROGRESS' AND status = 'RESOLVED' THEN NULL
             ELSE resolved_at
           END,
           closed_at = CASE WHEN ? = 'CLOSED' THEN UTC_TIMESTAMP(3) ELSE closed_at END,
           status = ?,
           updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND version = ? AND archived_at IS NULL`,
        [
          changes.assigneeId,
          changes.priority,
          newDeadlines?.responseDueAt ?? null,
          newDeadlines?.resolutionDueAt ?? null,
          newDeadlines?.responseRiskAt ?? null,
          newDeadlines?.resolutionRiskAt ?? null,
          newDeadlines ? JSON.stringify(newDeadlines.plan) : null,
          priority,
          changes.status,
          changes.status,
          changes.status,
          changes.status,
          id,
          version,
        ],
      );
      if (result.affectedRows === 0) {
        throw new AppError(409, 'CONFLICT', 'Phiên bản hoặc chuyển trạng thái không hợp lệ');
      }

      if (current.status !== input.status) {
        await insertEvent(
          conn,
          id,
          actorId,
          'STATUS_CHANGED',
          { status: current.status },
          { status: input.status, cause: input.cause, causeCode: input.causeCode, resolutionCode: input.resolutionCode, firstContact: input.firstContact },
          note,
        );
        await queueStatusMail(conn, current, input.status);
        if (input.status === 'RESOLVED') {
          const [receipt] = await conn.execute(`INSERT INTO ticket_comments
            (ticket_id, author_id, body, is_internal, is_system, kind, created_at)
            VALUES (?, ?, ?, FALSE, TRUE, 'RESOLUTION', ?)`, [id, actorId, note, now]);
          await saveAttachmentRows(conn, id, actorId, proof, receipt.insertId);
        }
        if (current.status === 'RESOLVED' && input.status === 'IN_PROGRESS') {
          const [managers] = await conn.execute(`SELECT m.user_id AS id FROM organization_members m JOIN users u ON u.id=m.user_id
            WHERE m.organization_id=? AND m.role = 'ADMIN' AND m.status = 'ACTIVE' AND u.is_active=1`, [account.organizationId]);
          for (const recipient of new Set([...managers.map(row => Number(row.id)), assigneeId])) {
            if (recipient && recipient !== actorId) await notify(conn, {
              userId: recipient, ticketId: id, type: 'TICKET_REOPENED', title: current.title,
            });
          }
        }
        if (goingOnHold) {
          await conn.execute(`INSERT INTO ticket_comments (ticket_id, author_id, body, is_internal, is_system, created_at)
            VALUES (?, ?, ?, FALSE, TRUE, ?)`, [id, actorId, note, now]);
          await conn.execute('UPDATE tickets SET first_response_at = COALESCE(first_response_at, ?) WHERE id = ?', [now, id]);
          await pauseResolution(conn, id, 'CUSTOMER', now);
        } else if (current.status === 'PENDING_CUSTOMER' && clock.slaHoldReason === 'CUSTOMER') {
          await resumeResolution(conn, id, clock, now);
        }
        if (current.requesterId !== actorId) {
          await notify(conn, { userId: current.requesterId, ticketId: id,
            type: input.status === 'PENDING_CUSTOMER' ? 'INFO_REQUESTED' : 'STATUS_CHANGED',
            title: current.title, status: input.status });
        }
      }
      if (current.assigneeId !== input.assigneeId) {
        await recordAssignment(conn, current, input.assigneeId, actorId);
      }
      if (current.priority !== input.priority) {
        await insertEvent(
          conn,
          id,
          actorId,
          'PRIORITY_CHANGED',
          { priority: current.priority },
          { priority: input.priority },
        );
      }

      await conn.commit();
      publishNotifications(conn);
      publishTickets(account.organizationId);
      return (await this.find(id, account)) ?? { ...current, ...changes, version: version + 1 };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      discardNotifications(conn);
      conn.release();
    }
  },

  async batch(selection, update, account) {
    const ids = selection.map(item => item.id);
    const placeholders = ids.map(() => '?').join(',');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if ('assigneeId' in update) {
        await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [account.organizationId]);
      }
      const scope = ticketParticipantScope(account);
      const [rows] = await conn.execute(
        `${selectBase} WHERE id IN (${placeholders}) AND archived_at IS NULL
        AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)
        AND ${scope.sql} ORDER BY id FOR UPDATE`, [...ids, account.organizationId, ...scope.args],
      );
      const versions = new Map(selection.map(item => [item.id, item.version]));
      if (rows.length !== ids.length || rows.some(row => versions.get(Number(row.id)) !== Number(row.version))) {
        throw new AppError(409, 'CONFLICT', 'Một hoặc nhiều phiếu đã thay đổi');
      }
      const categoryId = rows[0].categoryId;
      if (rows.some(row => row.categoryId !== categoryId)) throw new AppError(422, 'BATCH_CATEGORY');
      if ('targetId' in update) {
        const target = rows.find(row => Number(row.id) === update.targetId);
        if (!target || target.status === 'CLOSED') throw new AppError(422, 'BATCH_TARGET');
        if (rows.some(row => row.requesterId !== target.requesterId)) throw new AppError(422, 'BATCH_REQUESTER');
        for (const source of rows.filter(row => row !== target)) {
          await conn.execute(
            'UPDATE tickets SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3), version = version + 1 WHERE id = ?',
            [source.id],
          );
          await insertEvent(conn, source.id, account.id, 'MERGED_INTO', null, { id: Number(target.id), code: target.code });
          await insertEvent(conn, target.id, account.id, 'MERGED_TICKET', null, { id: Number(source.id), code: source.code });
        }
        await conn.execute('UPDATE tickets SET updated_at = UTC_TIMESTAMP(3), version = version + 1 WHERE id = ?', [target.id]);
      } else {
        if (rows.some(row => ['RESOLVED', 'CLOSED'].includes(row.status))) throw new AppError(422, 'BATCH_CLOSED');
        const { assigneeId } = update;
        for (const unitId of new Set(rows.map(row => row.handlingUnitId ?? null)))
          await assertActiveTechnician(assigneeId, categoryId, account.organizationId, conn, unitId);
        for (const row of rows.filter(row => Number(row.assigneeId) !== assigneeId)) {
          await conn.execute(
            'UPDATE tickets SET assignee_id = ?, updated_at = UTC_TIMESTAMP(3), version = version + 1 WHERE id = ?',
            [assigneeId, row.id],
          );
          await recordAssignment(conn, row, assigneeId, account.id);
        }
      }
      await conn.commit();
      publishNotifications(conn);
      publishTickets(account.organizationId);
      return { count: 'targetId' in update ? rows.length - 1 : rows.length };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      discardNotifications(conn);
      conn.release();
    }
  },

  async archive(ids, account) {
    const selected = [...new Set(ids)];
    const placeholders = selected.map(() => '?').join(',');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const scope = ticketParticipantScope(account);
      const [existing] = await conn.execute(
        `SELECT id FROM tickets WHERE id IN (${placeholders})
          AND requester_id IN (SELECT user_id FROM organization_members WHERE organization_id = ?)
          AND ${scope.sql} ORDER BY id FOR UPDATE`, [...selected, account.organizationId, ...scope.args],
      );
      if (existing.length !== selected.length) throw new AppError(404, 'RECORD_MISSING');
      const [result] = await conn.execute(
        `UPDATE tickets SET archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
         WHERE id IN (${placeholders}) AND archived_at IS NULL`, selected,
      );
      await conn.commit();
      if (result.affectedRows) publishTickets(account.organizationId);
      return result.affectedRows;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
};
