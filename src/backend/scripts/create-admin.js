import { z } from 'zod';
import { hash } from 'bcryptjs';
import { pool } from '../src/database/pool.js';
import { usernameInput } from '../src/modules/auth/username.js';
import { allocateEmployeeCode } from '../src/modules/organizations/employee-numbering.js';
import { newPassword } from '../src/modules/auth/auth.routes.js';

const { email, fullName, password, username } = z.object({
  email: z.email().max(254),
  fullName: z.string().trim().min(1).max(150),
  password: newPassword,
  username: usernameInput.optional(),
}).parse({
  email: process.env.APP_ADMIN_EMAIL?.trim().toLowerCase(),
  fullName: process.env.APP_ADMIN_NAME,
  password: process.env.APP_ADMIN_PASSWORD,
  username: process.env.APP_ADMIN_USERNAME || 'admin',
});

const connection = await pool.getConnection();
try {
  const passwordHash = await hash(password, 12);
  await connection.beginTransaction();
  const [[organization]] = await connection.execute('SELECT id FROM organizations WHERE id = 1 FOR UPDATE');
  const [[admin]] = await connection.execute("SELECT user_id FROM organization_members WHERE organization_id=1 AND role='ADMIN' AND access_role_id IS NULL LIMIT 1");
  if (!organization || admin) throw new Error('Tổ chức chưa được khởi tạo hoặc đã có Quản trị viên.');
  const [{ insertId }] = await connection.execute(
    'INSERT INTO users (email, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))',
    [email, username, fullName, passwordHash],
  );
  const code = await allocateEmployeeCode(connection, organization.id, fullName, null);
  await connection.execute("INSERT INTO organization_members (user_id, organization_id, employee_code, role, joined_at) VALUES (?, 1, ?, 'ADMIN', UTC_TIMESTAMP(3))", [insertId,code]);
  await connection.commit();
  console.log('Đã tạo Quản trị viên.');
} catch (error) {
  await connection.rollback();
  throw error;
} finally {
  connection.release();
  await pool.end();
}
