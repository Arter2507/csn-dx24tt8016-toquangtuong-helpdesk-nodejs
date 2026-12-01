import { coveredMilliseconds, coverageTimestamp, nextCoverageWindow } from './policy.js';

export const externalHoldReasons = ['MAINTENANCE', 'THIRD_PARTY'];
const minute = 60_000;
const names = ['response', 'resolution'];

export const slaColumns = `sla_plan AS slaPlan, sla_hold_at AS slaHoldAt, sla_hold_reason AS slaHoldReason,
  sla_excluded_ms AS slaExcludedMs, response_risk_at AS responseRiskAt, resolution_risk_at AS resolutionRiskAt,
  response_due_at AS responseDueAt, resolution_due_at AS resolutionDueAt, first_response_at AS firstResponseAt`;

export function ticketSla(row, now = new Date()) {
  if (!row.responseDueAt && !row.resolutionDueAt) return null;
  const metrics = {};
  for (const name of names) {
    const due = row[name + 'DueAt'];
    if (!due) continue;
    const finished = name === 'response' ? row.firstResponseAt : row.resolvedAt;
    const held = name === 'resolution' && !finished ? row.slaHoldAt : null;
    const through = finished ?? held ?? now;
    const schedule = row.slaPlan?.[name]?.schedule;
    const remainingMs = coveredMilliseconds(through, due, schedule);
    const elapsedMs = Math.max(0, coveredMilliseconds(row.createdAt, through, schedule) -
      (name === 'resolution' ? Number(row.slaExcludedMs ?? 0) : 0));
    // A hold recorded after the deadline cannot erase an existing breach.
    const risk = row[name + 'RiskAt'] ?? new Date(+due - 30 * minute);
    const state = finished ? (+finished <= +due ? 'met' : 'missed') :
      +through > +due ? 'overdue' : held ? 'paused' : +through >= +risk ? 'near' : 'open';
    metrics[name] = { state, remainingMs, elapsedMs, dueAt: due, riskAt: risk, window: state === 'near' || state === 'open'
      ? nextCoverageWindow(now, schedule)
      : null };
  }
  return { ...metrics, holdReason: row.slaHoldReason ?? null, sampledAt: +now };
}

export async function pauseResolution(conn, id, reason, at) {
  await conn.execute(
    'UPDATE tickets SET sla_hold_at = ?, sla_hold_reason = ? WHERE id = ? AND resolution_due_at IS NOT NULL',
    [at, reason, id],
  );
}

export function resumeResolutionValues(row, now) {
  const { slaHoldAt: held, resolutionDueAt: due, resolutionRiskAt: risk } = row;
  const schedule = row.slaPlan?.resolution?.schedule;
  const remaining = coveredMilliseconds(held, due, schedule);
  const untilRisk = risk ? coveredMilliseconds(held, risk, schedule) : 0;
  return {
    due: remaining > 0 ? coverageTimestamp(now, remaining / minute, schedule) : due,
    risk: untilRisk > 0 ? coverageTimestamp(now, untilRisk / minute, schedule) : risk,
    excludedMs: coveredMilliseconds(held, now, schedule),
  };
}

export async function resumeResolution(conn, id, row, now) {
  if (!row.slaHoldAt) return;
  const { due, risk, excludedMs } = resumeResolutionValues(row, now);
  await conn.execute(`UPDATE tickets SET
      resolution_warning_due_at = IF(resolution_warning_due_at = resolution_due_at, ?, resolution_warning_due_at),
      resolution_due_at = ?, resolution_risk_at = ?, sla_excluded_ms = sla_excluded_ms + ?,
      sla_hold_at = NULL, sla_hold_reason = NULL WHERE id = ?`,
    [due, due, risk, excludedMs, id]);
}
