-- Preserve account and membership IDs. The administrator role now carries the full management policy.
UPDATE organization_members
SET role='ADMIN', position=IF(position='Chủ sở hữu','Quản trị viên',position)
WHERE role='OWNER';
UPDATE access_roles SET base_role='ADMIN' WHERE base_role='OWNER';

UPDATE default_access_roles admin
JOIN default_access_roles former ON former.organization_id=admin.organization_id AND former.role='OWNER'
SET admin.description=IF(admin.description='',former.description,admin.description),
    admin.extra_permissions=JSON_MERGE_PRESERVE(admin.extra_permissions,former.extra_permissions),
    admin.is_active=1
WHERE admin.role='ADMIN';

DELETE former FROM default_access_roles former
JOIN default_access_roles admin ON admin.organization_id=former.organization_id AND admin.role='ADMIN'
WHERE former.role='OWNER';

UPDATE default_access_roles SET role='ADMIN',is_active=1 WHERE role='OWNER';
UPDATE default_access_roles SET is_active=1 WHERE role='ADMIN';

ALTER TABLE organization_members
  MODIFY role ENUM('ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL;
ALTER TABLE access_roles
  MODIFY base_role ENUM('ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL;
ALTER TABLE default_access_roles
  MODIFY role ENUM('ADMIN','DISPATCHER','TECHNICIAN','USER') NOT NULL;

ALTER TABLE organizations DROP FOREIGN KEY fk_organizations_owner, DROP COLUMN owner_id;
