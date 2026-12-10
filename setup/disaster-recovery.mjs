import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, copyFile, link, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [operation, filename, envFilename, project, mode = 'dev'] = process.argv.slice(2);
const magic = Buffer.from('THT-DR1\n');
const areas = ['uploads', 'backups'];
const quote = name => '\x60' + String(name).replaceAll('\x60', '\x60\x60') + '\x60';
const validProject = /^[a-z0-9][a-z0-9_-]*$/;

function command(program, args, { input, output, quiet = false } = {}) {
  const child = spawn(program, args, {
    cwd: root,
    windowsHide: true,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'ignore'],
  });
  const chunks = [];
  const exited = new Promise((accept, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0
      ? accept(Buffer.concat(chunks).toString('utf8'))
      : reject(new Error(program + ' ' + args[0] + ' thất bại (mã ' + code + ')')));
  });
  if (!output) child.stdout.on('data', chunk => { if (!quiet) chunks.push(chunk); });
  return Promise.all([
    exited,
    input && pipeline(createReadStream(input), child.stdin),
    output && pipeline(child.stdout, createWriteStream(output, { flags: 'wx', mode: 0o600 })),
  ]).then(([result]) => result);
}

const docker = (args, options) => command('docker', args, options);
const composeFile = mode === 'prod' ? 'docker/compose.prod.yaml' : 'docker/compose.yaml';
const envFile = envFilename && resolve(envFilename);
const compose = (args, options) => docker(['compose', '--project-name', project,
  '--env-file', envFile, '-f', composeFile, ...args], options);
const mysql = (database, options, sql = '') => compose(['exec', '-T', 'db', 'sh', '-ec',
  'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot --batch --raw --skip-column-names "$@"',
  'mysql', ...(database ? [database] : []), ...(sql ? ['-e', sql] : []),
], options);
const tar = (args, options) => command('tar', args, options);

async function encrypt(source, destination, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(password, salt, 32), iv);
  const header = Buffer.concat([magic, salt, iv]);
  cipher.setAAD(header);
  await writeFile(destination, header, { flag: 'wx', mode: 0o600 });
  await pipeline(createReadStream(source), cipher, createWriteStream(destination, { flags: 'a' }));
  await appendFile(destination, cipher.getAuthTag());
}

async function decrypt(source, destination, password) {
  const file = await open(source, 'r');
  try {
    const { size } = await file.stat();
    const header = Buffer.alloc(magic.length + 28);
    const tag = Buffer.alloc(16);
    if (size <= header.length + tag.length) throw new Error('Gói phục hồi không hợp lệ.');
    await file.read(header, 0, header.length, 0);
    await file.read(tag, 0, tag.length, size - tag.length);
    if (!header.subarray(0, magic.length).equals(magic)) throw new Error('Gói phục hồi không hợp lệ.');
    const key = scryptSync(password, header.subarray(magic.length, magic.length + 16), 32);
    const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(-12));
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    await pipeline(createReadStream(source, { start: header.length, end: size - tag.length - 1 }),
      decipher, createWriteStream(destination, { flags: 'wx', mode: 0o600 }))
      .catch(() => { throw new Error('Không xác thực được gói phục hồi hoặc khóa mã hóa.'); });
  } finally {
    await file.close();
  }
}

async function validateForeignKeys(database) {
  const metadata = await mysql(database, {}, "SELECT CONSTRAINT_NAME, TABLE_NAME, COLUMN_NAME, "
    + "REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE "
    + "WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL "
    + "ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION");
  const keys = new Map();
  for (const line of metadata.trimEnd().split('\n').filter(Boolean)) {
    const [name, table, column, schema, target, targetColumn] = line.split('\t');
    if (schema !== database) throw new Error('Bản sao có khóa ngoại ngoài cơ sở dữ liệu ứng dụng.');
    const id = table + '.' + name;
    if (!keys.has(id)) keys.set(id, { table, target, columns: [] });
    keys.get(id).columns.push([column, targetColumn]);
  }
  const checks = [...keys].map(([id, { table, target, columns }]) => {
    const equality = columns.map(([column, targetColumn]) => 'p.' + quote(targetColumn) + ' = c.' + quote(column));
    const populated = columns.map(([column]) => 'c.' + quote(column) + ' IS NOT NULL');
    return "SELECT CONVERT(X'" + Buffer.from(id).toString('hex') + "' USING utf8mb4) AS broken FROM DUAL "
      + 'WHERE EXISTS (SELECT 1 FROM ' + quote(table) + ' c WHERE ' + populated.join(' AND ')
      + ' AND NOT EXISTS (SELECT 1 FROM ' + quote(target) + ' p WHERE ' + equality.join(' AND ') + '))';
  });
  if (!checks.length) throw new Error('Không tìm thấy ràng buộc khóa ngoại ứng dụng.');
  const failures = await mysql(database, {}, checks.join(' UNION ALL '));
  if (failures.trim()) throw new Error('Khóa ngoại không hợp lệ: ' + failures.trim().replaceAll('\n', ', '));
  console.log('Đã kiểm tra ' + checks.length + ' ràng buộc khóa ngoại.');
}

