import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { pool } from '../src/database/pool.js';
import { seedTypes } from '../src/modules/knowledge/content-types.js';
import { fold, searchTerms } from '../src/modules/knowledge/search.js';

const priorities = { 'Bình thường':'MEDIUM', 'Thấp':'LOW', 'Trung bình':'MEDIUM', 'Cao':'HIGH', 'Khẩn cấp':'URGENT' };
const groups = [
  ['ACCOUNT','Tài khoản',/^(quan ly )?tai khoan\b/],
  ['NETWORK','Mạng',/^mang\b/],
  ['HARDWARE','Phần cứng',/^phan cung\b/],
  ['SOFTWARE','Phần mềm',/^phan mem\b/],
  ['EMAIL','Email',/^email\b/],
  ['SECURITY','Bảo mật',/^bao mat\b/],
  ['POLICY','Chính sách',/^chinh sach\b/],
  ['TIPS','Mẹo IT',/^meo\b/],
  ['MAINTENANCE','Bảo trì',/^nang cap\b/],
  ['NEWS','Tin tức',/^tin tuc\b/],
];
const common = z.object({
  id:z.string().trim().min(1).max(100),
  title:z.string().trim().min(1).max(255),
  category:z.string().trim().min(1).max(100),
  content:z.string().refine(value => value.trim().length > 0),
  priority:z.enum(Object.keys(priorities)),
  index_topic:z.string().trim().max(500).optional(),
  image_ref:z.string().trim().max(500).nullable().optional(),
  author:z.string().trim().max(255).nullable().optional(),
  source:z.string().trim().max(255).nullable().optional(),
}).strict();

const faq = common.extend({ error_code:z.string().trim().max(50).nullable().optional() });
const blog = common.extend({ publish_date:z.iso.date(), summary:z.string().trim().max(500) });
const datasets = {
  FAQ: { schema: faq, file: new URL('../data/it-helpdesk-faq.json', import.meta.url) },
  BLOG: { schema: blog, file: new URL('../data/it-helpdesk-news-blog.json', import.meta.url) },
};

export function importFaq(file, org) {
  return importKnowledge('FAQ', file, org);
}

export function importBlog(file, org) {
  return importKnowledge('BLOG', file, org);
}

async function importKnowledge(kind, file, org = 1) {
  const dataset = datasets[kind];
  const rows = z.array(dataset.schema).min(1).parse(JSON.parse((await readFile(file ?? dataset.file,'utf8')).replace(/^\uFEFF/,'')));
  if (new Set(rows.map(row=>row.id.toLowerCase())).size !== rows.length)
    throw new Error('Bộ dữ liệu có mã tham chiếu trùng.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[organization]] = await conn.execute('SELECT id FROM organizations WHERE id=? FOR UPDATE',[org]);
    if (!organization) throw new Error('Không tìm thấy tổ chức để nhập dữ liệu.');
    const [categories] = await conn.query('SELECT id,code,name FROM categories ORDER BY id');
    const [authors] = await conn.execute('SELECT u.id,u.full_name AS name FROM users u JOIN organization_members m ON m.user_id=u.id WHERE m.organization_id=?',[org]);
    const [existing] = await conn.execute('SELECT external_id FROM knowledge_articles WHERE organization_id=? AND external_id IS NOT NULL',[org]);
    const assigned = new Set(existing.map(row=>row.external_id.toLowerCase()));
    const types = new Map();
    if (kind === 'BLOG') {
      await seedTypes(org, conn);
      const [rows] = await conn.execute('SELECT id, COALESCE(seed_key,base_type) AS seed FROM content_types WHERE organization_id=? ORDER BY seed_key IS NULL,id', [org]);
      for (const row of rows) if (!types.has(row.seed)) types.set(row.seed, row.id);
    }
    const [[order]] = await conn.execute('SELECT COALESCE(MAX(faq_order),0) AS current FROM knowledge_articles WHERE organization_id=? AND content_type=?',[org,'FAQ']);
    let next = Number(order.current);
    let inserted = 0;
    for (const row of rows) {
      if (assigned.has(row.id.toLowerCase())) continue;
      const group = groups.find(([, , initial]) => initial.test(fold(row.category)));
      const name = group?.[1] ?? row.category.split('&')[0].trim().split(/\s+/u).slice(0,2).join(' ');
      const code = group?.[0] ?? 'KB-' + fold(name).replaceAll(' ','-').toUpperCase().slice(0,20);
      let category = categories.find(entry=>entry.code===code) ?? categories.find(entry=>fold(entry.name)===fold(name));
      if (!category) {
        const [result] = await conn.execute('INSERT INTO categories (code,name,is_active,created_at,updated_at) VALUES (?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',[code,name]);
        category = {id:result.insertId,code,name};
        categories.push(category);
      }
      const nameFromDataset = row.author || 'Đội ngũ Hỗ trợ IT';
      const authorName = fold(nameFromDataset.replace(/\s+-\s+.*$/u,''));
      const people = authors.filter(user=>fold(user.name)===authorName);
      const author = people.length===1 ? people[0].id : null;
      const tags = [...new Set([...(row.index_topic ?? '').split('&').map(x=>x.trim()),
        ...searchTerms(row.index_topic ?? '')].filter(x=>x.length>=2 && x.length<=40))].slice(0,12);
      const slug = fold(row.title).replaceAll(' ','-').slice(0,150).replace(/-+$/,'');
      const type = kind === 'FAQ' ? 'FAQ' :
        /\b(canh bao|bao tri|thong bao)\b/.test(fold(row.title + ' ' + row.category)) ? 'ANNOUNCEMENT' : 'GUIDE';
      if (kind === 'BLOG' && !types.has(type)) throw new Error('Thiếu loại nội dung: ' + type);
      const priority = priorities[row.priority];
      const published = kind === 'BLOG' ? row.publish_date + ' 00:00:00' : null;
      await conn.execute(
        'INSERT INTO knowledge_articles (organization_id,external_id,slug,error_code,title,category_id,tags,priority,body,image_ref,author_id,author_name,source,faq_order,content_type,content_type_id,short_summary,featured,published_at,visibility,status) ' +
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,COALESCE(?,UTC_TIMESTAMP(3)),'PUBLIC','PUBLISHED')",
        [org,row.id,slug || null,row.error_code || null,row.title,category.id,JSON.stringify(tags),priority,
          row.content,row.image_ref || null,author,kind === 'BLOG' || !author ? nameFromDataset : null,row.source || null,
          kind === 'FAQ' ? ++next : 0,type,types.get(type) ?? null,row.summary ?? '',kind === 'BLOG' && priority === 'URGENT',published],
      );
      inserted++;
    }
    await conn.commit();
    return { inserted, skipped:rows.length-inserted };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await importFaq(process.argv[2], Number(process.argv[3] ?? 1)));
  } finally {
    await pool.end();
  }
}
