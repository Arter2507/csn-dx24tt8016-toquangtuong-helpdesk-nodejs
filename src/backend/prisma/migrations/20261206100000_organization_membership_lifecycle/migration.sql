ALTER TABLE organization_members
  ADD COLUMN status ENUM('ACTIVE','PENDING_ACTIVATION','INACTIVE','LOCKED') NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN end_reason VARCHAR(500) NULL,
  ADD COLUMN joined_by BIGINT UNSIGNED NULL,
  ADD INDEX idx_members_org_status (organization_id, status);

CREATE TABLE organization_membership_periods (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  organization_id TINYINT UNSIGNED NOT NULL,
  department VARCHAR(100) NOT NULL,
  position VARCHAR(100) NOT NULL,
  role ENUM('ADMIN','TECHNICIAN','USER','DISPATCHER') NOT NULL,
  status ENUM('INACTIVE','LOCKED') NOT NULL,
  end_reason VARCHAR(500) NULL,
  joined_by BIGINT UNSIGNED NULL,
  ended_by BIGINT UNSIGNED NULL,
  joined_at DATETIME(3) NOT NULL,
  left_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_membership_periods_user (user_id, left_at, id),
  CONSTRAINT fk_membership_periods_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_membership_periods_org FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

UPDATE organization_members m JOIN users u ON u.id = m.user_id
SET m.status = CASE
  WHEN NOT u.is_active THEN 'LOCKED'
  WHEN m.employment_status = 'LEFT' THEN 'INACTIVE'
  WHEN u.password_hash IS NULL OR (u.must_change_password AND u.temp_password_reason = 'ACTIVATION') THEN 'PENDING_ACTIVATION'
  ELSE 'ACTIVE' END;

INSERT INTO organization_membership_periods (user_id, organization_id, department, position, role, status, joined_at, left_at)
SELECT m.user_id, m.organization_id, COALESCE(unit.name, m.department), m.position, m.role,
  m.status, m.joined_at, GREATEST(m.joined_at, u.updated_at)
FROM organization_members m JOIN users u ON u.id = m.user_id
LEFT JOIN organization_units unit ON unit.organization_id = m.organization_id AND unit.id = m.unit_id
WHERE m.status IN ('INACTIVE','LOCKED');

UPDATE organization_members SET unit_id = NULL, department = '', reports_to = NULL, employment_status = 'LEFT'
WHERE status = 'INACTIVE';

UPDATE users u JOIN organization_members m ON m.user_id = u.id SET u.is_active = 1 WHERE m.status = 'LOCKED';
