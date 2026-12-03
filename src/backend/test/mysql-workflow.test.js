import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { simpleParser } from 'mailparser';

test('MySQL enforces organization roles, sessions and ticket workflows', {
  skip: process.env.HELPDESK_TEST_MYSQL !== '1',
  timeout: 240_000,
}, async (context) => {
  const database = 'tram_meo_test_' + randomBytes(8).toString('hex');
  const uploadDir = await mkdtemp(join(tmpdir(), 'tram-meo-test-'));
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  let server;
  let pool;
  const receivedMail = [];
  const smtp = createServer(socket => {
    socket.write('220 localhost test SMTP\r\n');
    let message = null;
    createInterface({ input: socket }).on('line', line => {
      if (message && line === '.') {
        receivedMail.push(message.join('\n'));
        message = null;
        socket.write('250 stored\r\n');
      } else if (message) message.push(line);
      else if (line === 'DATA') {
        message = [];
        socket.write('354 end with a dot\r\n');
      } else if (line === 'QUIT') socket.end('221 bye\r\n');
      else socket.write('250 localhost\r\n');
    });
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp, 'listening');
  const inboundToken = randomBytes(32).toString('hex');
  try {
    await connection.query('CREATE DATABASE ' + database);
    await connection.changeUser({ database });
    const migrations = new URL('../prisma/migrations/', import.meta.url);
    for (const folder of (await readdir(migrations, { withFileTypes: true })).filter(file => file.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      await connection.query(await readFile(new URL(folder.name + '/migration.sql', migrations), 'utf8'));
    }
    await connection.query(await readFile(new URL('../sql/helpdesk-sample-data.sql', import.meta.url), 'utf8'));
    await connection.execute("UPDATE organization_members SET unit_id = NULL WHERE user_id = 1");
    const { backfillOrganizationUnits } = await import('../scripts/backfill-organization-units.js');
    await backfillOrganizationUnits(connection);
    await backfillOrganizationUnits(connection);
    const [[backfilled]] = await connection.execute('SELECT unit_id AS id FROM organization_members WHERE user_id = 1');
    assert.equal(Number(backfilled.id), 2);
    const { seedSampleFaq } = await import('../scripts/seed-faq.js');
    assert.equal(await seedSampleFaq(connection), 6);
    assert.equal(await seedSampleFaq(connection), 0);
    await connection.query('UPDATE knowledge_articles SET archived_at = UTC_TIMESTAMP(3)');
    assert.equal(await seedSampleFaq(connection), 0);
    await connection.query('UPDATE knowledge_articles SET archived_at = NULL');
    const origin = 'http://127.0.0.1:4200';
    Object.assign(process.env, {
      DATA_SOURCE: 'mysql', DB_NAME: database, UPLOAD_DIR: uploadDir, CORS_ORIGIN: origin,
      BACKUP_DIR: join(uploadDir, 'backups'), NODE_ENV: 'development', JWT_SECRET: randomBytes(32).toString('hex'),
      SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_USER: '', MAIL_FROM: 'support@example.test', MAIL_LANGUAGE: 'en',
      INBOUND_MAIL_TOKEN: inboundToken, INBOUND_MAIL_CATEGORY_ID: '3',
    });
    ({ pool } = await import('../src/database/pool.js'));
    const { app } = await import('../src/app.js');
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

    function client() {
      const cookies = new Map();
      const cookieHeader = () => [...cookies].map(([name, value]) => name + '=' + value).join('; ');
      return {
        cookieHeader,
        async request(path, method = 'GET', body, options = {}) {
          const form = body instanceof FormData;
          const response = await fetch(base + path, {
            method,
            headers: {
              Origin: origin,
              Cookie: cookieHeader(),
              ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
              ...options,
            },
            body: form || body === undefined ? body : JSON.stringify(body),
          });
          for (const header of response.headers.getSetCookie()) {
            const pair = header.split(';')[0];
            const cut = pair.indexOf('=');
            cookies.set(pair.slice(0, cut), pair.slice(cut + 1));
          }
          return response;
        },
      };
    }
    async function expectStatus(promise, status) {
      const response = await promise;
      if (response.status !== status) assert.fail('Expected ' + status + ', got ' + response.status + ': ' + await response.text());
      return response;
    }
    async function data(promise, status = 200) {
      return (await (await expectStatus(promise, status)).json()).data;
    }
    async function login(client, prefix, password = 'password') {
      const response = await expectStatus(client.request('/auth/login', 'POST', { email: prefix + '@example.test', password }), 200);
      assert.ok(response.headers.getSetCookie().every(cookie => cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict')));
      return (await response.json()).data;
    }

    const user = client();
    const tech = client();
    const admin = client();
    assert.equal(await data(user.request('/auth/mode')), 'mysql');
    const localhost = client();
    const localhostOrigin = { Origin: 'http://localhost:4200' };
    await expectStatus(localhost.request('/auth/refresh', 'POST', {}, localhostOrigin), 401);
    await expectStatus(localhost.request('/auth/refresh', 'POST', {}, { Origin: 'http://localhost:4300' }), 403);
    assert.equal((await data(localhost.request('/auth/login', 'POST', {
      email: 'user@example.test', password: 'password',
    }, localhostOrigin))).role, 'USER');
    await expectStatus(localhost.request('/auth/logout', 'POST', {}, localhostOrigin), 204);
    await expectStatus(user.request('/tickets'), 401);
    await expectStatus(user.request('/tickets/number-preview?categoryId=3'), 401);
    await expectStatus(user.request('/auth/login', 'POST', { email: 'user@example.test', password: 'wrong' }), 401);
    assert.deepEqual((await login(user, 'user')).roleCodes, ['USER']);
    const oldCookies = user.cookieHeader();
    await expectStatus(user.request('/auth/refresh', 'POST', {}), 200);
    await expectStatus(client().request('/auth/refresh', 'POST', {}, { Cookie: oldCookies }), 401);
    const technician = await login(tech, 'tech');
    assert.deepEqual(technician.roleCodes, ['TECHNICIAN', 'USER']);
    const owner = await login(admin, 'admin');
    assert.equal(owner.role, 'OWNER');
    await context.test('IT direct and department channels require authorized membership', async () => {
      const contacts = await data(tech.request('/team-chat/directory'));
      assert.ok(contacts.people.some(item => item.id === owner.id));
      await expectStatus(user.request('/team-chat/directory'), 403);
      await expectStatus(tech.request('/team-chat/direct/' + owner.id, 'POST', { body: 'Bàn giao ca trực.' }), 204);
      assert.ok((await data(admin.request('/team-chat/direct/' + technician.id))).some(item => item.body === 'Bàn giao ca trực.'));
      await expectStatus(tech.request('/team-chat/direct/' + owner.id + '0000'), 404);
      if (contacts.units.length) {
        const channel = '/team-chat/unit/' + contacts.units[0].id;
        await expectStatus(tech.request(channel, 'POST', { body: 'Ca trực đã tiếp nhận.' }), 204);
        assert.ok((await data(admin.request(channel))).some(item => item.body === 'Ca trực đã tiếp nhận.'));
        await expectStatus(user.request(channel), 403);
      }
    });
    await context.test('task details persist and private reminders are scoped to their creator', async () => {
      const reminder = {
        title: 'Nhắc việc kiểm thử', description: '', status: 'TODO', dueDate: '2026-12-02',
        assigneeId: technician.id, priority: 'HIGH', checklist: [{ title: 'Kiểm tra kết nối', done: false }],
        personal: true,
      };
      await expectStatus(admin.request('/tasks', 'POST', reminder), 403);
      const task = await data(tech.request('/tasks', 'POST', reminder), 201);
      assert.equal(task.personal, true);
      assert.ok(!(await data(admin.request('/tasks'))).tasks.some(row => row.id === task.id));
      await expectStatus(admin.request('/tasks/' + task.id, 'PATCH', { version: task.version, status: 'DONE' }), 404);
      const edited = await data(tech.request('/tasks/' + task.id, 'PATCH', {
        version: task.version, checklist: [{ title: 'Kiểm tra kết nối', done: true }],
      }));
      assert.equal(edited.priority, 'HIGH');
      assert.deepEqual(edited.checklist, [{ title: 'Kiểm tra kết nối', done: true }]);
      await expectStatus(tech.request('/tasks/' + task.id, 'DELETE', { version: task.version }), 409);
      await expectStatus(tech.request('/tasks/' + task.id, 'DELETE', { version: edited.version }), 204);
      assert.ok(!(await data(tech.request('/tasks'))).tasks.some(row => row.id === task.id));
      const [[stored]] = await connection.execute('SELECT archived_at FROM task_items WHERE id = ?', [task.id]);
      assert.ok(stored.archived_at);
    });
    await context.test('knowledge contributions stay private until reviewed', async () => {
      const guide = { title: 'QA guide lifecycle', body: 'Original validated guide', visibility: 'PUBLIC', categoryId: 3 };
      await expectStatus(tech.request('/knowledge', 'POST', {...guide, status:'PUBLISHED'}), 403);
      const {id} = await data(tech.request('/knowledge', 'POST', guide), 201);
      assert.equal((await data(tech.request('/knowledge/' + id))).status, 'DRAFT');
      await expectStatus(user.request('/knowledge/' + id + '?publicOnly=true'), 404);
      await data(tech.request('/knowledge/' + id, 'PUT', {...guide, status:'PENDING_REVIEW'}));
      await expectStatus(tech.request('/knowledge/' + id + '/review','POST',{action:'approve'}),403);
      await data(admin.request('/knowledge/' + id + '/review','POST',{action:'approve'}));
      assert.equal((await data(user.request('/knowledge/' + id))).body,guide.body);
      const revision = await data(tech.request('/knowledge/' + id,'PUT',{
        ...guide, body:'Reviewed revision', status:'PENDING_REVIEW',
      }));
      assert.notEqual(revision.id,id);
      assert.equal((await data(user.request('/knowledge/' + id))).body,guide.body);
      await data(admin.request('/knowledge/' + revision.id + '/review','POST',{action:'approve'}));
      assert.equal((await data(user.request('/knowledge/' + id))).body,'Reviewed revision');
      assert.deepEqual(await data(user.request('/knowledge/' + id + '/activity','POST',{helpful:true})),{views:1,helpfulPercent:100,helpfulCount:1,unhelpfulCount:0});
      assert.deepEqual(await data(user.request('/knowledge/' + id + '/activity','POST',{helpful:false})),{views:1,helpfulPercent:0,helpfulCount:0,unhelpfulCount:1});
      await expectStatus(admin.request('/knowledge/' + id,'DELETE'),204);
    });
    const tokenOf = invitation => new URLSearchParams(new URL(invitation.path, origin).hash.slice(1)).get('token');
    await expectStatus(user.request('/reports/tickets'), 403);
    assert.ok((await data(admin.request('/reports/tickets'))).length > 0);
    await context.test('report data and independent filter options come from MySQL', async () => {
      await expectStatus(user.request('/reports/filters'), 403);
      const filters = await data(admin.request('/reports/filters'));
      assert.ok(filters.department.some(row => row.id === 1 && row.label));
      assert.ok(filters.technician.some(row => row.id === 2 && row.label));
      const reportingDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
      const range = '/reports/summary?start=' + reportingDay.format(new Date(Date.now() - 7 * 86400000)) +
        '&end=' + reportingDay.format(new Date());
      await expectStatus(user.request(range), 403);
      const summary = await data(admin.request(range));
      assert.ok(summary.total.received > 0);
      assert.deepEqual(Object.keys(summary.groups), ['category', 'department', 'technician', 'sla']);
      assert.equal(Object.values(summary.groups.category).reduce((sum, item) => sum + item.received, 0), summary.total.received);
      const filtered = await data(admin.request(range + '&assigneeId=2&categoryId=3'));
      assert.ok(filtered.total.received > 0);
      assert.ok(filtered.rows.every(row => row.assigneeId === 2 && row.categoryId === 3));
      const noMatches = await data(admin.request(range + '&departmentId=99999'));
      assert.equal(noMatches.total.received, 0);
      const optionsStill = await data(admin.request('/reports/filters'));
      assert.deepEqual(optionsStill, filters);
    });

    await expectStatus(user.request('/categories/3/usage'), 403);
    const usage = await data(admin.request('/categories/3/usage'));
    const [[categoryCount]] = await connection.execute(
      'SELECT COUNT(*) AS total FROM tickets WHERE category_id = 3 AND archived_at IS NULL',
    );
    assert.equal(usage.tickets, Number(categoryCount.total));
    assert.ok(usage.units.every(unit => Number.isSafeInteger(unit.id) && unit.name));
    await expectStatus(admin.request('/categories/99999/usage'), 404);
    const rolePath = '/organizations/roles';
    const rulesPath = '/organizations/employee-numbering';
    const roleInput = { name: 'QA cơ cấu', baseRole: 'USER', permissions: ['department:list', 'ticket:list', 'ticket:view'] };
    await expectStatus(user.request(rolePath, 'POST', roleInput), 403);
    await expectStatus(admin.request(rolePath, 'POST', { ...roleInput, permissions: ['roles:manage'] }), 422);
    const custom = await data(admin.request(rolePath, 'POST', roleInput), 201);
    await data(admin.request(rulesPath, 'PUT', { prefix: 'QA-', prefixType: 'FIXED', digits: 5, nextNumber: 70, numberType: 'SEQUENTIAL', departmentSuffix: true }));
    const previewPath = rulesPath + '/preview';
    await expectStatus(user.request(previewPath), 403);
    const preview = await data(admin.request(previewPath + '?unitId=2'));
    const roleMember = await data(admin.request('/users', 'POST', {
      fullName: 'Thành viên kiểm thử quyền', email: 'scoped.qa@example.test', role: 'USER', accessRoleId: custom.id, unitId: 2,
    }), 201);
    assert.match(roleMember.employeeCode, /^QA-00070-[A-Z0-9_-]+$/);
    assert.equal(roleMember.employeeCode, preview.code);
    const delegated = client();
    await expectStatus(delegated.request('/auth/activate', 'POST', {
      token: tokenOf(roleMember.invitation), password: 'scoped-test-password',
    }), 204);
    const delegatedAccount = await login(delegated, 'scoped.qa', 'scoped-test-password');
    assert.deepEqual(delegatedAccount.permissions, roleInput.permissions);
    assert.equal(delegatedAccount.accessRoleName, roleInput.name);
    await expectStatus(delegated.request('/organizations/units'), 200);
    await expectStatus(delegated.request('/organizations/units', 'POST', {}), 403);
    await expectStatus(delegated.request('/tickets/1'), 404);
    await expectStatus(delegated.request('/users'), 403);
    await expectStatus(admin.request(rolePath + '/' + custom.id, 'DELETE'), 409);
    await data(admin.request(rolePath + '/' + custom.id, 'PUT', { ...roleInput, permissions: ['member:edit'] }));
    await expectStatus(delegated.request('/organizations/units'), 200);
    await expectStatus(delegated.request('/tickets'), 403);
    await expectStatus(delegated.request('/users/3', 'PATCH', { isActive: false }), 403);
    await expectStatus(delegated.request('/users/1', 'PATCH', { role: 'DISPATCHER' }), 403);
    await expectStatus(delegated.request('/users/1', 'PATCH', { email: 'cannot-change@example.test' }), 403);
    await data(admin.request('/users/' + roleMember.id, 'PATCH', { role: 'USER', accessRoleId: null, employeeCode: 'MANUAL' }));
    assert.equal((await data(admin.request('/users/' + roleMember.id))).employeeCode, roleMember.employeeCode);
    await expectStatus(admin.request(rolePath + '/' + custom.id, 'DELETE'), 204);
    const newMembers = await Promise.all(['number-alpha', 'number-beta'].map(name => data(admin.request('/users', 'POST', {
      fullName: name, email: name + '@example.test', role: 'USER',
    }), 201)));
    assert.deepEqual(newMembers.map(member => member.employeeCode).sort(), ['QA-00071', 'QA-00072']);
    const initialsRule = { prefix: 'QA-', prefixType: 'INITIALS', digits: 4, nextNumber: 5, numberType: 'SEQUENTIAL', departmentSuffix: true };
    await data(admin.request(rulesPath, 'PUT', initialsRule));
    const byName = previewPath + '?fullName=' + encodeURIComponent('Nguyễn Văn Á') + '&unitId=2';
    assert.match((await data(admin.request(byName))).code, /^NVA-0005-[A-Z0-9_-]+$/);
    await data(admin.request(rulesPath, 'PUT', { ...initialsRule, numberType: 'RANDOM' }));
    const randomPreview = (await data(admin.request(byName))).code;
    assert.match(randomPreview, /^NVA-\d{4}-[A-Z0-9_-]+$/);
    const randomMember = await data(admin.request('/users', 'POST', {
      fullName: 'Nguyễn Văn Á', email: 'random-number@example.test', role: 'USER', unitId: 2,
    }), 201);
    assert.equal(randomMember.employeeCode, randomPreview);
    assert.notEqual((await data(admin.request(byName))).code, randomPreview);
    assert.equal((await data(admin.request(rulesPath))).nextNumber, 5);


    const dispatcher = client();
    const agentInvitation = await data(admin.request('/users', 'POST', {
      fullName: 'Điều phối viên kiểm thử', email: 'dispatch.qa@example.test', role: 'DISPATCHER',
    }), 201);
    const agentToken = tokenOf(agentInvitation.invitation);
    await expectStatus(dispatcher.request('/auth/activate', 'POST', { token: agentToken, password: 'dispatch-test-password' }), 204);
    assert.equal((await login(dispatcher, 'dispatch.qa', 'dispatch-test-password')).role, 'DISPATCHER');
    const byUsername = client();
    assert.equal((await data(byUsername.request('/auth/login', 'POST', {
      identifier: 'TECHNICAL', password: 'password',
    }))).role, 'TECHNICIAN');
    const knowledgeInput = { title: 'Hướng dẫn Wi-Fi', body: 'Kiểm tra bộ phát tại phòng họp.', categoryId: 3, visibility: 'PUBLIC' };
    const guide = await data(admin.request('/knowledge', 'POST', knowledgeInput), 201);
    const internalGuide = await data(admin.request('/knowledge', 'POST', {
      ...knowledgeInput, title: 'Quy trình liên bộ', body: 'Kiểm tra nhật ký điều phối.', visibility: 'INTERNAL',
    }), 201);
    const guest = client();
    for (const path of ['/knowledge', '/knowledge?publicOnly=true', '/knowledge/categories', '/knowledge/public-topics', '/knowledge/' + guide.id, '/knowledge/' + internalGuide.id]) {
      await expectStatus(guest.request(path), 401);
    }
    assert.equal((await data(user.request('/knowledge/' + guide.id))).body, knowledgeInput.body);
    assert.ok((await data(user.request('/knowledge/categories'))).some(category => category.id === 3));
    const topics = await data(user.request('/knowledge/public-topics'));
    assert.ok(topics.some(topic => topic.code === 'NETWORK' && topic.count > 0));
    const articleImageId = randomUUID();
    const image = {
      id: articleImageId,
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jx1sAAAAASUVORK5CYII=',
    };
    const formattedBody = '## Kiểm tra\n**Wi-Fi**\n![Minh họa](image:' + image.id + ')';
    await data(admin.request('/knowledge/' + guide.id, 'PUT', { ...knowledgeInput, body: formattedBody + '\n' + knowledgeInput.body, images: [image] }));
    assert.deepEqual((await data(user.request('/knowledge/' + guide.id))).images, [image]);
    assert.ok(!(await data(user.request('/knowledge'))).find(row => row.id === guide.id).images);
    assert.ok((await data(user.request('/knowledge?q=bo%20phat&categoryId=3'))).some(row => row.id === guide.id));
    const filteredGuides = await (await expectStatus(user.request(
      '/knowledge?search=bo%20phat&category_id=3&visibility=PUBLIC&sort_by=most_helpful&type=GUIDE&page=1&limit=1'
    ), 200)).json();
    assert.equal(filteredGuides.data[0].id, guide.id);
    assert.equal(filteredGuides.meta.totalItems, 1);
    assert.deepEqual(await data(user.request('/knowledge?visibility=INTERNAL&sort_by=most_viewed')), []);

    assert.ok(!(await data(user.request('/knowledge'))).some(row => row.id === internalGuide.id));
    assert.equal((await data(tech.request('/knowledge/' + internalGuide.id))).visibility, 'INTERNAL');
    assert.ok(!(await data(tech.request('/knowledge?publicOnly=true'))).some(row => row.id === internalGuide.id));
    await expectStatus(user.request('/knowledge/' + internalGuide.id), 404);
    await expectStatus(tech.request('/knowledge', 'POST', { ...knowledgeInput, status: 'PUBLISHED' }), 403);
    const faqs = await data(user.request('/knowledge?publicOnly=true&type=FAQ&suggestion=true&q=wifi&limit=4'));
    assert.ok(faqs.length > 0 && faqs.every(item => item.contentType === 'FAQ'));
    assert.ok((await data(user.request('/knowledge?publicOnly=true&type=BLOG'))).every(item => item.contentType !== 'FAQ'));
    await expectStatus(user.request('/knowledge/' + guide.id + '/feedback', 'POST', { reason: 'UNCLEAR', body: 'Cần ảnh minh họa.' }), 204);
    await expectStatus(user.request('/knowledge/' + guide.id + '/feedback'), 403);
    assert.equal((await data(admin.request('/knowledge/' + guide.id + '/feedback')))[0].reason, 'UNCLEAR');
    const archivedGuide = await data(admin.request('/knowledge', 'POST', { ...knowledgeInput, title: 'Bài viết sẽ lưu trữ' }), 201);
    await expectStatus(admin.request('/knowledge/' + archivedGuide.id, 'DELETE'), 204);
    await expectStatus(admin.request('/knowledge/' + archivedGuide.id), 404);
    await expectStatus(client().request('/notifications/stream'), 401);
    const organization = await data(admin.request('/organizations'));
    assert.equal(organization.ownerName, 'Quản trị mẫu');
    await data(admin.request('/organizations', 'PUT', { name: 'Tổ chức kiểm thử', code: organization.code, description: 'IAM' }));
    assert.equal((await data(admin.request('/users/2'))).role, 'TECHNICIAN');
    await expectStatus(user.request('/users'), 403);
    await expectStatus(user.request('/backups/snapshot'), 403);
    await expectStatus(user.request('/settings/ticket-number-rules'), 403);
    await expectStatus(tech.request('/settings/ticket-number-rules/3', 'PUT', {}), 403);
    assert.equal((await data(admin.request('/tickets/3'))).code, 'HD-003');
    await expectStatus(user.request('/tickets/folders'), 403);
    await expectStatus(user.request('/tickets?unitId=0'), 403);
    const folders = await data(admin.request('/tickets/folders'));
    const datedFolder = folders.find(folder => folder.categoryId === 3);
    assert.match(datedFolder.period, /^\d{4}-(0[1-9]|1[0-2])$/);
    const folderList = await data(admin.request('/tickets?catalogCategoryId=3&createdMonth=' + datedFolder.period));
    assert.equal(folderList.length, folders.filter(row => row.categoryId === 3 && row.period === datedFolder.period).reduce((total, row) => total + row.total, 0));
    const folderQuery = 'filter=CLOSED&priority=MEDIUM';
    const filteredFolders = await data(admin.request('/tickets/folders?' + folderQuery));
    const filteredTickets = await data(admin.request('/tickets?' + folderQuery));
    assert.equal(filteredFolders.reduce((total, row) => total + row.total, 0), filteredTickets.length);
    assert.ok(filteredFolders.every(row => row.processing === 0));
    await expectStatus(admin.request('/tickets/folders?filter=INVALID'), 422);
    const workload = await data(admin.request('/tickets/overview-workload'));
    assert.ok(workload.some(person => person.id === 2));
    assert.ok(workload.every(person => Number.isInteger(person.count)));
    await expectStatus(tech.request('/tickets/overview-workload'), 403);
    const techFolders = await data(tech.request('/tickets/folders'));
    assert.equal(techFolders.reduce((total, row) => total + row.total, 0), (await data(tech.request('/tickets'))).length);
    const specialties = await data(admin.request('/users/2/categories'));
    assert.ok(specialties.includes(2));
    await expectStatus(user.request('/users/2/categories'), 403);
    assert.deepEqual(await data(admin.request('/users/2/categories', 'PUT', { categoryIds: specialties })), specialties);
    await expectStatus(user.request('/tickets/2'), 404);
    await expectStatus(user.request('/tickets/2/comments'), 404);
    await expectStatus(user.request('/tickets?requesterId=4'), 200);
    assert.deepEqual(await data(user.request('/tickets?requesterId=4')), []);
    await expectStatus(user.request('/tickets', 'POST', {}, { Origin: 'http://127.0.0.1:4300' }), 403);

    const pdf = Buffer.from('%PDF-1.7\nTram Meo upload test');
    const form = new FormData();
    form.append('ticket', JSON.stringify({ title: 'Lỗi in', description: 'Máy chủ sập toàn hệ thống', categoryId: 2, requesterId: 4, priority: 'LOW' }));
    form.append('attachments', new Blob([pdf], { type: 'application/pdf' }), 'minh-chung.pdf');
    const creationStream = await expectStatus(admin.request('/notifications/stream'), 200);
    const creationFrames = creationStream.body.getReader();
    await creationFrames.read();
    const created = await data(user.request('/tickets', 'POST', form), 201);
    try {
      const abort = AbortSignal.timeout(3500);
      const frame = await Promise.race([
        creationFrames.read(),
        once(abort, 'abort').then(() => { throw new Error('Missing ticket invalidation after creation'); }),
      ]);
      assert.match(Buffer.from(frame.value).toString(), /event: tickets/);
    } finally {
      await creationFrames.cancel();
    }
    assert.equal(created.code, '0001');
    assert.equal(created.requesterId, 1);
    assert.equal(created.priority, 'URGENT');
    const urgentTickets = await data(admin.request('/tickets?critical=1'));
    assert.ok(urgentTickets.some(ticket => ticket.id === created.id));
    const attachment = created.attachments[0];
    assert.equal(attachment.name, 'minh-chung.pdf');
    assert.deepEqual(await readFile(join(uploadDir, attachment.id)), pdf);
    const path = '/tickets/' + created.id;
    assert.ok((await data(admin.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'TICKET_CREATED'));
    assert.ok((await data(dispatcher.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'TICKET_CREATED'));
    assert.equal((await data(dispatcher.request(path))).id, created.id);
    await expectStatus(tech.request(path), 404);
    await expectStatus(tech.request(path + '/comments', 'POST', { body: 'Chưa được giao.' }), 404);
    await expectStatus(user.request(path, 'PATCH', { version: created.version, assigneeId: 2 }), 403);
    await expectStatus(user.request(path + '/assignee', 'PUT', { version: created.version, assigneeId: 2 }), 403);
    const candidates = await data(admin.request(path + '/assignee'));
    assert.ok(candidates.some(person => person.id === 2));
    await expectStatus(admin.request(path + '/assignee', 'PUT', { version: created.version, assigneeId: 5 }), 422);
    await expectStatus(dispatcher.request(path + '/assignee', 'PUT', { version: created.version, assigneeId: 5 }), 422);
    const blockedEdit = await expectStatus(user.request(path, 'PATCH', { title: 'Máy in báo lỗi', version: created.version }), 403);
    assert.equal((await blockedEdit.json()).error.code, 'TICKET_IMMUTABLE');
    await expectStatus(admin.request(path, 'PATCH', { title: 'Không đổi hộ', version: created.version }), 403);
    await expectStatus(dispatcher.request(path, 'PATCH', { title: 'Không đổi hộ', version: created.version }), 403);
    await expectStatus(dispatcher.request(path + '/classification', 'PUT', { version: created.version, categoryId: 3 }), 403);
    assert.equal((await data(user.request(path))).title, created.title);
    const initialOverview = await data(dispatcher.request('/tickets/dispatch-overview'));
    assert.ok(initialOverview.unassigned > 0);
    assert.ok(initialOverview.tickets.some(ticket => ticket.id === created.id));
    await expectStatus(user.request('/tickets/dispatch-overview'), 403);
    const stream = await expectStatus(tech.request('/notifications/stream', 'GET', undefined, { Accept: 'text/event-stream' }), 200);
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const frames = stream.body.getReader();
    assert.match(Buffer.from((await frames.read()).value).toString(), /event: inbox/);
    const assigned = await data(dispatcher.request(path + '/triage', 'PUT', { version: created.version, assigneeId: 2, priority: 'HIGH' }));
    try {
      const deadline = AbortSignal.timeout(3500);
      const change = await Promise.race([
        frames.read(),
        once(deadline, 'abort').then(() => { throw new Error('Missing notification after assignment'); }),
      ]);
      assert.match(Buffer.from(change.value).toString(), /event: (inbox|tickets)/);
      assert.ok((await data(tech.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'ASSIGNEE_CHANGED'));
    } finally {
      await frames.cancel();
    }
    assert.equal(assigned.assignments.at(-1).to.id, 2);
    assert.equal(assigned.assignments.at(-1).to.name, 'Kỹ thuật viên mẫu');
    await expectStatus(tech.request(path, 'PATCH', { title: 'Không đổi hộ', version: assigned.version }), 403);
    const attachmentResponse = await expectStatus(tech.request(path + '/attachments/' + attachment.id), 200);
    assert.deepEqual(Buffer.from(await attachmentResponse.arrayBuffer()), pdf);
    await expectStatus(user.request(path, 'PATCH', { version: assigned.version, priority: 'LOW' }), 403);
    await expectStatus(tech.request(path + '/priority', 'PUT', { version: assigned.version, priority: 'HIGH' }), 403);
    const priorityEdit = await data(dispatcher.request(path + '/priority', 'PUT', { version: assigned.version, priority: 'HIGH' }));
    assert.equal(priorityEdit.priority, 'HIGH');
    const progress = await data(tech.request(path + '/transitions', 'POST', { version: priorityEdit.version, toStatus: 'IN_PROGRESS' }));
    const { deliverStatusMail } = await import('../src/modules/notifications/outgoing-mail.js');
    await deliverStatusMail();
    assert.equal(receivedMail.length, 1);
    assert.match(receivedMail[0], /To: user@example\.test/);
    assert.match(receivedMail[0], /In progress/);
    assert.match(receivedMail[0], /\/tickets\/\d+\/view/);
    await expectStatus(tech.request(path, 'PATCH', { version: progress.version, status: 'RESOLVED' }), 403);
    await expectStatus(tech.request(path + '/transitions', 'POST', { version: progress.version, toStatus: 'PENDING_CUSTOMER' }), 422);
    const comment = await data(tech.request(path + '/comments', 'POST', { body: 'Đã thử in lại.\nHướng dẫn /knowledge/' + guide.id }), 201);
    assert.equal((await data(user.request(path + '/comments')))[0].id, comment.id);
    await expectStatus(tech.request(path + '/comments', 'POST', { body: 'Nội bộ /knowledge/' + internalGuide.id }), 422);
    const work = new FormData();
    work.append('ticket', JSON.stringify({ kind: 'WORKLOG', body: 'Đã kiểm tra và lưu kết quả máy in.' }));
    work.append('attachments', new Blob(['Printer diagnostic passed'], { type: 'text/plain' }), 'printer.log');
    const worklog = await data(tech.request(path + '/comments', 'POST', work), 201);
    assert.equal(worklog.kind, 'WORKLOG');
    assert.ok((await data(user.request(path + '/comments'))).some(item => item.id === worklog.id && item.attachments[0]?.name === 'printer.log'));
    await expectStatus(user.request(path + '/comments', 'POST', { kind: 'WORKLOG', body: 'Ghi nhật ký' }), 403);
    const pending = await data(tech.request(path + '/transitions', 'POST', {
      version: progress.version, toStatus: 'PENDING_CUSTOMER', note: 'Cho mình xin mã lỗi.',
    }));
    const privateComment = await data(tech.request(path + '/comments', 'POST', { body: '@Quản trị mẫu cần kiểm tra', internal: true, mentions: [owner.id] }), 201);
    assert.ok((await data(admin.request(path + '/comments'))).some(item => item.id === privateComment.id && item.internal));
    assert.ok(!(await data(user.request(path + '/comments'))).some(item => item.id === privateComment.id));
    assert.ok((await data(tech.request(path + '/mentions'))).some(item => item.id === owner.id));
    await expectStatus(user.request(path + '/mentions'), 403);
    assert.ok((await data(admin.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'IT_MENTION'));
    await expectStatus(user.request(path + '/comments', 'POST', { body: 'Ghi chú không được phép', internal: true }), 403);
    assert.equal((await data(user.request(path))).status, 'PENDING_CUSTOMER');
    await expectStatus(user.request(path + '/comments', 'POST', { body: 'Mã lỗi là 102.' }), 409);
    assert.ok((await data(user.request(path + '/comments'))).some(item => item.system && item.body === 'Cho mình xin mã lỗi.'));
    assert.ok((await data(user.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'INFO_REQUESTED'));
    const supplemental = new FormData();
    supplemental.append('ticket', JSON.stringify({ body: 'Mã lỗi là 102.', version: pending.version }));
    supplemental.append('attachments', new Blob([pdf], { type: 'application/pdf' }), 'bo-sung.pdf');
    const response = await data(user.request(path + '/supplement', 'POST', supplemental), 201);
    assert.equal(response.attachments[0].name, 'bo-sung.pdf');
    assert.ok((await data(tech.request(path + '/comments'))).some(item => item.id === response.id && item.attachments.length === 1));
    assert.ok((await data(tech.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'INFO_RECEIVED'));
    assert.equal(response.ticketUpdate.status, 'IN_PROGRESS');
    const resumed = await data(tech.request(path));
    assert.equal(resumed.version, pending.version + 1);
    await expectStatus(tech.request(path + '/transitions', 'POST', { version: pending.version, toStatus: 'RESOLVED', cause: 'Lỗi in', note: 'Cũ' }), 409);
    await expectStatus(tech.request(path + '/transitions', 'POST', { version: resumed.version, toStatus: 'RESOLVED', note: 'Thiếu nguyên nhân' }), 422);
    const resolution = { version: resumed.version, toStatus: 'RESOLVED', causeCode: 'HARDWARE', resolutionCode: 'REPLACED', firstContact: true, cause: 'Lỗi in', note: 'Đã thay linh kiện và kiểm tra kết quả in.' };
    await data(admin.request('/categories/' + created.categoryId, 'PATCH', { requireResolutionImage: true }));
    await expectStatus(tech.request(path + '/transitions', 'POST', resolution), 422);
    const proof = new FormData();
    proof.append('ticket', JSON.stringify(resolution));
    proof.append('attachments', new Blob([Buffer.from(image.src.split(',')[1], 'base64')], { type: 'image/png' }), 'ket-qua.png');
    const firstResolution = await data(tech.request(path + '/transitions', 'POST', proof));
    await data(admin.request('/categories/' + created.categoryId, 'PATCH', { requireResolutionImage: false }));
    const report = (await data(user.request(path + '/comments'))).find(item => item.kind === 'RESOLUTION');
    assert.equal(report.attachments[0].name, 'ket-qua.png');
    assert.equal((await expectStatus(user.request(path + '/attachments/' + report.attachments[0].id + '?preview=1'), 200)).headers.get('content-type'), 'image/png');
    assert.equal(firstResolution.firstContactResolved, true);
    assert.ok(Date.parse(firstResolution.chatExpiresAt) > Date.now());
    await expectStatus(user.request(path + '/transitions', 'POST', { version: firstResolution.version, toStatus: 'IN_PROGRESS' }), 422);
    const reopened = await data(user.request(path + '/transitions', 'POST', { version: firstResolution.version, toStatus: 'IN_PROGRESS', note: 'Máy vẫn báo lỗi.' }));
    assert.equal(reopened.chatExpiresAt, null);
    assert.ok((await data(admin.request('/notifications'))).some(item => item.ticketId === created.id && item.type === 'TICKET_REOPENED'));
    const [[timestamps]] = await connection.execute('SELECT resolved_at FROM tickets WHERE id = ?', [created.id]);
    assert.equal(timestamps.resolved_at, null);
    const resolved = await data(tech.request(path + '/transitions', 'POST', { version: reopened.version, toStatus: 'RESOLVED', causeCode: 'HARDWARE', resolutionCode: 'GUIDED', cause: 'Kẹt giấy', note: 'Đã gỡ giấy kẹt và kiểm tra in thử thành công.' }));
    assert.equal(resolved.firstContactResolved, false);
    assert.equal(resolved.history.at(-1).note, 'Đã gỡ giấy kẹt và kiểm tra in thử thành công.');
    assert.equal(resolved.history.at(-1).cause, 'Kẹt giấy');
    assert.equal(resolved.history.at(-1).resolutionCode, 'GUIDED');
    assert.equal((await data(user.request(path + '/history'))).at(-1).actorName, 'Kỹ thuật viên mẫu');
    const close = { version: resolved.version, toStatus: 'CLOSED', note: 'Vấn đề đã được giải quyết.' };
    await expectStatus(admin.request(path + '/transitions', 'POST', close), 403);
    await expectStatus(user.request(path + '/transitions', 'POST', { ...close, rating: 6 }), 422);
    const closed = await data(user.request(path + '/transitions', 'POST', close));
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.feedbackSubmitted, false);
    await expectStatus(tech.request(path + '/feedback', 'POST', { helpful: true }), 403);
    await expectStatus(user.request(path + '/feedback', 'POST', { helpful: true, rating: 6 }), 422);
    await data(user.request(path + '/feedback', 'POST', { helpful: true, rating: 5 }));
    assert.equal((await data(user.request(path + '/history'))).at(-1).newValue.rating, 5);
    await expectStatus(user.request(path + '/feedback', 'POST', { helpful: false }), 409);
    assert.equal((await data(user.request(path))).feedbackSubmitted, true);
    assert.equal(closed.history.at(-1).note, close.note);
    await expectStatus(user.request(path + '/transitions', 'POST', close), 409);
    await data(user.request(path + '/comments', 'POST', { body: 'Xác nhận thêm sau khi đóng.' }), 201);
    await connection.execute('UPDATE tickets SET closed_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 25 HOUR) WHERE id = ?', [created.id]);
    const locked = await expectStatus(user.request(path + '/comments', 'POST', { body: 'Quá hạn.' }), 409);
    assert.equal((await locked.json()).error.code, 'CHAT_EXPIRED');
    assert.ok((await data(user.request(path + '/comments'))).some(item => item.id === comment.id));
    assert.ok((await data(tech.request('/tickets'))).some(ticket => ticket.id === created.id));
    const updates = await data(user.request('/notifications'));
    const notification = updates.find(item => item.ticketId === created.id && item.type === 'COMMENT_ADDED');
    assert.ok(notification);
    await expectStatus(tech.request('/notifications/read', 'PATCH', { ids: [notification.id] }), 204);
    assert.equal((await data(user.request('/notifications'))).find(item => item.id === notification.id).readAt, null);
    await expectStatus(user.request('/notifications/read', 'PATCH', { ids: [notification.id] }), 204);
    assert.ok((await data(user.request('/notifications'))).find(item => item.id === notification.id).readAt);
    await expectStatus(user.request('/tickets/archive', 'POST', { ids: [created.id] }), 403);
    assert.equal((await data(admin.request('/tickets/archive', 'POST', { ids: [created.id] }))).count, 1);
    await expectStatus(tech.request(path), 404);

    const networkRulePath = '/settings/ticket-number-rules/3';
    const networkRule = { prefix: 'pycm', nextNumber: 1, digits: 5, suffix: '' };
    await expectStatus(admin.request(networkRulePath, 'PUT', { ...networkRule, digits: 0 }), 422);
    await expectStatus(admin.request(networkRulePath, 'PUT', networkRule), 204);
    assert.equal((await data(user.request('/tickets/number-preview?categoryId=3'))).code, 'PYCM00001');
    assert.equal((await data(user.request('/tickets/number-preview?categoryId=2'))).code, '0002');
    const createNetworkTicket = () => data(user.request('/tickets', 'POST', {
      title: 'Yêu cầu mạng', description: 'Thử đánh số tự động', categoryId: 3,
    }), 201);
    const numbered = await Promise.all([createNetworkTicket(), createNetworkTicket()]);
    assert.deepEqual(numbered.map(item => item.code).sort(), ['PYCM00001', 'PYCM00002']);
    const found = await data(user.request('/tickets?search=' + encodeURIComponent('#' + numbered[0].code)));
    assert.deepEqual(found.map(item => item.id), [numbered[0].id]);
    await expectStatus(admin.request('/tickets/archive', 'POST', { ids: [numbered[0].id] }), 200);
    await expectStatus(admin.request(networkRulePath, 'PUT', networkRule), 204);
    assert.equal((await data(user.request('/tickets/number-preview?categoryId=3'))).code, 'PYCM00003');
    assert.equal((await createNetworkTicket()).code, 'PYCM00003');

    const avatar = new FormData();
    const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPfcAAAAASUVORK5CYII=', 'base64');
    avatar.append('avatar', new Blob([photo], { type: 'image/png' }), 'sample.png');
    await expectStatus(user.request('/profile/avatar', 'POST', avatar), 204);
    const downloadPhoto = await expectStatus(user.request('/profile/avatar?download=1'), 200);
    assert.deepEqual(Buffer.from(await downloadPhoto.arrayBuffer()), photo);
    assert.match(downloadPhoto.headers.get('content-disposition'), /avatar\.png/);
    const profileInput = { fullName: 'Người gửi mẫu', phone: '0900000000', department: 'Hỗ trợ', jobTitle: 'Thực tập sinh', location: 'Văn phòng', birthDate: '2000-01-01', bio: 'Ghi chú ban đầu' };
    const currentProfile = await data(user.request('/profile', 'PATCH', profileInput));
    assert.equal(currentProfile.details.department, undefined);
    assert.deepEqual(currentProfile.work, { department: 'Văn phòng', jobTitle: 'Nhân viên', location: '' });
    await expectStatus(user.request('/auth/me', 'PATCH', { fullName: 'Người gửi mẫu', email: 'not-allowed@example.test' }), 403);
    await expectStatus(admin.request('/users/3', 'PATCH', {
      fullName: 'Quản trị mẫu', email: 'admin-new@example.test', isActive: true, role: 'ADMIN',
    }), 403);
    await expectStatus(admin.request('/users/1', 'PATCH', {
      fullName: 'Người gửi mẫu', email: 'user-changed@example.test', isActive: true, role: 'USER',
    }), 200);
    await expectStatus(user.request('/profile'), 401);
    await login(user, 'user-changed');
    assert.equal((await data(user.request('/profile'))).email, 'user-changed@example.test');

    await expectStatus(user.request('/tasks'), 403);
    const task = await data(tech.request('/tasks', 'POST', {
      title: 'Kiểm tra thiết bị', description: 'Hạn kiểm tra trước tuần sau', status: 'TODO', assigneeId: 2, dueDate: '2026-11-28', ticketIds: [2, 3],
    }), 201);
    assert.equal(task.dueDate, '2026-11-28');
    assert.deepEqual(task.tickets.map(ticket => ticket.id), [2, 3]);
    await expectStatus(tech.request('/tasks/' + task.id, 'PATCH', { version: task.version, ticketIds: [1] }), 422);
    assert.deepEqual((await data(tech.request('/tasks'))).tasks.find(item => item.id === task.id).tickets.map(ticket => ticket.id), [2, 3]);
    assert.deepEqual((await data(tech.request('/tasks/tickets?q=HD-003'))).map(ticket => ticket.id), [3]);
    assert.ok((await data(admin.request('/tasks'))).tasks.some(item => item.id === task.id));
    const dispatchTasks = await data(dispatcher.request('/tasks'));
    assert.deepEqual(dispatchTasks.tasks, []);
    assert.ok(dispatchTasks.members.some(member => member.id === 2 && member.role === 'TECHNICIAN'));
    await expectStatus(dispatcher.request('/tasks/' + task.id, 'PATCH', { version: task.version, status: 'DONE' }), 403);
    const delegatedTask = {
      title: 'Kiểm tra thiết bị', description: '', status: 'TODO', assigneeId: 5,
      dueDate: null, ticketIds: [],
    };
    await expectStatus(dispatcher.request('/tasks', 'POST', delegatedTask), 403);
    await expectStatus(tech.request('/tasks', 'POST', delegatedTask), 403);
    await expectStatus(tech.request('/tasks/' + task.id, 'PATCH', { version: task.version, assigneeId: 5 }), 403);
    await data(admin.request('/tasks', 'POST', delegatedTask), 201);

    const slaPath = '/settings/sla';
    const policy = await data(admin.request(slaPath));
    policy.enabled = true;
    policy.rules.PRIORITY = structuredClone(policy.rules.STANDARD);
    for (const rule of Object.values(policy.rules.PRIORITY)) {
      rule.response = 15;
      rule.resolution = 60;
      rule.calendar = 'BUSINESS';
    }
    await expectStatus(user.request(slaPath), 403);
    await expectStatus(tech.request(slaPath, 'PUT', policy), 403);
    await data(admin.request(slaPath, 'PUT', policy));
    await data(admin.request('/users/1', 'PATCH', { customerTier: 'PRIORITY' }));
    const childCategory = await data(admin.request('/categories', 'POST', {
      code: 'NET_LOGIN', name: 'Không vào được VPN', parentId: 3,
    }), 201);
    await expectStatus(admin.request('/categories/3', 'PATCH', { parentId: childCategory.id }), 422);
    await expectStatus(admin.request('/categories/3', 'PATCH', { isActive: false }), 409);
    const withDeadline = await data(user.request('/tickets', 'POST', {
      title: 'Thử VPN', description: 'Kiểm tra phiếu SLA', categoryId: childCategory.id,
    }), 201);
    const servicePath = '/tickets/' + withDeadline.id;
    const { businessDeadline } = await import('../src/modules/sla/policy.js');
    const serviceStart = new Date(withDeadline.createdAt);
    assert.equal(withDeadline.priority, 'HIGH');
    assert.equal(withDeadline.responseDueAt, businessDeadline(serviceStart, 15, policy.week, policy.holidays).toISOString());
    assert.equal(withDeadline.resolutionDueAt, businessDeadline(serviceStart, 60, policy.week, policy.holidays).toISOString());
    assert.ok((await data(user.request('/tickets?categoryId=3'))).some(item => item.id === withDeadline.id));
    assert.ok((await data(user.request('/tickets?search=NETWORK'))).some(item => item.id === withDeadline.id));
    const { ticketsMysql } = await import('../src/modules/tickets/mysql.repository.js');
    const { warnUpcomingAssignment } = await import('../src/modules/notifications/sla-warnings.js');
    await connection.execute("UPDATE tickets SET priority = 'MEDIUM', created_at = UTC_TIMESTAMP(3) - INTERVAL 8 MINUTE WHERE id = ?", [withDeadline.id]);
    await warnUpcomingAssignment();
    await warnUpcomingAssignment();
    const assignmentWarned = notices => notices.filter(item => item.ticketId === withDeadline.id && item.type === 'ASSIGNMENT_DUE');
    assert.equal(assignmentWarned(await data(dispatcher.request('/notifications'))).length, 1);
    assert.equal(assignmentWarned(await data(tech.request('/notifications'))).length, 0);
    assert.equal(assignmentWarned(await data(user.request('/notifications'))).length, 0);
    const dueOverview = await data(dispatcher.request('/tickets/dispatch-overview'));
    assert.ok(dueOverview.dueSoon > 0);
    await connection.execute('UPDATE tickets SET created_at = ?, priority = ? WHERE id = ?', [serviceStart, withDeadline.priority, withDeadline.id]);
    const readyStream = (await expectStatus(tech.request('/notifications/stream'), 200)).body.getReader();
    try {
      await readyStream.read();
      assert.equal(await ticketsMysql.assignAutomatically(withDeadline.id), false);
      const due = async () => (await ticketsMysql.overdueAssignments(withDeadline.id - 1, 30)).some(row => Number(row.id) === withDeadline.id);
      await connection.execute("UPDATE tickets SET priority = 'HIGH', created_at = UTC_TIMESTAMP(3) - INTERVAL 4 MINUTE WHERE id = ?", [withDeadline.id]);
      assert.equal(await due(), false);
      await connection.execute('UPDATE tickets SET created_at = UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE WHERE id = ?', [withDeadline.id]);
      assert.equal(await due(), true);
      await connection.execute("UPDATE tickets SET priority = 'URGENT', created_at = UTC_TIMESTAMP(3) WHERE id = ?", [withDeadline.id]);
      assert.equal(await due(), true);
      await connection.execute('UPDATE tickets SET priority = ?, created_at = UTC_TIMESTAMP(3) - INTERVAL 11 MINUTE WHERE id = ?', [withDeadline.priority, withDeadline.id]);
      assert.equal(await ticketsMysql.assignAutomatically(withDeadline.id), false, 'Unmapped categories wait for dispatch');
      const [[{ unit }]] = await connection.execute('SELECT unit_id AS unit FROM organization_members WHERE user_id = 2');
      await connection.execute('UPDATE organization_units SET scope_categories = JSON_ARRAY(?) WHERE id = ?', [childCategory.id, unit]);
      const routed = await Promise.all(Array.from({ length: 2 }, () => ticketsMysql.assignAutomatically(withDeadline.id)));
      assert.deepEqual(routed.sort(), [false, true]);
    } finally {
      await readyStream.cancel();
    }
    const autoRouted = await data(user.request(servicePath));
    assert.equal(autoRouted.assigneeId, 2);
    assert.equal(autoRouted.assignments.at(-1).automatic, true);
    assert.equal((await data(user.request(servicePath + '/history'))).at(-1).actorName, null);
    await connection.execute("UPDATE tickets SET priority = 'URGENT', response_risk_at = UTC_TIMESTAMP(3), response_due_at = UTC_TIMESTAMP(3) + INTERVAL 10 MINUTE WHERE id = ?", [withDeadline.id]);
    const { warnUpcomingSla } = await import('../src/modules/notifications/sla-warnings.js');
    await warnUpcomingSla();
    await warnUpcomingSla();
    const upcoming = (await data(admin.request('/notifications'))).filter(item => item.ticketId === withDeadline.id && item.type === 'SLA_RESPONSE_DUE');
    assert.equal(upcoming.length, 1);
    assert.equal((await data(tech.request('/notifications'))).filter(item => item.ticketId === withDeadline.id && item.type === 'SLA_RESPONSE_DUE').length, 1);
    await connection.execute('UPDATE tickets SET response_due_at = UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE WHERE id = ?', [withDeadline.id]);
    await warnUpcomingSla();
    await warnUpcomingSla();
    const breached = notices => notices.filter(item => item.ticketId === withDeadline.id && item.type === 'SLA_RESPONSE_BREACHED');
    assert.equal(breached(await data(admin.request('/notifications'))).length, 1);
    assert.equal(breached(await data(tech.request('/notifications'))).length, 1);
    assert.equal(breached(await data(user.request('/notifications'))).length, 0);
    await data(tech.request(servicePath + '/comments', 'POST', { body: 'Nội bộ', internal: true }), 201);
    assert.equal((await data(user.request(servicePath))).firstResponseAt, null);
    const reply = await data(tech.request(servicePath + '/comments', 'POST', { body: 'Đã nhận yêu cầu.' }), 201);
    assert.equal((await data(user.request(servicePath))).firstResponseAt, reply.createdAt);
    const previous = await data(tech.request(servicePath));
    const technicians = await data(dispatcher.request(servicePath + '/assignee'));
    assert.ok(technicians.some(item => item.id === 5));
    await expectStatus(user.request(servicePath + '/assignee', 'PUT', { version: previous.version, assigneeId: 5 }), 403);
    await expectStatus(tech.request(servicePath + '/assignee', 'PUT', { version: previous.version, assigneeId: 5 }), 403);
    const transferred = await data(dispatcher.request(servicePath + '/assignee', 'PUT', { version: previous.version, assigneeId: 5 }));
    assert.equal(transferred.assignments.at(-1).from.id, 2);
    assert.equal(transferred.assigneeId, 5);
    await expectStatus(tech.request(servicePath), 404);
    const returned = await data(dispatcher.request(servicePath + '/assignee', 'PUT', { version: transferred.version, assigneeId: 2 }));
    const working = await data(tech.request(servicePath + '/transitions', 'POST', { version: returned.version, toStatus: 'IN_PROGRESS' }));
    const holdInput = { version: working.version, reason: 'MAINTENANCE', note: 'Lịch bảo trì đã báo cho người gửi.' };
    await expectStatus(user.request(servicePath + '/sla-hold', 'PUT', holdInput), 403);
    const onHold = await data(tech.request(servicePath + '/sla-hold', 'PUT', holdInput));
    assert.equal(onHold.sla.holdReason, 'MAINTENANCE');
    assert.equal(onHold.sla.resolution.state, 'paused');
    await expectStatus(tech.request(servicePath + '/transitions', 'POST', { version: onHold.version, toStatus: 'PENDING_CUSTOMER', note: 'Đang bảo trì.' }), 409);
    const offHold = await data(admin.request(servicePath + '/sla-hold', 'PUT', { version: onHold.version, reason: null, note: 'Đã xong bảo trì.' }));
    assert.equal(offHold.sla.holdReason, null);
    assert.ok(Date.parse(offHold.resolutionDueAt) >= Date.parse(onHold.resolutionDueAt));
    const asked = await data(tech.request(servicePath + '/transitions', 'POST', { version: offHold.version, toStatus: 'PENDING_CUSTOMER', note: 'Cần mã lỗi.' }));
    assert.equal(asked.sla.holdReason, 'CUSTOMER');
    await data(user.request(servicePath + '/supplement', 'POST', { version: asked.version, body: 'Mã lỗi 811.' }), 201);
    const continued = await data(tech.request(servicePath));
    assert.equal(continued.sla.holdReason, null);
    const routine = await data(dispatcher.request(servicePath + '/priority', 'PUT', { version: continued.version, priority: 'LOW' }));
    const routineDone = await data(tech.request(servicePath + '/transitions', 'POST', { version: routine.version, toStatus: 'RESOLVED', resolutionCode: 'CONFIGURED', cause: 'Sai cấu hình', note: 'Đã chỉnh thông số và kiểm tra dịch vụ.' }));
    assert.equal(routineDone.history.at(-1).resolutionCode, 'CONFIGURED');
    assert.equal(routineDone.history.at(-1).note, 'Đã chỉnh thông số và kiểm tra dịch vụ.');
    const [[{ scopeUnit }]] = await connection.execute('SELECT unit_id AS scopeUnit FROM organization_members WHERE user_id = 2');
    const otherUnit = await data(admin.request('/organizations/units', 'POST', {
      name: 'Phòng phần cứng QA', code: 'QA-HARDWARE', isActive: true, parentId: null,
      workLocation: 'Tầng 2', canProcessTickets: true, scopeCategories: [2],
    }), 201);
    const outOfScope = await data(user.request('/tickets', 'POST', { title: 'VPN mới', description: 'Không mở VPN', categoryId: childCategory.id }), 201);
    await data(admin.request('/users/2', 'PATCH', { unitId: otherUnit.id }));
    assert.deepEqual((await data(tech.request('/profile'))).work, { department: otherUnit.name, jobTitle: 'Chuyên viên', location: 'Tầng 2' });
    assert.equal((await data(tech.request(servicePath))).canProcess, false);
    await expectStatus(tech.request('/tickets/' + outOfScope.id), 404);
    await expectStatus(dispatcher.request('/tickets/' + outOfScope.id + '/assignee', 'PUT', { version: outOfScope.version, assigneeId: 2 }), 422);
    await data(admin.request('/users/2', 'PATCH', { unitId: Number(scopeUnit) }));
    await connection.execute('UPDATE organization_units SET scope_categories = NULL WHERE id = ?', [scopeUnit]);
    await data(admin.request(slaPath, 'PUT', { ...policy, enabled: false }));

    const jobs = () => data(admin.request('/backups'));
    const waitForBackup = async id => {
      for (let attempt = 0; attempt < 30; attempt++) {
        const job = (await jobs()).jobs.find(item => item.id === id);
        if (job?.status === 'completed') return job;
        assert.notEqual(job?.status, 'failed', JSON.stringify(job));
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.fail('Backup did not complete');
    };
    await expectStatus(user.request('/backups'), 403);
    await expectStatus(tech.request('/backups', 'POST', {}), 403);
    await expectStatus(admin.request('/backups/schedule', 'PUT', { enabled: true, intervalMinutes: 5 }), 422);
    const manual = await data(admin.request('/backups', 'POST', {}), 202);
    assert.equal((await waitForBackup(manual.id)).kind, 'manual');
    const archive = await expectStatus(admin.request('/backups/' + manual.id + '/download'), 200);
    const zip = Buffer.from(await archive.arrayBuffer());
    assert.equal(zip.subarray(0, 2).toString(), 'PK');
    assert.ok(zip.includes(Buffer.from('data.json')));
    assert.ok(zip.includes(Buffer.from('attachments/' + attachment.id)));
    assert.match(archive.headers.get('content-disposition'), /\.zip/);
    await expectStatus(user.request('/backups/' + manual.id + '/download'), 403);

    const movedTask = await data(tech.request('/tasks/' + task.id, 'PATCH', { status: 'DONE', version: task.version }));
    assert.equal(movedTask.status, 'DONE');
    await expectStatus(tech.request('/tasks/' + task.id, 'PATCH', { status: 'DOING', version: task.version }), 409);
    await data(user.request('/profile', 'PATCH', { ...profileInput, bio: 'Thay đổi sau sao lưu' }));
    await expectStatus(admin.request(networkRulePath, 'PUT', { ...networkRule, prefix: 'NET' }), 204);
    await data(admin.request('/categories/' + childCategory.id, 'PATCH', { parentId: null }));
    const changedGuide = { ...knowledgeInput, body: 'Nội dung cập nhật sau khi sao lưu' };
    await data(admin.request('/knowledge/' + guide.id, 'PUT', changedGuide));
    assert.equal((await data(user.request('/knowledge/' + guide.id))).body, changedGuide.body);
    await data(admin.request(slaPath, 'PUT', { ...policy, enabled: false, holidays: [{ date: '2026-12-12', name: 'Ngày nghỉ kiểm thử' }] }));
    await expectStatus(user.request('/backups/' + manual.id + '/restore', 'POST', { confirmed: true }), 403);
    await expectStatus(admin.request('/backups/' + manual.id + '/restore', 'POST', { confirmed: false }), 422);
    const restored = await data(admin.request('/backups/' + manual.id + '/restore', 'POST', { confirmed: true }));
    assert.equal((await jobs()).jobs.find(job => job.id === restored.safetyBackupId).kind, 'pre_restore');
    assert.equal((await data(tech.request('/tasks'))).tasks.find(item => item.id === task.id).status, 'TODO');
    assert.deepEqual((await data(tech.request('/tasks'))).tasks.find(item => item.id === task.id).tickets.map(ticket => ticket.id), [2, 3]);
    await expectStatus(tech.request('/tasks/' + task.id, 'PATCH', { status: 'DONE', version: movedTask.version }), 409);
    assert.equal((await data(user.request('/profile'))).details.bio, 'Ghi chú ban đầu');
    assert.equal((await data(user.request('/profile'))).email, 'user-changed@example.test');
    const restoredRule = (await data(admin.request('/settings/ticket-number-rules'))).find(rule => rule.categoryId === 3);
    assert.equal(restoredRule.prefix, 'PYCM');
    assert.equal(restoredRule.nextNumber, 4);
    assert.equal((await data(admin.request('/categories/' + childCategory.id))).parentId, 3);
    const restoredGuide = await data(user.request('/knowledge/' + guide.id));
    assert.equal(restoredGuide.body, formattedBody + '\n' + knowledgeInput.body);
    assert.deepEqual(restoredGuide.images, [image]);
    assert.deepEqual((await data(admin.request(slaPath))).rules.PRIORITY, policy.rules.PRIORITY);
    assert.deepEqual((await data(admin.request(slaPath))).holidays, []);

    const sourceMail = Buffer.from('From: user-changed@example.test\r\nTo: support@example.test\r\nMessage-ID: <qa-1@example.test>\r\nSubject: VPN trouble\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nVPN is offline.\r\n');
    const mailHeaders = { 'Content-Type': 'message/rfc822', Authorization: 'Bearer ' + inboundToken, 'X-Verified-Sender': 'user-changed@example.test' };
    const postMail = headers => fetch(base + '/mail/inbound', { method: 'POST', headers, body: sourceMail });
    await expectStatus(postMail({ ...mailHeaders, Authorization: 'Bearer invalid' }), 401);
    await expectStatus(postMail({ ...mailHeaders, 'X-Verified-Sender': 'tech@example.test' }), 422);
    const posted = await Promise.all([postMail(mailHeaders), postMail(mailHeaders)]);
    const mailCodes = await Promise.all(posted.map(response => data(response, 202)));
    assert.equal(mailCodes[0].code, mailCodes[1].code);
    const mailTickets = await data(user.request('/tickets?search=VPN%20trouble'));
    assert.equal(mailTickets.length, 1);
    assert.equal(mailTickets[0].requesterId, 1);
    assert.equal(mailTickets[0].categoryId, 3);

    await expectStatus(admin.request('/backups/schedule/check', 'POST', {}), 204);
    await data(admin.request('/backups/schedule', 'PUT', { enabled: true, intervalMinutes: 30 }));
    const results = await Promise.all([
      admin.request('/backups/schedule/check', 'POST', {}),
      admin.request('/backups/schedule/check', 'POST', {}),
    ]);
    assert.deepEqual(results.map(response => response.status).sort(), [202, 204]);
    const automatic = (await results.find(response => response.status === 202).json()).data;
    assert.equal((await waitForBackup(automatic.id)).kind, 'automatic');
    assert.ok(Date.parse((await jobs()).schedule.nextAt) > Date.now());
    await data(admin.request('/backups/schedule', 'PUT', { enabled: false, intervalMinutes: 30 }));
    assert.equal((await jobs()).jobs.find(job => job.id === manual.id)?.performedBy, 'Quản trị mẫu');
    await expectStatus(user.request('/backups/' + manual.id, 'DELETE'), 403);
    await expectStatus(admin.request('/backups/' + manual.id, 'DELETE'), 204);
    await expectStatus(admin.request('/backups/' + manual.id, 'DELETE'), 204);
    assert.ok(!(await jobs()).jobs.some(job => job.id === manual.id));
    await expectStatus(admin.request('/backups/' + manual.id + '/download'), 404);

    assert.equal((await jobs()).schedule.nextAt, null);

    await context.test('ticket search and transactional batch workflows', async () => {
      const ticketsForBatch = await Promise.all(['Thiết bị A', 'Thiết bị B', 'Thiết bị C'].map(title =>
        data(user.request('/tickets', 'POST', { title, description: 'Kiểm tra kết nối tại văn phòng', categoryId: 3 }), 201)));
      const [primary, duplicate, third] = ticketsForBatch;
      const batchTicket = ({ id, version }) => ({ id, version });
      for (const query of ['mạng', 'mang']) {
        const categorySearch = await data(admin.request('/tickets?search=' + encodeURIComponent(query) + '&pageSize=100'));
        assert.ok(categorySearch.some(row => row.id === primary.id));
      }
      const partialCode = await data(admin.request('/tickets?search=' + encodeURIComponent(primary.code.slice(1, -1))));
      assert.ok(partialCode.some(row => row.id === primary.id));
      assert.ok((await data(dispatcher.request('/tickets/technicians?categoryId=3'))).some(person => person.id === 2));
      const batchAssign = { selection: [primary, duplicate].map(batchTicket), update: { assigneeId: 2 } };
      await expectStatus(tech.request('/tickets/batch', 'POST', batchAssign), 403);
      const differentCategory = await data(user.request('/tickets', 'POST', {
        title: 'Phiếu khác loại', description: 'Kiểm tra phần cứng', categoryId: 2,
      }), 201);
      const mixedBatch = { ...batchAssign, selection: [primary, differentCategory].map(batchTicket) };
      assert.equal((await (await expectStatus(dispatcher.request('/tickets/batch', 'POST', mixedBatch), 422)).json()).error.code, 'BATCH_CATEGORY');
      assert.equal((await data(admin.request('/tickets/' + primary.id))).assigneeId, null);
      assert.equal((await data(dispatcher.request('/tickets/batch', 'POST', batchAssign))).count, 2);
      await expectStatus(dispatcher.request('/tickets/batch', 'POST', batchAssign), 409);
      const assigned = await Promise.all([primary, duplicate].map(row => data(admin.request('/tickets/' + row.id))));
      assert.ok(assigned.every(row => row.assigneeId === 2 && row.version === primary.version + 1));
      const otherRequester = await data(tech.request('/tickets', 'POST', {
        title: 'Phiếu từ người khác', description: 'Kiểm tra từ tài khoản khác', categoryId: 3,
      }), 201);
      const invalidMerge = { selection: [third, otherRequester].map(batchTicket), update: { targetId: third.id } };
      assert.equal((await (await expectStatus(admin.request('/tickets/batch', 'POST', invalidMerge), 422)).json()).error.code, 'BATCH_REQUESTER');
      await data(user.request('/tickets/' + duplicate.id + '/comments', 'POST', { body: 'Trao đổi trước khi gộp' }), 201);
      const merged = await data(admin.request('/tickets/batch', 'POST', {
        selection: assigned.map(batchTicket), update: { targetId: primary.id },
      }));
      assert.equal(merged.count, 1);
      const source = await data(user.request('/tickets/' + duplicate.id));
      assert.equal(source.mergedInto.id, primary.id);
      assert.ok(source.archivedAt);
      assert.equal((await data(user.request('/tickets/' + primary.id))).mergedTickets[0].id, duplicate.id);
      const sourceComments = await data(user.request('/tickets/' + duplicate.id + '/comments'));
      assert.equal(sourceComments[0].body, 'Trao đổi trước khi gộp');
      await expectStatus(tech.request('/tickets/' + duplicate.id), 404);
      await expectStatus(user.request('/tickets/' + duplicate.id, 'PATCH', { version: source.version }), 403);
      assert.ok(!(await data(user.request('/tickets?pageSize=100'))).some(row => row.id === duplicate.id));
    });

    const newcomer = client();
    const password = 'local-test-password';
    const registration = { email: 'newcomer@example.test', fullName: 'Người tự đăng ký', password };
    await data(newcomer.request('/auth/register', 'POST', registration), 201);
    assert.equal((await login(newcomer, 'newcomer', password)).status, 'UNASSIGNED');
    for (const path of ['/tickets', '/tasks', '/profile', '/users', '/organizations', '/notifications', '/backups', '/knowledge', '/knowledge/categories', '/knowledge/' + guide.id]) {
      const blocked = await expectStatus(newcomer.request(path), 403);
      assert.equal((await blocked.json()).error.code, 'ORGANIZATION_REQUIRED');
    }
    const linked = await data(admin.request('/users', 'POST', {
      email: registration.email, fullName: 'Người đã vào tổ chức', role: 'USER', employeeCode: 'NEW-001', department: 'Hỗ trợ',
    }), 201);
    assert.equal(linked.invitation, null);
    assert.equal(linked.status, 'ACTIVE');
    await expectStatus(newcomer.request('/auth/me'), 401);
    assert.equal((await login(newcomer, 'newcomer', password)).organizationId, 1);
    await data(newcomer.request('/tickets'));
    await expectStatus(newcomer.request('/users'), 403);

    const invitedAdmin = await data(admin.request('/users', 'POST', {
      email: 'operator@example.test', fullName: 'Quản trị được mời', role: 'ADMIN',
    }), 201);
    const operator = client();
    await expectStatus(operator.request('/auth/activate', 'POST', { token: tokenOf(invitedAdmin.invitation), password }), 204);
    assert.equal((await login(operator, 'operator', password)).role, 'ADMIN');
    await data(operator.request('/organizations'));
    await expectStatus(operator.request('/organizations', 'PUT', { name: 'Khác', code: 'DIFFERENT', description: '' }), 403);
    await expectStatus(operator.request('/backups'), 200);
    await expectStatus(operator.request('/users/3', 'PATCH', { isActive: false }), 403);
    await context.test('organization units and atomic member and category status changes', async () => {
      const unitsPath = '/organizations/units';
      const batchMembersPath = '/users/batch-state';
      const batchCategoriesPath = '/categories/batch-state';
      const seededUnits = await data(operator.request(unitsPath));
      assert.ok(seededUnits.some(unit => unit.code === 'HA-TANG' && unit.parentId));
      await expectStatus(tech.request(unitsPath), 403);
      await expectStatus(user.request(unitsPath), 403);
      const newUnit = { name: 'Bộ phận kiểm thử', code: 'QA-TEAM', parentId: null, isActive: true };
      await expectStatus(tech.request(unitsPath, 'POST', newUnit), 403);
      const parent = await data(operator.request(unitsPath, 'POST', newUnit), 201);
      await expectStatus(admin.request(unitsPath, 'POST', newUnit), 409);
      const childInput = { ...newUnit, name: 'Nhóm kiểm thử', code: 'QA-GROUP', parentId: parent.id };
      const child = await data(admin.request(unitsPath, 'POST', childInput), 201);
      await expectStatus(admin.request(unitsPath + '/' + parent.id, 'DELETE'), 409);
      const empty = await data(admin.request(unitsPath, 'POST', { ...newUnit, code: 'QA-EMPTY' }), 201);
      await expectStatus(user.request(unitsPath + '/' + empty.id, 'DELETE'), 403);
      await expectStatus(operator.request(unitsPath + '/' + empty.id, 'DELETE'), 204);
      assert.ok(!(await data(admin.request(unitsPath))).some(unit => unit.id === empty.id));
      await expectStatus(admin.request(unitsPath + '/' + parent.id, 'PUT', { ...newUnit, parentId: child.id }), 422);
      const moved = await data(operator.request('/users/' + linked.id, 'PATCH', { unitId: child.id }));
      assert.equal(moved.department, child.name);
      assert.equal(moved.unitId, child.id);
      await data(operator.request(unitsPath + '/' + child.id, 'PUT', { ...childInput, name: 'Nhóm mới', isActive: false }));
      assert.equal((await data(operator.request('/users/' + linked.id))).department, 'Nhóm mới');
      await expectStatus(operator.request('/users/2', 'PATCH', { unitId: child.id }), 422);
      await expectStatus(operator.request(batchMembersPath, 'PATCH', { ids: [linked.id, 3], isActive: false }), 403);
      assert.equal((await data(operator.request('/users/' + linked.id))).status, 'ACTIVE');
      await expectStatus(tech.request(batchMembersPath, 'PATCH', { ids: [linked.id], isActive: false }), 403);
      const memberIds = [linked.id, 4];
      assert.equal((await data(operator.request(batchMembersPath, 'PATCH', { ids: memberIds, isActive: false }))).count, 2);
      await expectStatus(newcomer.request('/auth/me'), 401);
      await expectStatus(newcomer.request('/auth/login', 'POST', { email: registration.email, password }), 401);
      await data(operator.request(batchMembersPath, 'PATCH', { ids: memberIds, isActive: true }));
      await login(newcomer, 'newcomer', password);
      await expectStatus(user.request(batchCategoriesPath, 'PATCH', { ids: [1, 2], isActive: false }), 403);
      await expectStatus(operator.request(batchCategoriesPath, 'PATCH', { ids: [1, 99999], isActive: false }), 404);
      assert.equal((await data(operator.request('/categories/1'))).isActive, true);
      const beforeCategoryChange = await data(operator.request('/tickets/2'));
      assert.ok([1, 2].includes(beforeCategoryChange.categoryId));
      await data(operator.request(batchCategoriesPath, 'PATCH', { ids: [1, 2], isActive: false }));
      assert.equal((await data(operator.request('/categories/1'))).isActive, false);
      assert.equal((await data(operator.request('/tickets/2'))).categoryId, beforeCategoryChange.categoryId);
      await data(operator.request(batchCategoriesPath, 'PATCH', { ids: [1, 2], isActive: true }));
    });
    await expectStatus(operator.request('/users/3/avatar', 'POST', avatar), 403);
    await expectStatus(operator.request('/users/' + linked.id + '/avatar', 'POST', avatar), 204);
    await data(operator.request('/users/' + linked.id, 'PATCH', { position: 'Nhân viên kiểm thử' }));
    const headerAccount = await data(newcomer.request('/auth/me'));
    assert.equal(headerAccount.position, 'Nhân viên kiểm thử');
    assert.equal(headerAccount.hasAvatar, true);
    const staffPhoto = await expectStatus(operator.request('/users/' + linked.id + '/avatar'), 200);
    assert.deepEqual(Buffer.from(await staffPhoto.arrayBuffer()), photo);
    await expectStatus(newcomer.request('/users/' + linked.id + '/avatar'), 403);
    await expectStatus(operator.request('/users/' + invitedAdmin.id, 'PATCH', { role: 'USER' }), 403);
    await expectStatus(operator.request('/users/' + linked.id, 'PATCH', { role: 'ADMIN' }), 403);
    await expectStatus(operator.request('/users', 'POST', {
      email: 'peer@example.test', fullName: 'Ngoài quyền', role: 'ADMIN',
    }), 403);
    assert.equal((await data(operator.request('/users/' + linked.id, 'PATCH', { isActive: false }))).employeeCode, linked.employeeCode);
    await expectStatus(newcomer.request('/auth/me'), 401);
    await data(operator.request('/users/' + linked.id, 'PATCH', { isActive: true, role: 'TECHNICIAN' }));
    assert.equal((await login(newcomer, 'newcomer', password)).role, 'TECHNICIAN');

    const other = await data(operator.request('/users', 'POST', {
      email: 'created@example.test', fullName: 'Tài khoản thử', role: 'USER',
    }), 201);
    assert.equal(other.status, 'PENDING_ACTIVATION');
    assert.match(other.invitation.path, /^\/activate#token=[0-9a-f]{64}$/);
    await expectStatus(tech.request('/auth/login', 'POST', { email: other.email, password }), 401);
    const invite = await data(operator.request('/users/' + other.id + '/invitation', 'POST', {}));
    await expectStatus(tech.request('/auth/activate', 'POST', { token: tokenOf(other.invitation), password }), 422);
    await connection.execute('UPDATE users SET activation_expires_at = UTC_TIMESTAMP(3) WHERE id = ?', [other.id]);
    await expectStatus(tech.request('/auth/activate', 'POST', { token: tokenOf(invite), password }), 422);
    const validInvite = await data(operator.request('/users/' + other.id + '/invitation', 'POST', {}));
    const activation = { token: tokenOf(validInvite), password };
    const outcomes = await Promise.all([tech.request('/auth/activate', 'POST', activation), newcomer.request('/auth/activate', 'POST', activation)]);
    assert.deepEqual(outcomes.map(response => response.status).sort(), [204, 422]);
    const pendingMembers = await data(operator.request('/users?status=PENDING_ACTIVATION&filter=USER'));
    assert.ok(!pendingMembers.some(row => row.id === other.id));
    await login(tech, 'created', 'local-test-password');
    const profile = await data(tech.request('/auth/me', 'PATCH', { fullName: 'Tên mới', email: other.email }));
    assert.equal(profile.fullName, 'Tên mới');
    await expectStatus(tech.request('/auth/me/password', 'PATCH', { currentPassword: 'local-test-password', newPassword: 'local-test-password' }), 422);
    await expectStatus(tech.request('/auth/me/password', 'PATCH', { currentPassword: 'local-test-password', newPassword: 'weak-test-password' }), 422);
    await expectStatus(tech.request('/auth/me/password', 'PATCH', { currentPassword: 'local-test-password', newPassword: 'Shortp1' }), 422);
    await expectStatus(tech.request('/auth/me/password', 'PATCH', { currentPassword: 'local-test-password', newPassword: 'Nextpwd1' }), 204);
    await expectStatus(tech.request('/auth/me'), 401);
    await login(tech, 'created', 'Nextpwd1');
    await context.test('administrators can reclassify an open ticket and assign qualified staff', async () => {
      const ticket = await data(user.request('/tickets', 'POST', {
        title: 'Kiểm tra chuyển thư mục', description: 'Phiếu thử đã được tạo để kiểm tra điều phối.',
        categoryId: 3, requesterId: 1,
      }), 201);
      const path = '/tickets/' + ticket.id;
      const move = { version: ticket.version, categoryId: 2 };
      await expectStatus(user.request(path + '/classification', 'PUT', move), 403);
      const moved = await data(admin.request(path + '/classification', 'PUT', move));
      assert.equal(moved.code, ticket.code);
      assert.equal(moved.categoryId, 2);
      assert.equal(moved.version, ticket.version + 1);
      assert.equal(moved.resolutionDueAt, ticket.resolutionDueAt);
      await expectStatus(admin.request(path + '/classification', 'PUT', move), 409);
      const history = await data(admin.request(path + '/history'));
      assert.ok(history.some(event => event.type === 'CATEGORY_CHANGED' &&
        event.oldValue.categoryId === 3 && event.newValue.categoryId === 2));
      const assigned = await data(admin.request(path + '/assignee', 'PUT', { version: moved.version, assigneeId: 2 }));
      assert.equal(assigned.assigneeId, 2);
    });

    await context.test('password recovery sends a one-use link and revokes active sessions', async () => {
      const before = receivedMail.length;
      const recovery = client();
      await expectStatus(recovery.request('/auth/forgot-password', 'POST', { email: 'nonexistent@example.test' }), 202);
      await expectStatus(recovery.request('/auth/forgot-password', 'POST', { email: other.email }), 202);
      for (let attempt = 0; attempt < 30 && receivedMail.length === before; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.equal(receivedMail.length, before + 1);
      const mail = await simpleParser(receivedMail.at(-1));
      const token = /\/reset-password#token=([0-9a-f]{64})/.exec(mail.text)?.[1];
      assert.ok(token);
      const reset = { token, password: 'recovered-test-password' };
      await expectStatus(recovery.request('/auth/reset-password', 'POST', reset), 204);
      await expectStatus(recovery.request('/auth/reset-password', 'POST', reset), 422);
      await expectStatus(tech.request('/auth/me'), 401);
      await expectStatus(tech.request('/auth/refresh', 'POST', {}), 401);
      await login(tech, 'created', reset.password);
    });
    await expectStatus(admin.request('/users/' + other.id, 'PATCH', { isActive: false }), 200);
    await expectStatus(tech.request('/auth/me'), 401);
    await expectStatus(tech.request('/auth/refresh', 'POST', {}), 401);
    await context.test('live support routes a bot chat to a dispatcher and converts it exactly once', async () => {
      const path = '/live-support';
      const requester = client();
      const agent = client();
      await login(requester, 'lan.nguyen');
      const employee = await data(admin.request('/users', 'POST', {
        email: 'chat-agent@example.test', fullName: 'Tổng đài kiểm thử', role: 'DISPATCHER',
      }), 201);
      await expectStatus(agent.request('/auth/activate', 'POST', { token: tokenOf(employee.invitation), password }), 204);
      assert.equal((await login(agent, 'chat-agent', password)).role, 'DISPATCHER');
      await expectStatus(requester.request(path + '/queue'), 403);
      const { id } = await data(requester.request(path, 'POST', { language: 'vi' }), 201);
      assert.equal((await data(requester.request(path, 'POST', { language: 'vi' }), 201)).id, id);
      const chat = path + '/' + id;
      await expectStatus(requester.request(chat + '/messages', 'POST', { body: 'Tôi quên mật khẩu' }), 204);
      assert.equal((await data(requester.request(chat))).messages.at(-1).sender, 'BOT');
      await expectStatus(requester.request(chat + '/messages', 'POST', { body: 'zxqv96' }), 204);
      assert.equal((await data(requester.request(chat))).session.state, 'BOT');
      assert.ok(!(await data(agent.request(path + '/queue'))).some(row => row.id === id));
      const stream = await fetch(base + '/notifications/stream', {
        headers: { Origin: origin, Cookie: agent.cookieHeader() },
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(stream.status, 200);
      const queueFrames = stream.body.getReader();
      try {
        await queueFrames.read();
        await expectStatus(requester.request(chat + '/messages', 'POST', { body: 'jkwv62' }), 204);
        let received = '';
        while (!received.includes('event: live-support')) {
          const next = await queueFrames.read();
          assert.equal(next.done, false);
          received += Buffer.from(next.value).toString();
        }
      } finally {
        await queueFrames.cancel().catch(() => {});
      }
      assert.ok((await data(agent.request(path + '/queue'))).some(row => row.id === id && row.state === 'WAITING_AGENT'));
      const overview = await data(agent.request('/tickets/dispatch-overview'));
      assert.ok(overview.activeChats > 0);
      assert.ok(overview.chats.some(row => row.id === id && row.state === 'WAITING_AGENT'));
      assert.ok(overview.waitingChats > 0);
      assert.equal((await data(agent.request(chat + '/context'))).requester.email, 'lan.nguyen@example.test');
      await expectStatus(requester.request(chat + '/context'), 403);

      assert.ok((await data(agent.request('/notifications'))).some(item => item.type === 'LIVE_SUPPORT_QUEUED'));
      const waiting = await data(agent.request(chat));
      assert.deepEqual(waiting.messages.map(row => row.sender), ['BOT', 'REQUESTER', 'BOT', 'REQUESTER', 'BOT', 'REQUESTER', 'SYSTEM']);
      await expectStatus(user.request(chat), 404);
      await expectStatus(agent.request(chat + '/claim', 'POST', {}), 204);
      await expectStatus(agent.request(chat + '/typing', 'POST', { active: true }), 204);
      assert.ok(Date.parse((await data(requester.request(chat))).typingUntil) > Date.now());
      await expectStatus(agent.request(chat + '/typing', 'POST', { active: false }), 204);
      assert.equal((await data(requester.request(chat))).typingUntil, null);

      await expectStatus(agent.request(chat + '/messages', 'POST', { body: 'Tôi đang kiểm tra.' }), 204);
      const fields = { title: 'Sự cố chuyển từ chat', categoryId: 3 };
      const converted = await Promise.all([data(agent.request(chat + '/convert', 'POST', fields)), data(agent.request(chat + '/convert', 'POST', fields))]);
      assert.equal(converted[0].ticketId, converted[1].ticketId);
      const ticketId = converted[0].ticketId;
      assert.equal((await data(requester.request('/tickets/' + ticketId))).requesterId, 4);
      const history = await data(requester.request(path + '/tickets/' + ticketId));
      assert.equal(history.session.closeReason, 'CONVERTED');
      assert.equal(history.messages.at(-1).sender, 'DISPATCHER');
      await expectStatus(requester.request(chat + '/rate', 'POST', { rating: 5 }), 204);
      assert.equal((await data(requester.request(chat))).session.rating, 5);
      const solved = await data(requester.request(path, 'POST', { language: 'vi' }), 201);
      const solvedPath = path + '/' + solved.id;
      await expectStatus(requester.request(solvedPath + '/messages', 'POST', { body: 'Wi-Fi' }), 204);
      const botReply = (await data(requester.request(solvedPath))).messages.at(-1);
      assert.match(botReply.body, /1\..*\n2\./);
      assert.equal(botReply.articleId, guide.id);
      await expectStatus(requester.request(solvedPath + '/resolve-bot', 'POST', {}), 204);
      assert.equal((await data(requester.request(solvedPath))).session.closeReason, 'BOT_RESOLVED');
      assert.ok(!(await data(agent.request(path + '/queue'))).some(row => row.id === solved.id));

      const direct = await data(requester.request(path, 'POST', { language: 'vi' }), 201);
      const directPath = path + '/' + direct.id;
      await expectStatus(requester.request(directPath + '/handoff', 'POST', {}), 204);
      assert.equal((await data(agent.request(directPath))).session.state, 'WAITING_AGENT');
      await expectStatus(agent.request(directPath + '/claim', 'POST', {}), 204);
      await expectStatus(agent.request(directPath + '/close', 'POST', {}), 204);

      const idle = await data(requester.request(path, 'POST', { language: 'en' }), 201);
      await connection.execute('UPDATE live_support_sessions SET last_activity_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 11 MINUTE) WHERE id = ?', [idle.id]);
      const { expireLiveSupport } = await import('../src/modules/live-support/live-support.service.js');
      await expireLiveSupport();
      assert.equal((await data(requester.request(path + '/' + idle.id))).session.closeReason, 'IDLE');
      await expectStatus(requester.request(path + '/' + idle.id + '/messages', 'POST', { body: 'Too late' }), 409);
    });
    await context.test('custom role data scope applies to ticket and task access independently of permissions', async () => {
      const permissions = ['ticket:list', 'ticket:view', 'ticket:create', 'task:list', 'task:edit'];
      const input = { name: 'QA data scope', dataScope: 'PERSONAL', permissions };
      const role = await data(admin.request(rolePath, 'POST', input), 201);
      const roleUrl = rolePath + '/' + role.id;
      const [[{ unitId }]] = await connection.execute('SELECT unit_id AS unitId FROM organization_members WHERE user_id=?', [technician.id]);
      assert.ok(unitId);
      const employee = await data(admin.request('/users', 'POST', {
        email: 'qa-data-scope@example.test', fullName: 'Account with scoped data', role: 'USER',
        accessRoleId: role.id, unitId,
      }), 201);
      const actor = client();
      await expectStatus(actor.request('/auth/activate', 'POST', { token: tokenOf(employee.invitation), password }), 204);
      assert.equal((await login(actor, 'qa-data-scope', password)).dataScope, 'PERSONAL');
      const ticketFields = { categoryId: 3, description: 'Scope verification' };
      const own = await data(actor.request('/tickets', 'POST', { ...ticketFields, title: 'Own ticket' }), 201);
      const shared = await data(user.request('/tickets', 'POST', { ...ticketFields, title: 'Department ticket' }), 201);
      const other = await data(user.request('/tickets', 'POST', { ...ticketFields, title: 'Unassigned ticket' }), 201);
      await connection.execute('UPDATE tickets SET handling_unit_id=? WHERE id=?', [unitId, shared.id]);
      await connection.execute('UPDATE tickets SET handling_unit_id=NULL WHERE id=?', [other.id]);
      const fields = { title: 'Scoped task', description: '', status: 'TODO', assigneeId: employee.id, dueDate: null };
      const ownTask = await data(actor.request('/tasks', 'POST', fields), 201);
      const sharedTask = await data(admin.request('/tasks', 'POST', { ...fields, assigneeId: technician.id }), 201);
      const privateCreator = client();
      await login(privateCreator, 'tech');
      const privateTask = await data(privateCreator.request('/tasks', 'POST', { ...fields, assigneeId: technician.id, personal: true }), 201);

      await expectStatus(actor.request('/tickets/' + shared.id), 404);
      assert.ok((await data(actor.request('/tickets'))).some(row => row.id === own.id));
      assert.deepEqual((await data(actor.request('/tasks'))).tasks.map(row => row.id), [ownTask.id]);
      await data(admin.request(roleUrl, 'PUT', { ...input, dataScope: 'DEPARTMENT' }));
      await expectStatus(actor.request('/tickets/' + shared.id), 200);
      await expectStatus(actor.request('/tickets/' + other.id), 404);
      assert.ok((await data(actor.request('/tasks'))).tasks.some(row => row.id === sharedTask.id));
      await data(admin.request(roleUrl, 'PUT', { ...input, dataScope: 'ORGANIZATION' }));
      await expectStatus(actor.request('/tickets/' + other.id), 200);
      await data(admin.request(roleUrl, 'PUT', { ...input, dataScope: 'ORGANIZATION', taskScope: 'PERSONAL' }));
      assert.deepEqual((await data(actor.request('/tasks'))).tasks.map(row => row.id), [ownTask.id]);
      await expectStatus(actor.request('/tickets/' + other.id), 200);
      await expectStatus(actor.request('/tasks/' + privateTask.id, 'PATCH', { version: privateTask.version, status: 'DONE' }), 404);
      await expectStatus(actor.request(rolePath, 'POST', input), 403);
      await data(admin.request(roleUrl, 'PUT', { ...input, dataScope: 'ORGANIZATION', permissions: [] }));
      await expectStatus(actor.request('/tickets'), 403);
      await expectStatus(actor.request('/tasks'), 403);
    });
    await context.test('work queue honors individual technical specialties', async () => {
      const workTechnician = client();
      await login(workTechnician, 'tech');
      const originalScope = await data(admin.request('/users/2/categories'));
      const ownOutsideSpecialty = await data(workTechnician.request('/tickets', 'POST', {
        title:'QA personal request outside assigned specialties', description:'Account routing scope', categoryId:4,
      }),201);
      try {
        await data(admin.request('/users/2/categories','PUT',{categoryIds:[1,3]}));
        assert.ok((await data(workTechnician.request('/tickets'))).some(row=>row.id===ownOutsideSpecialty.id));
        assert.ok(!(await data(workTechnician.request('/tickets?work=1'))).some(row=>row.categoryId===4));
        assert.ok(!(await data(workTechnician.request('/tickets/folders?work=1'))).some(row=>row.categoryId===4));
        assert.ok(!(await data(admin.request('/tickets/technicians?categoryId=4'))).some(row=>row.id===2));
      } finally {
        await data(admin.request('/users/2/categories','PUT',{categoryIds:originalScope}));
        await expectStatus(admin.request('/tickets/archive','POST',{ids:[ownOutsideSpecialty.id]}),200);
      }
    });
    await context.test('department routing separates the archive, self-claim, and transfer', async () => {
      const agent = client();
      const picker = client();
      const requester = client();
      await login(agent, 'dispatch.qa', 'dispatch-test-password');
      await login(picker, 'tech');
      await login(requester, 'lan.nguyen');
      const unit = (await data(admin.request('/organizations/units'))).find(row => row.isActive && row.canProcessTickets);
      assert.ok(unit);
      await data(admin.request('/users/2', 'PATCH', { unitId: unit.id }));
      await data(admin.request('/users/2/categories', 'PUT', { categoryIds: [3] }));
      const ticket = await data(requester.request('/tickets', 'POST', {
        title: 'QA tác nghiệp phòng ban', description: 'Kiểm tra hàng đợi và nhận việc', categoryId: 3,
      }), 201);
      const path = '/tickets/' + ticket.id;
      const routed = await data(agent.request(path + '/routing', 'PUT', {
        version: ticket.version, unitId: unit.id, assigneeId: null,
      }));
      assert.equal(routed.handlingUnitId, unit.id);
      assert.ok((await data(picker.request('/tickets?work=1&deskScope=queue'))).some(row => row.id === ticket.id));
      await expectStatus(requester.request(path + '/claim', 'PUT', { version: routed.version }), 403);
      await expectStatus(picker.request(path + '/routing', 'PUT', { version: routed.version, unitId: null, assigneeId: 5 }), 403);
      const claimed = await data(picker.request(path + '/claim', 'PUT', { version: routed.version }));
      assert.equal(claimed.assigneeId, 2);
      await data(picker.request(path + '/comments', 'POST', { body: 'Ghi nhận rồi chuyển tuyến.' }), 201);
      const released = await data(picker.request(path + '/transfer', 'PUT', {
        version: claimed.version, unitId: null, note: 'Chuyển về điều phối',
      }));
      assert.equal(released.accessLost, true);
      await expectStatus(picker.request(path), 404);
      await expectStatus(picker.request(path + '/comments'), 404);
      assert.equal((await data(requester.request(path))).assigneeId, null);
      assert.ok((await data(agent.request('/tickets?work=1'))).some(row => row.id === ticket.id));
      const old = await data(admin.request('/tickets?filter=CLOSED'));
      assert.ok(old.length);
      assert.deepEqual(await data(admin.request('/tickets?filter=CLOSED&work=1')), []);
    });

    await context.test('default roles are additive and require atomic replacement before deactivation', async () => {
      const path = '/organizations/roles';
      const first = await data(admin.request(path));
      const scope = first.defaults.find(row => row.role === 'DISPATCHER');
      assert.ok(scope.members);
      await expectStatus(dispatcher.request(path), 403);
      await expectStatus(admin.request(path + '/default/DISPATCHER', 'DELETE'), 404);
      await expectStatus(admin.request(path + '/default/ADMIN/state', 'PUT', { active: false }), 422);
      await expectStatus(admin.request(path + '/default/DISPATCHER', 'PUT', { description: 'QA', permissions: [] }), 422);
      await expectStatus(admin.request(path + '/default/DISPATCHER', 'PUT', {
        description: 'Điều phối đã kiểm tra', permissions: [...scope.permissions, 'department:list'],
      }), 204);
      await expectStatus(admin.request(path + '/default/DISPATCHER', 'PUT', {
        description: 'Điều phối đã kiểm tra', permissions: scope.permissions,
      }), 204);
      const current = (await data(admin.request(path))).defaults.find(row => row.role === 'DISPATCHER');
      assert.ok(current.permissions.includes('department:list'));
      const extended = client();
      await login(extended, 'dispatch.qa', 'dispatch-test-password');
      await expectStatus(extended.request('/organizations/units'), 200);
      await expectStatus(admin.request(path + '/default/DISPATCHER/state', 'PUT', { active: false }), 409);
      await expectStatus(admin.request(path + '/default/DISPATCHER/state', 'PUT', {
        active: false, replacementRole: 'USER',
      }), 204);
      assert.ok(!(await data(admin.request(path + '/choices'))).activeDefaults.includes('DISPATCHER'));
      await expectStatus(admin.request('/users', 'POST', {
        fullName: 'Không được gán vai trò ngưng dùng', email: 'blocked-role@example.test', role: 'DISPATCHER',
      }), 422);
      const session = client();
      assert.equal((await login(session, 'dispatch.qa', 'dispatch-test-password')).role, 'USER');
      await expectStatus(admin.request(path + '/default/DISPATCHER/state', 'PUT', { active: true }), 204);
      assert.ok((await data(admin.request(path + '/choices'))).activeDefaults.includes('DISPATCHER'));
    });

    const adminCookies = admin.cookieHeader();
    await expectStatus(admin.request('/auth/logout', 'POST', {}), 204);
    await expectStatus(client().request('/auth/me', 'GET', undefined, { Cookie: adminCookies }), 401);
  } finally {
    server?.closeAllConnections();
    if (server) await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => smtp.close(resolve));
    if (pool) await pool.end();
    try {
      await connection.query('DROP DATABASE IF EXISTS ' + database);
    } finally {
      await connection.end();
      await rm(uploadDir, { recursive: true, force: true });
    }
  }
});
