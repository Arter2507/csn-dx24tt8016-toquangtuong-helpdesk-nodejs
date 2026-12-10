import { z } from 'zod';

const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const slot = z.object({ start: clock, end: clock }).strict();
export const calendars = ['BUSINESS', 'CONTINUOUS', 'EXTENDED'];
const goals = z.object({
  response: z.number().int().min(1).max(43200),
  resolution: z.number().int().min(1).max(43200),
  calendar: z.enum(calendars).optional(),
}).strict().refine(({ response, resolution }) => response <= resolution);
const goalEntries = Object.fromEntries(priorities.map(priority => [priority, goals]));
const tierGoals = z.object(goalEntries).strict().nullable();
const week = z.array(z.array(slot).max(4)).length(7).refine(days => days.every(day => {
  const sorted = [...day].sort((left, right) => left.start.localeCompare(right.start));
  return sorted.every(({ start, end }, index) => start < end && (!index || sorted[index - 1].end <= start));
}));
const holidays = z.array(z.object({ date: z.iso.date(), name: z.string().trim().min(1).max(100) }).strict())
  .max(100).refine(days => new Set(days.map(day => day.date)).size === days.length);
export const policySchema = z.object({
  enabled: z.boolean(),
  week,
  holidays,
  rules: z.object({ STANDARD: z.object(goalEntries).strict(), PRIORITY: tierGoals.optional(), VIP: tierGoals.optional() }).strict()
    .transform(({ STANDARD, PRIORITY, VIP }) => ({ STANDARD, PRIORITY: PRIORITY === undefined ? VIP ?? null : PRIORITY })),
}).strict().refine(policy => !policy.enabled || policy.week.some(day => day.length));

const metricPlan = z.object({
  target: z.number().int().min(1).max(43200),
  schedule: z.object({ week, holidays }).strict().refine(schedule => schedule.week.some(day => day.length)).nullable(),
}).strict().nullable();
export const slaPlanSchema = z.object({ response: metricPlan, resolution: metricPlan }).strict();

export const defaultPolicy = {
  enabled: false,
  week: Array.from({ length: 7 }, (_, index) => index < 5 ? [{ start: '08:00', end: '12:00' }, { start: '13:00', end: '17:00' }] : []),
  holidays: [],
  rules: {
    STANDARD: {
      LOW: { response: 480, resolution: 2400, calendar: 'BUSINESS' },
      MEDIUM: { response: 240, resolution: 960, calendar: 'BUSINESS' },
      HIGH: { response: 60, resolution: 480, calendar: 'EXTENDED' },
      URGENT: { response: 30, resolution: 240, calendar: 'CONTINUOUS' },
    },
    PRIORITY: null,
  },
};

export async function readPolicy(connection, organizationId) {
  const [[row]] = await connection.execute('SELECT policy FROM sla_settings WHERE organization_id = ?', [organizationId]);
  return row?.policy ? policySchema.parse(row.policy) : structuredClone(defaultPolicy);
}

const minute = 60_000;
const day = 24 * 60 * minute;
// The workspace calendar uses Vietnam time. Deadlines are stored and returned in UTC.
const vietnamOffset = 7 * 60 * minute;
const minutesSinceMidnight = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function* windows(from, week, holidays) {
  const start = from + vietnamOffset;
  const daysOff = new Set(holidays.map(item => item.date));
  const ordered = week.map(slots => [...slots].sort((a, b) => a.start.localeCompare(b.start)));
  for (let midnight = Math.floor(start / day) * day; ; midnight += day) {
    const date = new Date(midnight);
    if (daysOff.has(date.toISOString().slice(0, 10))) continue;
    for (const slot of ordered[(date.getUTCDay() + 6) % 7]) {
      const begin = Math.max(start, midnight + minutesSinceMidnight(slot.start) * minute);
      const end = midnight + minutesSinceMidnight(slot.end) * minute;
      if (begin < end) yield [begin - vietnamOffset, end - vietnamOffset];
    }
  }
}

export function businessDeadline(startedAt, minutes, week, holidays) {
  let remaining = minutes * minute;
  for (const [start, end] of windows(+startedAt, week, holidays)) {
    if (remaining <= end - start) return new Date(start + remaining);
    remaining -= end - start;
  }
}

export function coverageTimestamp(from, minutes, schedule) {
  if (!schedule?.week) return new Date(+from + minutes * minute);
  return businessDeadline(new Date(from), minutes, schedule.week, schedule.holidays);
}

export function coveredMilliseconds(from, until, schedule) {
  if (+from >= +until) return 0;
  if (!schedule?.week) return +until - +from;
  let covered = 0;
  for (const [start, end] of windows(+from, schedule.week, schedule.holidays)) {
    if (start >= +until) break;
    covered += Math.min(end, +until) - start;
  }
  return covered;
}

export function nextCoverageWindow(from, schedule) {
  if (!schedule?.week) return null;
  const [start, end] = windows(+from, schedule.week, schedule.holidays).next().value;
  return { start, end };
}

function coverage(target, policy) {
  if (target.calendar === 'CONTINUOUS') return null;
  if (target.calendar === 'EXTENDED') {
    return { week: Array.from({ length: 7 }, () => [{ start: '08:00', end: '22:00' }]), holidays: [] };
  }
  return { week: policy.week, holidays: policy.holidays };
}

export async function ticketDeadlines(connection, requesterId, priority, startedAt) {
  const [[member]] = await connection.execute(
    'SELECT organization_id AS organizationId, customer_tier AS tier FROM organization_members WHERE user_id = ?', [requesterId],
  );
  if (!member) return null;
  const policy = await readPolicy(connection, member.organizationId);
  return policy.enabled ? deadlinesForPolicy(policy, member.tier, priority, startedAt) : null;
}

export function deadlinesForPolicy(policy, tier, priority, startedAt) {
  const targets = (policy.rules[tier] ?? policy.rules.STANDARD)[priority];
  const schedule = coverage(targets, policy);
  return {
    plan: { response: { target: targets.response, schedule }, resolution: { target: targets.resolution, schedule } },
    responseDueAt: coverageTimestamp(startedAt, targets.response, schedule),
    resolutionDueAt: coverageTimestamp(startedAt, targets.resolution, schedule),
    responseRiskAt: coverageTimestamp(startedAt, targets.response * 0.75, schedule),
    resolutionRiskAt: coverageTimestamp(startedAt, targets.resolution * 0.75, schedule),
  };
}