function recoverySettings(config) {
  const { db, backend } = config.services;
  return {
    ...Object.fromEntries(['MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_ROOT_PASSWORD']
      .map(name => [name, db.environment[name]])),
    ...Object.fromEntries(['JWT_SECRET', 'SMTP_ENCRYPTION_KEY', 'INBOUND_MAIL_TOKEN', 'SMTP_PASSWORD']
      .map(name => [name, backend.environment[name]])),
  };
}

async function migrationDigest() {
  const directory = resolve(root, 'src/backend/prisma/migrations');
  const dirs = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isDirectory());
  const hash = createHash('sha256');
  for (const name of dirs.map(entry => entry.name).sort()) {
    hash.update(name + '\0');
    hash.update((await readFile(resolve(directory, name, 'migration.sql'), 'utf8')).replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex');
}

async function backup(work, destination, password) {
  const db = (await compose(['ps', '-q', 'db'])).trim();
  const backend = (await compose(['ps', '-a', '-q', 'backend'])).trim();
  if (!db || !backend) throw new Error('Cần dự án Docker có dịch vụ db và backend đã cài đặt.');
  const running = (await compose(['ps', '-q', 'backend'])).trim();
  const config = JSON.parse(await compose(['config', '--format', 'json']));
  const settings = recoverySettings(config);
  const actualEnvironment = await docker(['inspect', '--format', '{{json .Config.Env}}', db, backend]);
  const values = new Map(actualEnvironment.trim().split('\n').flatMap(line => JSON.parse(line))
    .map(item => [item.slice(0, item.indexOf('=')), item.slice(item.indexOf('=') + 1)]));
  if (Object.entries(settings).some(([name, value]) => (values.get(name) ?? '') !== (value ?? ''))) {
    throw new Error('Tệp môi trường hoặc biến shell khác cấu hình của dịch vụ nguồn đang cài đặt.');
  }
  const env = await readFile(envFile, 'utf8');
  const template = await readFile(resolve(root, composeFile), 'utf8');
  const names = new Set([...template.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map(match => match[1]));
  const overrides = [...names].filter(name => Object.hasOwn(process.env, name))
    .map(name => name + "='" + process.env[name].replaceAll("'", "\\'") + "'");
  await writeFile(resolve(work, 'compose.env'), [env, ...overrides].join('\n') + '\n', { mode: 0o600 });
  await writeFile(resolve(work, 'manifest.json'), JSON.stringify({
    version: 1, mode, database: config.services.db.environment.MYSQL_DATABASE,
    image: config.services.db.image, migrations: await migrationDigest(), settings, createdAt: new Date().toISOString(),
  }), { mode: 0o600 });
  await tar(['-czf', resolve(work, 'deployment.tar.gz'), '-C', root, composeFile,
    'docker/backend.Dockerfile', 'docker/frontend.Dockerfile', 'docker/Caddyfile',
    'docker/collect-runtime-logs.mjs', 'src/backend/prisma']);
  if (running) await compose(['stop', 'backend']);
  try {
    await compose(['exec', '-T', 'db', 'sh', '-ec',
      'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysqldump -uroot --single-transaction --quick --hex-blob '
      + '--routines --events --triggers --no-tablespaces --set-gtid-purged=OFF "$MYSQL_DATABASE"'],
    { output: resolve(work, 'database.sql') });
    for (const area of areas) {
      await docker(['cp', backend + ':/data/' + area + '/.', '-'], { output: resolve(work, area + '.tar') });
    }
  } finally {
    if (running) await compose(['start', 'backend']);
  }
  const archive = resolve(work, 'archive.tar.gz');
  await tar(['-czf', archive, '-C', work, 'manifest.json', 'database.sql', 'compose.env',
    'deployment.tar.gz', ...areas.map(area => area + '.tar')]);
  const pending = destination + '.' + randomUUID() + '.part';
  try {
    await encrypt(archive, pending, password);
    await link(pending, destination);
  } finally {
    await rm(pending, { force: true });
  }
}

async function restore(work, source, password) {
  const archive = resolve(work, 'archive.tar.gz');
  await decrypt(source, archive, password);
  await tar(['-xzf', archive, '-C', work, 'manifest.json', 'database.sql', 'compose.env',
    'deployment.tar.gz', ...areas.map(area => area + '.tar')]);
  const manifest = JSON.parse(await readFile(resolve(work, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || manifest.mode !== mode || !/^[a-zA-Z0-9_]+$/.test(manifest.database)) {
    throw new Error('Phiên bản hoặc chế độ Compose của gói phục hồi không khớp.');
  }
  if (manifest.migrations !== await migrationDigest()) {
    throw new Error('Mã nguồn đích cần dùng cùng bộ migration với bản sao.');
  }
  const labels = ['--filter', 'label=com.docker.compose.project=' + project, '-q'];
  for (const args of [['ps', '-a'], ['volume', 'ls'], ['network', 'ls']]) {
    if ((await docker([...args, ...labels])).trim()) throw new Error('Dùng tên dự án Docker mới, chưa có tài nguyên.');
  }
  await copyFile(resolve(work, 'compose.env'), envFile, 1);
  const config = JSON.parse(await compose(['config', '--format', 'json']));
  const dbConfig = config.services.db;
  if (dbConfig.image !== manifest.image || JSON.stringify(recoverySettings(config)) !== JSON.stringify(manifest.settings)) {
    throw new Error('Phiên bản MySQL hoặc cấu hình xác thực đích không khớp gói phục hồi.');
  }
  // Validate in a separate schema while backend and frontend remain stopped.
  await compose(['up', '-d', '--wait', 'db']);
  const scratch = 'restore_check_' + randomBytes(8).toString('hex');
  await mysql(null, {}, 'CREATE DATABASE ' + quote(scratch));
  try {
    await mysql(scratch, { input: resolve(work, 'database.sql') });
    await validateForeignKeys(scratch);
  } finally {
    await mysql(null, {}, 'DROP DATABASE ' + quote(scratch));
  }
  const objects = await mysql(manifest.database, {}, 'SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
  if (objects.trim() !== '0') throw new Error('Cơ sở dữ liệu đích phải trống.');
  await mysql(manifest.database, { input: resolve(work, 'database.sql') });
  await validateForeignKeys(manifest.database);
  await compose(['build', 'backend']);
  for (const area of areas) {
    await compose(['run', '--rm', '--no-deps', '-T', '--user', '0', '--entrypoint', 'sh', 'backend',
      '-ec', 'tar -xf - -C "$1"; chown -R node:node "$1"', 'restore', '/data/' + area],
    { input: resolve(work, area + '.tar'), quiet: true });
  }
}

async function main() {
  if (!['backup', 'restore'].includes(operation) || !filename || !envFile
      || !validProject.test(project ?? '') || !['dev', 'prod'].includes(mode)) {
    throw new Error('Cú pháp: node setup/disaster-recovery.mjs <backup|restore> <gói.tht> <tệp.env> <dự-án-compose> [dev|prod]');
  }
  const password = process.env.HELPDESK_RECOVERY_KEY;
  if (!password || password.length < 24) throw new Error('Đặt HELPDESK_RECOVERY_KEY với ít nhất 24 ký tự.');
  const archive = resolve(filename);
  const location = relative(root, archive);
  if (!location.startsWith('..' + sep) && !/^[A-Za-z]:/.test(location)) {
    throw new Error('Chọn vị trí gói phục hồi ngoài thư mục mã nguồn.');
  }
  if (operation === 'restore') {
    const envLocation = relative(root, envFile);
    if (!envLocation.startsWith('..' + sep) && !/^[A-Za-z]:/.test(envLocation)) {
      throw new Error('Chọn vị trí tệp môi trường phục hồi ngoài thư mục mã nguồn.');
    }
  }
  const work = await mkdtemp(resolve(tmpdir(), 'tram-ho-tro-recovery-'));
  try {
    if (operation === 'backup') {
      await backup(work, archive, password);
      console.log('Đã lưu gói phục hồi hệ thống đã mã hóa.');
    } else {
      await restore(work, archive, password);
      console.log('Đã phục hồi vào dự án mới. Khởi động ứng dụng khi cấu hình đích đã sẵn sàng.');
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
