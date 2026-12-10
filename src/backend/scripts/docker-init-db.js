import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pool } from '../src/database/pool.js';
import { config } from '../src/configs/env.js';
import { importBlog, importFaq } from './import-faq.js';
import { backfillOrganizationUnits } from './backfill-organization-units.js';
import { seedTicketNumberRules } from './seed-ticket-number-rules.js';

async function migrationsCurrent() {
  let rows;
  try {
    [rows] = await pool.query('SELECT migration_name, checksum, finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL');
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return false;
    throw error;
  }
  const directory = new URL('../prisma/migrations/', import.meta.url);
  const folders = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isDirectory());
  if (folders.length !== rows.length || rows.some(row => !row.finished_at)) return false;
  const applied = new Map(rows.map(row => [row.migration_name, row.checksum]));
  const matches = await Promise.all(folders.map(async ({ name }) => {
    const sql = await readFile(new URL(name + '/migration.sql', directory));
    return createHash('sha256').update(sql).digest('hex') === applied.get(name);
  }));
  return matches.every(Boolean);
}

async function deployMigrations() {
  if (await migrationsCurrent()) {
    console.log('MySQL migrations verified against applied checksums.');
    return;
  }
  const db = config.database;
  const databaseUrl = new URL('mysql://' + db.host + ':' + db.port);
  databaseUrl.username = encodeURIComponent(db.user);
  databaseUrl.password = encodeURIComponent(db.password);
  databaseUrl.pathname = '/' + encodeURIComponent(db.database);
  const migration = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: databaseUrl.href },
    stdio: 'inherit',
  });
  if (migration.error) throw migration.error;
  if (migration.status !== 0) throw new Error('MySQL migration failed with exit code ' + migration.status);
}

try {
  await deployMigrations();
  if (process.env.MYSQL_IMPORT_FAQ === 'true') console.log('FAQ:', await importFaq());
  if (process.env.MYSQL_IMPORT_BLOG === 'true') console.log('Blog:', await importBlog());
  await backfillOrganizationUnits(pool);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await seedTicketNumberRules(conn);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
} finally {
  await pool.end();
}
