import assert from 'node:assert/strict';
import test from 'node:test';
import { businessDeadline, policySchema, readPolicy, ticketDeadlines } from '../src/modules/sla/policy.js';

import { resumeResolutionValues, ticketSla } from '../src/modules/sla/clock.js';

test('SLA uses Vietnam working hours, breaks, weekends and holidays', async () => {
  const policy = await readPolicy({ execute: async () => [[]] }, 1);
  const { week } = policy;
  assert.equal(businessDeadline(new Date('2026-11-26T04:30:00Z'), 60, week, []).toISOString(), '2026-11-26T06:30:00.000Z');
  const holidays = [{ date: '2026-11-30', name: 'Holiday' }];
  assert.equal(businessDeadline(new Date('2026-11-27T09:30:00Z'), 60, week, holidays).toISOString(), '2026-12-01T01:30:00.000Z');
  assert.equal(businessDeadline(new Date('2026-11-27T10:00:00Z'), 30, week, []).toISOString(), '2026-11-30T01:30:00.000Z');
  assert.equal(policySchema.safeParse({ ...policy, enabled: true, week: week.map(() => []) }).success, false);
  assert.equal(policySchema.safeParse({ ...policy, holidays: [...holidays, ...holidays] }).success, false);
  week[0].push({ start: '09:00', end: '11:00' });
  assert.equal(policySchema.safeParse(policy).success, false);
});

test('resolution pause excludes working time without erasing a breach', async () => {
  const { week } = await readPolicy({ execute: async () => [[]] }, 1);
  const schedule = { week, holidays: [{ date: '2026-11-30', name: 'Holiday' }] };
  const createdAt = new Date('2026-11-26T04:00:00Z');
  const held = new Date('2026-11-26T04:30:00Z');
  const due = new Date('2026-11-26T07:00:00Z');
  const row = { createdAt, resolutionDueAt: due, resolutionRiskAt: new Date('2026-11-26T06:30:00Z'),
    slaPlan: { resolution: { schedule } }, slaHoldAt: held, slaHoldReason: 'CUSTOMER' };
  const resumeAt = new Date('2026-11-27T09:30:00Z');
  const result = resumeResolutionValues(row, resumeAt);
  assert.equal(result.due.toISOString(), '2026-12-01T02:00:00.000Z');
  assert.equal(result.risk.toISOString(), '2026-12-01T01:30:00.000Z');
  assert.equal(result.excludedMs, 12 * 60 * 60000);
  assert.equal(ticketSla(row, resumeAt).resolution.state, 'paused');
  assert.equal(ticketSla(row, resumeAt).resolution.remainingMs, 90 * 60000);
  const late = { ...row, slaHoldAt: new Date('2026-11-26T07:01:00Z') };
  assert.equal(resumeResolutionValues(late, resumeAt).due, due);
  assert.equal(ticketSla(late, resumeAt).resolution.state, 'overdue');
});

test('SLA goals support continuous coverage and extended shifts', async () => {
  const policy = await readPolicy({ execute: async () => [[]] }, 1);
  policy.enabled = true;
  const db = { execute: async (sql) => sql.includes('organization_members')
    ? [[{ organizationId: 1, tier: 'STANDARD' }]]
    : [[{ policy }]] };
  const fridayNight = new Date('2026-11-27T15:00:00Z');
  const critical = await ticketDeadlines(db, 1, 'URGENT', fridayNight);
  assert.equal(critical.responseDueAt.toISOString(), '2026-11-27T15:30:00.000Z');
  assert.equal(critical.responseRiskAt.toISOString(), '2026-11-27T15:22:30.000Z');
  assert.equal(critical.resolutionDueAt.toISOString(), '2026-11-27T19:00:00.000Z');
  const high = await ticketDeadlines(db, 1, 'HIGH', fridayNight);
  assert.equal(high.responseDueAt.toISOString(), '2026-11-28T02:00:00.000Z');
});
