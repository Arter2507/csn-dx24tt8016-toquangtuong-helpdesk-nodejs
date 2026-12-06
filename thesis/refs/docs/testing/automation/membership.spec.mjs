import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { accounts, baseURL, evidenceRoot, requireIsolatedDatabase } from './environment.mjs';

const admin = accounts().ADMIN;
const password = 'Workspace!Test123';
const reason = 'Kết thúc đợt công tác theo đề nghị của nhân sự.';
const lockReason = 'Tạm thu hồi quyền khi kiểm tra quyền truy cập nội bộ.';
const prefix = '/admin-management/users';

function call(context, method, path, data) {
  return context.fetch('/api/v1' + path, { method, data, headers: { Origin: baseURL } });
}

async function data(response, status = 200) {
  const result = await response;
  expect(result.status(), new URL(result.url()).pathname).toBe(status);
  return (await result.json()).data;
}

async function login(context, identifier, secret) {
  return data(call(context, 'POST', '/auth/login', { identifier, password: secret }));
}

async function snap(page, info, name) {
  const directory = join(evidenceRoot, 'membership');
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' });
  info.annotations.push({ type: 'Ảnh giao diện', description: 'membership/' + name + '.png' });
}

async function addFromForm(page, email, position, confirmation, info, screenshot) {
  await page.goto(prefix + '/new');
  await page.locator('#member-email').fill(email);
  await page.locator('#member-email').press('Tab');
  await expect(page.getByText('Thông tin định danh lấy từ hồ sơ cá nhân', { exact: false })).toBeVisible();
  const department = page.locator('#member-department');
  await expect(department.locator('option')).not.toHaveCount(1);
  await page.locator('#member-department + .custom-select-trigger').click();
  await page.locator('#member-department ~ .custom-select-panel .dropdown-menu-option:not([data-empty])').first().click();
  await page.locator('#member-position').fill(position);
  await expect(page.getByText('Gửi email thông báo cấp quyền truy cập nội bộ', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo hồ sơ', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(confirmation, { exact: false })).toBeVisible();
  await snap(page, info, screenshot);
  const created = page.waitForResponse(response => response.url().endsWith('/api/v1/users') && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Xác nhận thêm vào đơn vị' }).click();
  return data(created, 201);
}

async function endFromDrawer(page, name, action, reasonText, info, screenshot) {
  await page.goto(prefix);
  const search = page.locator('main input[type=search], main input[placeholder*="email"]').first();
  await search.fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByRole('button', { name: /chi tiết/i }).click();
  const drawer = page.getByRole('dialog').first();
  await drawer.getByRole('button', { name: action }).click();
  const confirmation = page.locator('app-confirm-modal dialog');
  const submit = confirmation.getByRole('button', { name: 'Xác nhận thu hồi quyền' });
  await expect(submit).toBeDisabled();
  await confirmation.locator('textarea').fill(reasonText);
  await snap(page, info, screenshot);
  const result = page.waitForResponse(response => /\/users\/\d+\/membership$/.test(response.url()));
  await submit.click();
  return data(result);
}

async function assertPrivate(context, ticketId) {
  const paths = ['/tickets', '/tasks', '/knowledge?type=FAQ', '/knowledge?type=BLOG', '/notifications', '/directory'];
  if (ticketId) paths.push('/tickets/' + ticketId, '/tickets/' + ticketId + '/history');
  for (const path of paths) {
    const response = await call(context, 'GET', path);
    expect(response.status(), path).toBe(403);
    expect((await response.json()).error.code, path).toBe('ACCESS_PENDING_ASSIGNMENT');
  }
}

async function openHistory(page, current = false, info) {
  if (!current) {
    await page.goto('/admin-management');
    await expect(page).toHaveURL(/\/pending-assignment/);
    if (info) await snap(page, info, '09-cho-cap-quyen-truy-cap');
    await page.getByRole('link', { name: 'Tổ chức của tôi' }).click();
  } else await page.goto('/my-organizations');
  await expect(page.getByRole('heading', { name: 'Tổ chức của tôi' })).toBeVisible();
}

test.beforeAll(() => requireIsolatedDatabase());

test('TC_IAM_01 | Liên kết tài khoản cá nhân, gỡ khỏi đơn vị và tái tuyển dụng', {
  annotation: [
    { type: 'Vai trò', description: 'Admin và người dùng' },
    { type: 'Dữ liệu', description: 'Tài khoản tạo riêng trên MySQL QA' },
    { type: 'Bước thực hiện', description: 'Đăng ký, liên kết bằng email, tạo phiếu, gỡ khỏi đơn vị rồi nhận lại vào đợt công tác mới.' },
    { type: 'Kết quả mong đợi', description: 'Giữ định danh và ảnh đại diện. Chặn phiếu, nhiệm vụ, FAQ và tin nội bộ khi rời tổ chức. Trang lịch sử giữ đợt cũ, dòng mới hiện đầu.' },
  ],
}, async ({ page, browser }, info) => {
  await login(page.request, admin.login, admin.password);
  const context = await browser.newContext({ baseURL });
  const person = await context.newPage();
  const email = 'qa-membership-' + randomBytes(5).toString('hex') + '@example.test';
  const name = 'Phạm Hải Bình ' + email.slice(14, 19);
  try {
    await person.goto('/register');
    await person.locator('#register-name').fill(name);
    await person.locator('#register-email').fill(email);
    await person.locator('input[name=password]').fill(password);
    await person.locator('input[name=confirmPassword]').fill(password);
    const registered = person.waitForResponse(response => response.url().endsWith('/auth/register'));
    await person.locator('form [type=submit]').click();
    expect((await registered).status()).toBe(201);
    const guest = await login(context.request, email, password);
    await data(call(context.request, 'PATCH', '/profile', { fullName: name, phone: '0900000082', birthDate: '2000-05-12', bio: 'Thông tin hồ sơ cá nhân.' }));
    const avatar = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPfcAAAAASUVORK5CYII=', 'base64');
    expect((await context.request.post('/api/v1/profile/avatar', {
      headers: { Origin: baseURL }, multipart: { avatar: { name: 'qa.png', mimeType: 'image/png', buffer: avatar } },
    })).status()).toBe(204);
    await assertPrivate(context.request);
    const connected = await addFromForm(page, email, 'Chuyên viên hỗ trợ văn phòng',
      'Email này đã đăng ký tài khoản với tên', info, '01-xac-nhan-lien-ket');
    expect(connected.id).toBe(guest.id);
    expect(connected.fullName).toBe(name);
    expect(connected.birthDate).toBe('2000-05-12');
    expect(connected.phone).toBe('0900000082');
    expect(connected.hasAvatar).toBe(true);
    expect(connected.invitation).toBeNull();
    await login(context.request, email, password);
    const categories = await data(call(context.request, 'GET', '/categories?isActive=true'));
    const ticket = await data(call(context.request, 'POST', '/tickets', {
      title: 'Phiếu của kỳ công tác QA', description: 'Yêu cầu hỗ trợ máy trạm để kiểm tra phân quyền.', categoryId: categories[0].id,
    }), 201);
    const left = await endFromDrawer(page, name, 'Ngưng kích hoạt & gỡ khỏi đơn vị', reason, info, '02-ngung-va-go-don-vi');
    expect(left.unitId).toBeNull();
    expect(left.status).toBe('INACTIVE');
    await assertPrivate(context.request, ticket.id);
    await openHistory(person, false, info);
    await expect(person.getByText(reason)).toBeVisible();
    await expect(person.getByRole('link', { name: 'Truy cập không gian làm việc' })).toHaveCount(0);
    await snap(person, info, '03-lich-su-da-roi');
    await login(context.request, email, password);
    const restored = await addFromForm(page, email, 'Nhân viên điều phối nội bộ', 'từng làm (Chuyên viên hỗ trợ văn phòng)', info, '04-xac-nhan-quay-lai');
    expect(restored.id).toBe(guest.id);
    await login(context.request, email, password);
    await openHistory(person, true);
    const rows = person.getByRole('row');
    await expect(rows.nth(1)).toContainText('Nhân viên điều phối nội bộ');
    await expect(rows.nth(1)).toContainText('Đang tham gia');
    await expect(rows.nth(2)).toContainText(reason);
    await expect(rows.nth(2)).toHaveClass(/ended/);
    await expect(rows.nth(1).getByRole('link', { name: 'Truy cập không gian làm việc' })).toBeVisible();
    await expect(rows.nth(2).getByRole('link')).toHaveCount(0);
    await snap(person, info, '05-dot-moi-va-lich-su');
  } finally {
    await context.close();
  }
});

function iamCase(id, title, actors, steps, expected, run) {
  test(id + ' | ' + title, {
    annotation: [
      { type: 'Phương thức kiểm thử', description: 'API Playwright' },
      { type: 'Vai trò', description: actors },
      { type: 'Dữ liệu', description: 'Tài khoản và đơn vị kiểm thử trên MySQL QA' },
      { type: 'Bước thực hiện', description: steps },
      { type: 'Kết quả mong đợi', description: expected },
    ],
  }, run);
}

async function outcome(pending, status, code) {
  const response = await pending;
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  if (code) expect((await response.json()).error.code).toBe(code);
}

async function setupMember(request, linkNow = true) {
  await login(request, admin.login, admin.password);
  const units = (await data(call(request, 'GET', '/organizations/units'))).filter(row => row.isActive);
  expect(units.length).toBeGreaterThan(0);
  const email = 'qa-membership-' + randomBytes(6).toString('hex') + '@example.test';
  const account = { email, fullName: 'Nguyễn Minh An', password };
  await outcome(call(request, 'POST', '/auth/register', account), 201);
  const match = await data(call(request, 'POST', '/users/account-lookup', { email }));
  expect(match.kind).toBe('LINK');
  const payload = {
    email, fullName: account.fullName, role: 'USER', position: 'Nhân viên hỗ trợ',
    unitId: units[0].id, confirmAccount: { userId: match.userId, kind: match.kind },
  };
  const member = linkNow ? await data(call(request, 'POST', '/users', payload), 201) : null;
  return { member, payload, match, email, units };
}

iamCase('TC_IAM_03', 'Quyền tra cứu email nhân sự', 'Khách, chuyên viên, Admin',
  'Gọi API tra cứu khi chưa đăng nhập, với chuyên viên, rồi với Admin. Thử email sai định dạng và email chưa đăng ký.',
  'Khách nhận 401, chuyên viên nhận 403, email sai nhận 422. Email mới trả NEW.', async ({ request }, info) => {
    const email = 'qa-new-' + randomBytes(6).toString('hex') + '@example.test';
    await outcome(call(request, 'POST', '/users/account-lookup', { email }), 401);
    await login(request, accounts().TECHNICIAN.login, accounts().TECHNICIAN.password);
    await outcome(call(request, 'POST', '/users/account-lookup', { email }), 403);
    await login(request, admin.login, admin.password);
    await outcome(call(request, 'POST', '/users/account-lookup', { email: 'dia-chi-khong-hop-le' }), 422);
    expect(await data(call(request, 'POST', '/users/account-lookup', { email }))).toEqual({ kind: 'NEW' });
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Quan sát HTTP 401, 403, 422 theo thứ tự. Admin tra cứu email mới nhận HTTP 200 và kind=NEW.' });
  });

iamCase('TC_IAM_04', 'Kiểm tra xác nhận, phòng ban và email trùng khi liên kết', 'Admin',
  'Thử lưu thiếu xác nhận, sai mã tài khoản, chọn đơn vị không tồn tại. Sau đó gửi xác nhận đúng và thử gửi lại.',
  'Hai yêu cầu xác nhận sai trả 409, đơn vị sai trả 422. Chỉ yêu cầu hợp lệ được tạo hồ sơ. Email đã liên kết trả CONFLICT.', async ({ request }, info) => {
    const { payload, match, email } = await setupMember(request, false);
    const { confirmAccount, ...fields } = payload;
    await outcome(call(request, 'POST', '/users', fields), 409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
    await outcome(call(request, 'POST', '/users', {
      ...fields, confirmAccount: { ...confirmAccount, userId: match.userId + 1 },
    }), 409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
    await outcome(call(request, 'POST', '/users', {
      ...payload, unitId: 2_147_483_621,
    }), 422, 'UNIT_UNAVAILABLE');
    const unchanged = await data(call(request, 'POST', '/users/account-lookup', { email }));
    expect(unchanged.kind).toBe('LINK');
    expect((await data(call(request, 'POST', '/users', payload), 201)).id).toBe(match.userId);
    await outcome(call(request, 'POST', '/users', payload), 409, 'MEMBER_DUPLICATE');
    expect(await data(call(request, 'POST', '/users/account-lookup', { email }))).toEqual({ kind: 'CONFLICT' });
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Quan sát 409, 409, 422 với dữ liệu sai. Lần lưu đúng trả 201 và dùng cùng userId. Lưu lại trả 409 MEMBER_DUPLICATE.' });
  });

iamCase('TC_IAM_05', 'Xác thực dữ liệu thu hồi quyền và bảo vệ hồ sơ cá nhân', 'Admin',
  'Gửi lý do trắng, lý do quá 500 ký tự, trạng thái ACTIVE, khóa chính mình và thử đổi email của thành viên đã kích hoạt.',
  'Dữ liệu thu hồi sai trả 422. Tự khóa và đổi email cá nhân bị từ chối với 403. Thành viên mục tiêu vẫn ACTIVE.', async ({ request }, info) => {
    const { member } = await setupMember(request);
    const actor = await data(call(request, 'GET', '/auth/me'));
    const path = '/users/' + member.id + '/membership';
    for (const invalid of [
      { status: 'INACTIVE', reason: '   ' },
      { status: 'LOCKED', reason: 'a'.repeat(501) },
      { status: 'ACTIVE', reason },
    ]) await outcome(call(request, 'PATCH', path, invalid), 422);
    await outcome(call(request, 'PATCH', '/users/' + actor.id + '/membership', { status: 'LOCKED', reason }), 403);
    await outcome(call(request, 'PATCH', '/users/' + member.id, { email: 'qa-other@example.test' }), 403, 'PERSONAL_IDENTITY_READ_ONLY');
    const current = await data(call(request, 'GET', '/users/' + member.id));
    expect(current.status).toBe('ACTIVE');
    expect(current.email).toBe(member.email);
    expect(current.endReason).toBeNull();
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Ba bộ dữ liệu sai nhận 422. Tự khóa và đổi email bị chặn 403. Hồ sơ vẫn ACTIVE, email giữ giá trị ban đầu.' });
  });

iamCase('TC_IAM_06', 'Thu hồi quyền đồng thời chỉ ghi một đợt kết thúc', 'Admin và người dùng',
  'Gửi đồng thời yêu cầu gỡ và khóa cho cùng một thành viên. Đăng nhập bằng tài khoản đó rồi đọc lịch sử.',
  'Một lệnh trả 200, lệnh còn lại trả 409. Lịch sử chỉ có một đợt đã kết thúc với lý do của lệnh thành công.', async ({ request, playwright }, info) => {
    const { member, email } = await setupMember(request);
    const path = '/users/' + member.id + '/membership';
    const operations = await Promise.all([
      call(request, 'PATCH', path, { status: 'INACTIVE', reason }),
      call(request, 'PATCH', path, { status: 'LOCKED', reason: lockReason }),
    ]);
    expect(operations.map(item => item.status()).sort()).toEqual([200, 409]);
    const success = await data(operations.find(item => item.ok()));
    const person = await playwright.request.newContext({ baseURL });
    try {
      await login(person, email, password);
      const rows = await data(call(person, 'GET', '/auth/my-organizations'));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: success.status, endReason: success.endReason });
      expect(rows[0].leftAt).toBeTruthy();
      await outcome(call(person, 'GET', '/tickets'), 403, 'ACCESS_PENDING_ASSIGNMENT');
    } finally {
      await person.dispose();
    }
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Hai yêu cầu nhận một HTTP 200 và một HTTP 409. Lịch sử có đúng một đợt đã kết thúc. Phiên cá nhân gọi phiếu nhận 403.' });
  });

iamCase('TC_IAM_07', 'Khôi phục yêu cầu xác nhận đúng trạng thái hiện tại', 'Admin và người dùng',
  'Khóa tài khoản, thử khôi phục bằng xác nhận cũ, rồi kiểm tra lại và khôi phục với chức danh mới. Đăng nhập bằng mật khẩu trước đó.',
  'Xác nhận cũ trả 409. Lệnh đúng giữ mã tài khoản, phục hồi ACTIVE, cập nhật chức danh và giữ lý do trong lịch sử.', async ({ request, playwright }, info) => {
    const { member, payload, email } = await setupMember(request);
    await data(call(request, 'PATCH', '/users/' + member.id + '/membership', { status: 'LOCKED', reason: lockReason }));
    await outcome(call(request, 'POST', '/users', payload), 409, 'MEMBERSHIP_CONFIRMATION_REQUIRED');
    const match = await data(call(request, 'POST', '/users/account-lookup', { email }));
    expect(match).toMatchObject({ kind: 'LOCKED', endReason: lockReason, position: payload.position });
    const returned = await data(call(request, 'POST', '/users', {
      ...payload, position: 'Điều phối nội bộ', confirmAccount: { userId: member.id, kind: match.kind },
    }), 201);
    expect(returned).toMatchObject({ id: member.id, status: 'ACTIVE', position: 'Điều phối nội bộ', endReason: null });
    const person = await playwright.request.newContext({ baseURL });
    try {
      expect((await login(person, email, password)).id).toBe(member.id);
      const [active, previous] = await data(call(person, 'GET', '/auth/my-organizations'));
      expect(active).toMatchObject({ status: 'ACTIVE', position: returned.position, leftAt: null });
      expect(previous).toMatchObject({ status: 'LOCKED', position: payload.position, endReason: lockReason });
    } finally {
      await person.dispose();
    }
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Xác nhận cũ bị chặn với 409. Yêu cầu đúng trả 201. Cùng tài khoản đăng nhập được và thấy hai đợt với chức danh, lý do đúng theo từng đợt.' });
  });

iamCase('TC_IAM_08', 'Phân trang và quyền riêng tư lịch sử tổ chức', 'Người dùng',
  'Tạo một đợt đã nghỉ và một đợt hiện hành. Đọc lịch sử theo trang, thử truyền mã người dùng và kiểm tra từ tài khoản khác.',
  'Trang 1 ưu tiên ACTIVE. Trang 2 chứa đợt INACTIVE. Trang vượt phạm vi trả mảng rỗng. Tham số chọn người dùng bị từ chối.', async ({ request, playwright }, info) => {
    const { member, payload, email } = await setupMember(request);
    await data(call(request, 'PATCH', '/users/' + member.id + '/membership', { status: 'INACTIVE', reason }));
    await data(call(request, 'POST', '/users', {
      ...payload, confirmAccount: { userId: member.id, kind: 'RETURNING' },
    }), 201);
    const person = await playwright.request.newContext({ baseURL });
    const other = await playwright.request.newContext({ baseURL });
    try {
      await login(person, email, password);
      const path = '/auth/my-organizations?pageSize=1';
      const first = await call(person, 'GET', path + '&page=1');
      expect(first.status()).toBe(200);
      const result = await first.json();
      expect(result.meta).toMatchObject({ page: 1, pageSize: 1, totalPages: 2, totalItems: 2 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].status).toBe('ACTIVE');
      const [past] = await data(call(person, 'GET', path + '&page=2'));
      expect(past).toMatchObject({ status: 'INACTIVE', endReason: reason });
      expect(await data(call(person, 'GET', path + '&page=3'))).toEqual([]);
      const { login: identifier, password: secret } = accounts().USER;
      await login(other, identifier, secret);
      await outcome(call(other, 'GET', path + '&userId=' + member.id), 422);
      const unrelated = await data(call(other, 'GET', '/auth/my-organizations'));
      expect(unrelated.some(row => row.periodId === past.periodId)).toBe(false);
    } finally {
      await Promise.all([person.dispose(), other.dispose()]);
    }
    info.annotations.push({ type: 'Kết quả quan sát', description: 'Lịch sử trả 2 mục qua 2 trang. Trang 3 rỗng. Phiên khác nhận 422 khi truyền userId và không thấy đợt công tác của tài khoản kiểm thử.' });
  });

test('TC_IAM_02 | Khóa thành viên kèm lý do và khôi phục quyền', {
  annotation: [
    { type: 'Vai trò', description: 'Admin và người dùng' },
    { type: 'Dữ liệu', description: 'Lời mời cấp thủ công và tài khoản trên MySQL QA' },
    { type: 'Bước thực hiện', description: 'Mời và kích hoạt thành viên, khóa ở drawer, kiểm tra phiên đang mở và đăng nhập mới, sau đó mở khóa bằng form thêm nhân sự.' },
    { type: 'Kết quả mong đợi', description: 'Khóa yêu cầu lý do. Tài khoản cá nhân đăng nhập được, lịch sử hiện lý do, API nội bộ trả 403. Mở khóa qua xác nhận khôi phục quyền.' },
  ],
}, async ({ page, browser }, info) => {
  await login(page.request, admin.login, admin.password);
  const [unit] = (await data(call(page.request, 'GET', '/organizations/units'))).filter(row => row.isActive);
  const email = 'qa-membership-' + randomBytes(5).toString('hex') + '@example.test';
  const name = 'Hồ Ngọc Minh ' + email.slice(14, 19);
  const invited = await data(call(page.request, 'POST', '/users', {
    email, fullName: name, role: 'USER', unitId: unit.id, position: 'Nhân viên hành chính',
  }), 201);
  const token = new URLSearchParams(invited.invitation.path.split('#')[1]).get('token');
  const context = await browser.newContext({ baseURL });
  const person = await context.newPage();
  try {
    expect((await call(context.request, 'POST', '/auth/activate', { token, password })).status()).toBe(204);
    await login(context.request, email, password);
    expect((await endFromDrawer(page, name, 'Khóa quyền truy cập tại tổ chức', lockReason, info, '06-khoa-co-ly-do')).status).toBe('LOCKED');
    await assertPrivate(context.request);
    expect((await login(context.request, email, password)).organizationId).toBeNull();
    await openHistory(person);
    await expect(person.getByText(lockReason)).toBeVisible();
    await expect(person.getByRole('link', { name: 'Truy cập không gian làm việc' })).toHaveCount(0);
    await snap(person, info, '07-lich-su-bi-khoa');
    const restored = await addFromForm(page, email, 'Nhân viên hành chính', lockReason, info, '08-canh-bao-mo-khoa');
    expect(restored.id).toBe(invited.id);
    expect(restored.status).toBe('ACTIVE');
    await login(context.request, email, password);
    expect((await call(context.request, 'GET', '/tickets')).status()).toBe(200);
  } finally {
    await context.close();
  }
});
