INSERT INTO roles (code, name) VALUES
  ('USER','Người dùng nội bộ'),
  ('TECHNICIAN','Chuyên viên kỹ thuật'),
  ('ADMIN','Quản trị viên'),
  ('DISPATCHER','Điều phối viên hỗ trợ')
AS standard ON DUPLICATE KEY UPDATE name=standard.name;

INSERT IGNORE INTO user_roles (user_id, role_id, created_at)
SELECT ur.user_id, admin.id, ur.created_at FROM user_roles ur
JOIN roles legacy ON legacy.id=ur.role_id AND legacy.code='OWNER'
JOIN roles admin ON admin.code='ADMIN';

DELETE ur FROM user_roles ur JOIN roles legacy ON legacy.id=ur.role_id AND legacy.code='OWNER';
DELETE FROM roles WHERE code='OWNER';
