ALTER TABLE tickets
  ADD COLUMN handling_unit_id BIGINT UNSIGNED NULL,
  ADD COLUMN manual_routing BOOLEAN NOT NULL DEFAULT FALSE,
  ADD KEY idx_ticket_handling_unit (handling_unit_id, status, assignee_id),
  ADD CONSTRAINT fk_ticket_handling_unit FOREIGN KEY (handling_unit_id) REFERENCES organization_units(id);

ALTER TABLE access_roles ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '';

CREATE TABLE default_access_roles (
  organization_id TINYINT UNSIGNED NOT NULL,
  role ENUM('OWNER','ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  extra_permissions JSON NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (organization_id, role),
  CONSTRAINT fk_default_access_roles_org FOREIGN KEY (organization_id) REFERENCES organizations(id)
);
