import { importBlog, importFaq } from '../scripts/import-faq.js';
import { pool } from '../src/database/pool.js';

try { console.log({ faq: await importFaq(), blog: await importBlog() }); } finally { await pool.end(); }
