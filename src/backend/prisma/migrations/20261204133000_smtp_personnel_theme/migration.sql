ALTER TABLE users ADD theme_settings JSON NULL;
ALTER TABLE organization_members
  ADD reports_to BIGINT UNSIGNED NULL,
  ADD employment_started DATE NULL,
  ADD employment_status ENUM('EMPLOYED','PROBATION','LEFT') NOT NULL DEFAULT 'EMPLOYED',
  ADD CONSTRAINT fk_member_reports_to FOREIGN KEY (reports_to) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE smtp_settings (
  organization_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  provider VARCHAR(20) NOT NULL,
  host VARCHAR(253) NOT NULL,
  port SMALLINT UNSIGNED NOT NULL,
  secure_type ENUM('NONE','TLS','STARTTLS') NOT NULL,
  username VARCHAR(254) NOT NULL,
  encrypted_password VARCHAR(2048) NOT NULL,
  from_email VARCHAR(254) NOT NULL,
  from_name VARCHAR(150) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at DATETIME(3) NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_notification_rules (
  organization_id TINYINT UNSIGNED NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (organization_id, event_type),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  status ENUM('SENT','FAILED') NOT NULL,
  error_message VARCHAR(500) NULL,
  sent_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_email_logs_org (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE email_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  fields JSON NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  available_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_email_outbox_ready (available_at,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
