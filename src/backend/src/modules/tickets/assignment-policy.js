export const assignmentDueAt = "TIMESTAMPADD(MINUTE, CASE priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 5 ELSE 10 END, created_at)";
export const awaitingAssignment = "status = 'NEW' AND assignee_id IS NULL AND archived_at IS NULL";
