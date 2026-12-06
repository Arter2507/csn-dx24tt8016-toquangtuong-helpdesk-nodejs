import { pool } from '../src/database/pool.js';
import { importBlog } from './import-faq.js';

try {
  console.log(await importBlog(process.argv[2], Number(process.argv[3] ?? 1)));
} finally {
  await pool.end();
}
