import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { idSchema } from '../categories/category.validator.js';
import { requireAdmin, requirePermission } from '../organizations/permissions.js';

const bases = ['GUIDE', 'PROCEDURE', 'ANNOUNCEMENT'];
const input = z.object({ name: z.string().trim().min(1).max(80), baseType: z.enum(bases), isActive: z.boolean() }).strict();
const manage = [requireAdmin, requirePermission('knowledge:review')];
const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });

async function writeType(statement, values) {
  try {
    const [result] = await pool.execute(statement, values);
    return result;
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'KNOWLEDGE_TYPE_EXISTS');
    throw error;
  }
}

export async function seedTypes(org, db = pool) {
  await db.execute(`INSERT IGNORE INTO content_types (organization_id,name,base_type,seed_key)
    VALUES (?, 'Hướng dẫn sử dụng', 'GUIDE', 'GUIDE'),
           (?, 'Quy trình nội bộ', 'PROCEDURE', 'PROCEDURE'),
           (?, 'Thông báo hệ thống', 'ANNOUNCEMENT', 'ANNOUNCEMENT')`, [org, org, org]);
}

export function registerContentTypes(routes) {
  routes.get('/content-types', async (req, res) => {
    const org = req.account.organizationId;
    await seedTypes(org);
    const [rows] = await pool.execute(
      'SELECT id,name,base_type AS baseType, seed_key AS seedKey, is_active AS isActive FROM content_types WHERE organization_id=? ORDER BY id', [org]);
    send(res, rows.map(row => ({ ...row, id: Number(row.id), isActive: Boolean(row.isActive) })));
  });
  routes.post('/content-types', ...manage, validate(input, 'body'), async (req, res) => {
    const data = req.validated.body;
    await seedTypes(req.account.organizationId);
    const result = await writeType('INSERT INTO content_types (organization_id,name,base_type,is_active) VALUES (?,?,?,?)',
      [req.account.organizationId, data.name, data.baseType, data.isActive]);
    send(res, { id: Number(result.insertId) }, 201);
  });
  routes.put('/content-types/:id', ...manage, validate(idSchema, 'params'), validate(input, 'body'), async (req, res) => {
    const { name, baseType, isActive } = req.validated.body;
    const id = req.validated.params.id;
    const org = req.account.organizationId;
    const result = await writeType('UPDATE content_types SET name=?,is_active=? WHERE id=? AND organization_id=? AND base_type=?',
      [name, isActive, id, org, baseType]);
    if (!result.affectedRows) throw new AppError(404, 'NOT_FOUND');
    res.status(204).end();
  });
  routes.delete('/content-types/:id', ...manage, validate(idSchema, 'params'), async (req, res) => {
    const [result] = await pool.execute('UPDATE content_types SET is_active=0 WHERE id=? AND organization_id=?',
      [req.validated.params.id, req.account.organizationId]);
    if (!result.affectedRows) throw new AppError(404, 'NOT_FOUND');
    res.status(204).end();
  });
}

export async function resolveContentType(account, data, current = null) {
  if (!data.contentTypeId || data.contentType === 'FAQ') return;
  const [[row]] = await pool.execute('SELECT base_type AS baseType,is_active AS active FROM content_types WHERE id=? AND organization_id=?',
    [data.contentTypeId, account.organizationId]);
  if (!row || (!row.active && data.contentTypeId !== current?.contentTypeId)) throw new AppError(422, 'KNOWLEDGE_INVALID_TYPE');
  data.contentType = row.baseType;
}
