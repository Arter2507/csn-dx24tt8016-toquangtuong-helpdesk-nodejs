ALTER TABLE tickets
  ADD COLUMN sla_plan JSON NULL,
  ADD COLUMN sla_hold_at DATETIME(3) NULL,
  ADD COLUMN sla_hold_reason VARCHAR(24) NULL,
  ADD COLUMN sla_excluded_ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN response_risk_at DATETIME(3) NULL,
  ADD COLUMN resolution_risk_at DATETIME(3) NULL,
  ADD COLUMN response_breached_due_at DATETIME(3) NULL,
  ADD COLUMN resolution_breached_due_at DATETIME(3) NULL;
