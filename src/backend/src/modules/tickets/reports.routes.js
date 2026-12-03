import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { ticketsMysql } from './mysql.repository.js';

const dayMs = 86_400_000;
const at = day => Date.parse(day + 'T00:00:00+07:00');
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const identifier = z.coerce.number().int().safe().min(0);
const query = z.object({
  start: z.iso.date(),
  end: z.iso.date(),
  compare: z.literal('1').optional(),
  dates: z.string().max(4069).optional().transform(value => value ? [...new Set(value.split(','))] : []),
  categoryId: identifier.optional(),
  departmentId: identifier.optional(),
  assigneeId: identifier.optional(),
}).refine(input => input.start <= input.end && input.dates.every(date =>
  z.iso.date().safeParse(date).success && date >= input.start && date <= input.end));
const send = (res, data) => res.json({ success: true, data, meta: null });

const complete = row => ['RESOLVED', 'CLOSED'].includes(row.status);
const completion = row => Date.parse(row.resolvedAt ?? row.closedAt ?? row.updatedAt);
const clocks = row => [row.sla?.response, row.sla?.resolution].filter(Boolean);
const late = row => clocks(row).some(clock => ['overdue', 'missed'].includes(clock.state));
const assessed = row => late(row) || (clocks(row).length > 0 && clocks(row).every(clock => clock.state === 'met'));

function statistics(rows, end) {
  const completed = rows.filter(row => complete(row) && completion(row) < end);
  const durations = completed.map(row => completion(row) - Date.parse(row.createdAt)).filter(ms => ms >= 0);
  const scored = rows.filter(assessed);
  return {
    received: rows.length,
    closed: rows.filter(row => row.status === 'CLOSED' && Date.parse(row.closedAt ?? row.updatedAt) < end).length,
    working: rows.filter(row => row.status === 'IN_PROGRESS').length,
    overdue: rows.filter(late).length,
    completion: rows.length ? completed.length * 100 / rows.length : null,
    duration: durations.length ? durations.reduce((sum, ms) => sum + ms, 0) / durations.length : null,
    sla: scored.length ? scored.filter(row => !late(row)).length * 100 / scored.length : null,
  };
}

const groupers = {
  category: row => row.categoryId,
  department: row => row.requesterUnitId ?? '0',
  technician: row => row.assigneeId ?? '0',
  sla: row => late(row) ? 'breached' : !clocks(row).length ? 'none' : complete(row) ? 'met' : 'open',
};

export const reportRoutes = Router();

reportRoutes.get('/filters', async (req, res) => {
  const org = req.account.organizationId;
  const [[units], [technicians]] = await Promise.all([
    pool.execute(`SELECT id, name AS label FROM organization_units WHERE organization_id=? AND deleted_at IS NULL ORDER BY name, id`, [org]),
    pool.execute(`SELECT u.id, u.full_name AS label FROM organization_members m JOIN users u ON u.id=m.user_id
      LEFT JOIN access_roles r ON r.id=m.access_role_id AND r.organization_id=m.organization_id AND r.archived_at IS NULL
      WHERE m.organization_id=? AND (m.role='TECHNICIAN' OR (r.data_scope IS NOT NULL
        AND JSON_CONTAINS(r.permissions, JSON_ARRAY('ticket:view', 'ticket:edit'))))
      ORDER BY u.full_name, u.id`, [org]),
  ]);
  send(res, { department: units, technician: technicians });
});

reportRoutes.get('/summary', validate(query, 'query'), async (req, res) => {
  const { start, end, compare, dates, ...filters } = req.validated.query;
  const startAt = at(start);
  const endAt = at(end) + dayMs;
  const span = endAt - startAt;
  const from = compare ? localDay.format(new Date(startAt - span)) : start;
  const rows = await ticketsMysql.reportRows({ ...filters, from, to: end }, req.account);
  const selected = new Set(dates);
  const cohort = (fromAt, until, shift = 0) => rows.filter(row => {
    const created = Date.parse(row.createdAt);
    return created >= fromAt && created < until &&
      (!selected.size || selected.has(localDay.format(new Date(created + shift))));
  });
  const current = cohort(startAt, endAt);
  const groups = Object.fromEntries(Object.entries(groupers).map(([name, getGroup]) => [name,
    Object.fromEntries([...Map.groupBy(current, getGroup)].map(([key, tickets]) => [key, statistics(tickets, endAt)])),
  ]));
  send(res, {
    rows,
    groups,
    total: statistics(current, endAt),
    previous: compare ? statistics(cohort(startAt - span, startAt, span), startAt) : null,
  });
});
