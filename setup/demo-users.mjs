import bcrypt from 'bcryptjs';
import { pool } from './src/database/pool.js';

const accounts = [
  ['anhduy','Phạm Hoàng Anh Duy','USER'],
  ['ngocmai','Nguyễn Thị Ngọc Mai','DISPATCHER'],
  ['minhkhang','Trần Minh Khang','TECHNICIAN'],
  ['admin','Tô Quang Tường','ADMIN'],
];
const db = await pool.getConnection();
try {
  const [[{name}]] = await db.query('SELECT DATABASE() AS name');
  if (name !== 'helpdesk_demo' || process.env.NODE_ENV !== 'development') throw Error('Chỉ dùng cho demo.');
  await db.beginTransaction();
  await db.query('SELECT id FROM organizations WHERE id=1 FOR UPDATE');
  const [users] = await db.query('SELECT username FROM users');
  if (!users.length) {
    const [unit] = await db.execute("INSERT INTO organization_units (organization_id,code,name) VALUES (1,'DEMO-IT','Hỗ trợ kỹ thuật')");
    for (const [username, fullName, role] of accounts) {
      const [user] = await db.execute('INSERT INTO users (username,email,full_name,password_hash,created_at,updated_at) VALUES (?,?,?,?,NOW(3),NOW(3))',
        [username,username+'@demo.invalid',fullName,await bcrypt.hash('Demo@Help26',12)]);
      await db.execute('INSERT INTO organization_members (organization_id,user_id,role,unit_id,department,employee_code,joined_at) VALUES (1,?,?,?,?,?,NOW(3))',
        [user.insertId,role,unit.insertId,'Hỗ trợ kỹ thuật','DEMO-'+user.insertId]);
    }
    const [result] = await db.execute(`
      INSERT INTO technician_categories (user_id,category_id,created_at)
      SELECT u.id,c.id,NOW(3) FROM users u JOIN categories c ON c.name='Mạng'
      WHERE u.username='minhkhang' AND u.email='minhkhang@demo.invalid'
    `);
    if (!result.affectedRows) throw Error('Thiếu danh mục Mạng trong dữ liệu demo.');
  } else if (!accounts.every(([name])=>users.some(u=>u.username===name))) throw Error('Dữ liệu demo đã khác. Không ghi đè.');
  await db.commit();
} catch(error) {
  await db.rollback();
  throw error;
} finally {
  db.release();
  await pool.end();
}
