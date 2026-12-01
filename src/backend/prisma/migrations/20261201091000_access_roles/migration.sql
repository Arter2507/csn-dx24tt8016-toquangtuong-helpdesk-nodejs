CREATE TABLE access_roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  base_role ENUM('OWNER','ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL,
  permissions JSON NOT NULL,
  archived_at DATETIME(3) NULL,
  UNIQUE KEY uq_access_roles_name (organization_id, name),
  UNIQUE KEY uq_access_roles_id (organization_id, id),
  CONSTRAINT fk_access_roles_org FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

ALTER TABLE organization_members
  ADD COLUMN access_role_id BIGINT UNSIGNED NULL,
  ADD KEY idx_members_access_role (organization_id, access_role_id),
  ADD CONSTRAINT fk_members_access_role FOREIGN KEY (organization_id, access_role_id)
    REFERENCES access_roles(organization_id, id);
