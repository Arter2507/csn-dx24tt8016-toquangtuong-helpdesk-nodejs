import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import { accounts, baseURL, evidenceRoot, requireIsolatedDatabase } from './environment.mjs';

const actors = accounts();
const root = '/api/v1';
const evidence = join(evidenceRoot, 'validation');
const password = () => 'Qa8!' + randomBytes(10).toString('hex');
const email = () => 'qa-' + randomBytes(6).toString('hex') + '@example.test';
const test = base.extend({
  observations: [async ({}, use, info) => {
    const events = [];
    await use(events);
    await mkdir(evidence, { recursive: true });
    const file = join(evidence, info.title.split(' | ')[0] + '.json');
    await writeFile(file, JSON.stringify(events, null, 2) + '\n');
  }, { auto: true }],
});

function qa(id, title, role, input, expected, run) {
  test(id + ' | ' + title, { annotation: [
    { type: 'Vai trò', description: role },
    { type: 'Đầu vào', description: input },
    { type: 'Kỳ vọng', description: expected },
  ] }, async ({ browser, page, observations }, info) => {
    requireIsolatedDatabase();
    return run({ browser, page, trace: observations }, info);
  });
}

async function call(context, trace, method, path, body) {
  const response = await context.fetch(root + path, {
    method, data: body, headers: { Origin: baseURL },
  });
  const status = response.status();
  const payload = status === 204 ? null : await response.json().catch(() => null);
  trace.push({ method, path, status, code: payload?.error?.code, requestId: response.headers()['x-request-id'] });
  return { status, error: payload?.error, data: payload?.data };
}

async function signIn(form, trace, identity) {
  return call(form, trace, 'POST', '/auth/login', { identifier: identity.login, password: identity.password });
}

async function fillRegistration(page, name, address, original, confirmation = original) {
  await page.goto('/register');
  await page.locator('#register-name').fill(name);
  await page.locator('#register-email').fill(address);
  await page.locator('#initial-password').fill(original);
  await page.locator('[name=confirmPassword]').fill(confirmation);
}

async function snap(page, info, filename) {
  await mkdir(evidence, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(evidence, filename + '.png'), animations: 'disabled', fullPage: false });
  info.annotations.push({ type: 'Ảnh', description: 'evidence/validation/' + filename + '.png' });
}

qa('TC_VAL_01', 'Khách tự đăng ký và bị chặn nghiệp vụ trước khi cấp quyền', 'Khách',
  'Email mới trên example.test, tên nhân sự QA, mật khẩu hợp lệ.',
  'Form tạo tài khoản 201 với trạng thái UNASSIGNED. Đăng nhập mở trang chờ. API phiếu và kho nội bộ từ chối.',
  async ({ page, trace }, info) => {
    const credentials = { login: email(), password: password() };
    await fillRegistration(page, 'Người dùng tự đăng ký QA', credentials.login, credentials.password);
    const pending = page.waitForResponse(r => r.url().endsWith('/auth/register') && r.request().method() === 'POST');
    await page.locator('form button[type=submit]').click();
    const response = await pending;
    const { data } = await response.json();
    trace.push({ method: 'POST', path: '/auth/register', status: response.status(), accountState: data?.status,
      requestId: response.headers()['x-request-id'] });
    expect(response.status()).toBe(201);
    expect(data.status).toBe('UNASSIGNED');
    await expect(page.getByRole('status').filter({ hasText: /đăng ký|tài khoản/i })).toBeVisible();
    expect((await signIn(page.request, trace, credentials)).data?.status).toBe('UNASSIGNED');
    await page.goto('/admin-management');
    await expect(page).toHaveURL(/\/pending-assignment$/);
    await expect(page.locator('#access-title')).toHaveText('Chờ cấp quyền truy cập');
    const protectedPaths = ['/tickets', '/knowledge?type=FAQ&publicOnly=true'];
    for (const path of protectedPaths) {
      const result = await call(page.request, trace, 'GET', path);
      expect(result.status).toBe(403);
    }
    await snap(page, info, 'khach-tu-dang-ky-cho-cap-quyen');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login/);
  });

qa('TC_VAL_02', 'Email sai định dạng bị chặn ở form và API', 'Khách',
  'Chuỗi địa chỉ thư thiếu tên miền hợp lệ.',
  'Form khóa nút đăng ký và API trả 422.',
  async ({ page, trace }, info) => {
    const input = { fullName: 'Người dùng kiểm thử', email: 'khong-co-ten-mien', password: password() };
    await fillRegistration(page, input.fullName, input.email, input.password);
    await expect(page.locator('#register-email')).toHaveClass(/ng-invalid/);
    await expect(page.locator('form button[type=submit]')).toBeDisabled();
    const response = await call(page.request, trace, 'POST', '/auth/register', input);
    expect(response).toMatchObject({ status: 422, error: { code: 'VALIDATION_ERROR' } });
    await snap(page, info, 'email-sai-dinh-dang');
  });

qa('TC_VAL_03', 'Đăng ký lần nữa bằng email đã tồn tại', 'Khách',
  'Đăng ký một địa chỉ example.test rồi dùng cùng địa chỉ viết hoa để đăng ký lại.',
  'Lần đầu trả 201. Lần hai trả 409 và không có tài khoản thứ hai.',
  async ({ page, trace }, info) => {
    const address = email();
    const input = { fullName: 'Kiểm tra email trùng', email: address, password: password() };
    expect((await call(page.request, trace, 'POST', '/auth/register', input)).status).toBe(201);
    await fillRegistration(page, input.fullName, address.toUpperCase(), input.password);
    const pending = page.waitForResponse(r => r.url().endsWith('/auth/register'));
    await page.locator('form button[type=submit]').click();
    const response = await pending;
    expect(response.status()).toBe(409);
    const payload = await response.json();
    trace.push({ method: 'POST', path: '/auth/register', status: response.status(), code: payload.error?.code,
      requestId: response.headers()['x-request-id'] });
    expect(payload.error?.code).toBe('MEMBER_DUPLICATE');
    await expect(page.getByRole('alert')).toContainText('đã được sử dụng');
    await snap(page, info, 'email-da-duoc-su-dung');
  });

qa('TC_VAL_04', 'Mật khẩu 7 ký tự không qua kiểm tra tối thiểu', 'Khách',
  'Mật khẩu 7 ký tự, xác nhận khớp, email đúng định dạng.',
  'Nút đăng ký bị khóa và API trả 422.',
  async ({ page, trace }) => {
    const input = { fullName: 'Kiểm tra độ dài', email: email(), password: 'Qa8!xyz' };
    await fillRegistration(page, input.fullName, input.email, input.password);
    await expect(page.locator('form button[type=submit]')).toBeDisabled();
    expect((await call(page.request, trace, 'POST', '/auth/register', input)).status).toBe(422);
  });

qa('TC_VAL_05', 'Mật khẩu xác nhận không khớp', 'Khách',
  'Hai chuỗi mật khẩu đều đủ độ dài nhưng khác nhau.',
  'Form hiển thị hai mật khẩu chưa khớp và khóa nút đăng ký.',
  async ({ page }, info) => {
    await fillRegistration(page, 'Kiểm tra mật khẩu', email(), password(), password());
    await expect(page.getByText('Hai mật khẩu chưa khớp.', { exact: true })).toBeVisible();
    await expect(page.locator('form button[type=submit]')).toBeDisabled();
    await snap(page, info, 'xac-nhan-mat-khau-khong-khop');
  });

qa('TC_VAL_06', 'Mật khẩu Unicode vượt 72 byte', 'Khách',
  '25 ký tự Unicode 3 byte, tổng 75 byte UTF-8.',
  'API từ chối qua mã 422.',
  async ({ page, trace }) => {
    expect((await call(page.request, trace, 'POST', '/auth/register', {
      fullName: 'Kiểm tra byte', email: email(), password: 'ệ'.repeat(25),
    })).status).toBe(422);
  });

qa('TC_VAL_07', 'Đổi mật khẩu thành công và thu hồi phiên cũ', 'Nhân viên QA mới kích hoạt',
  'Tài khoản QA tạo bằng luồng mời. Thử mật khẩu hiện tại sai, dùng lại mật khẩu, thiếu độ phức tạp và sau đó đổi hợp lệ.',
  'Ba yêu cầu sai trả 422. Đổi hợp lệ trả 204. Phiên cũ và mật khẩu cũ trả 401. Mật khẩu mới đăng nhập được.',
  async ({ browser, page, trace }, info) => {
    test.setTimeout(65000);
    const actorContext = await browser.newContext({ baseURL });
    const oldContext = await browser.newContext({ baseURL });
    const address = email();
    const previous = password();
    const next = password();
    try {
      expect((await signIn(actorContext.request, trace, actors.ADMIN)).status).toBe(200);
      const member = await call(actorContext.request, trace, 'POST', '/users', {
        fullName: 'Nhân viên xác nhận đổi mật khẩu', email: address, role: 'USER',
      });
      expect(member.status).toBe(201);
      const token = new URLSearchParams(new URL(member.data.invitation.path, baseURL).hash.slice(1)).get('token');
      expect((await call(page.request, trace, 'POST', '/auth/activate', { token, password: previous })).status).toBe(204);
      expect((await signIn(oldContext.request, trace, { login: address, password: previous })).status).toBe(200);
      expect((await signIn(page.request, trace, { login: address, password: previous })).status).toBe(200);
      for (const [currentPassword, newPassword, code] of [
        [password(), next, 'INVALID_CREDENTIALS'],
        [previous, previous, 'PASSWORD_REUSED'],
        [previous, 'toan-chu-thuong', 'PASSWORD_COMPLEXITY'],
      ]) {
        const result = await call(page.request, trace, 'PATCH', '/auth/me/password', { currentPassword, newPassword });
        expect(result).toMatchObject({ status: 422, error: { code } });
      }
      await page.goto('/help-center/profile');
      await page.getByRole('tab', { name: 'Bảo mật & mật khẩu' }).click();
      await page.locator('#profile-password-current').fill(previous);
      await page.locator('#profile-password-next').fill(next);
      await page.locator('#profile-password-confirmation').fill(next);
      const pending = page.waitForResponse(r => r.url().endsWith('/auth/me/password') && r.request().method() === 'PATCH');
      await page.locator('.profile-security button[type=submit]').click();
      const response = await pending;
      trace.push({ method: 'PATCH', path: '/auth/me/password', status: response.status(),
        requestId: response.headers()['x-request-id'] });
      expect(response.status()).toBe(204);
      await expect(page).toHaveURL(/\/login/);
      expect((await call(oldContext.request, trace, 'GET', '/auth/me')).status).toBe(401);
      expect((await signIn(page.request, trace, { login: address, password: previous })).status).toBe(401);
      expect((await signIn(page.request, trace, { login: address, password: next })).status).toBe(200);
      await page.goto('/help-center/profile');
      await page.getByRole('tab', { name: 'Bảo mật & mật khẩu' }).click();
      await expect(page.locator('#profile-password-current')).toBeVisible();
      await snap(page, info, 'ho-so-doi-mat-khau');
    } finally {
      await oldContext.close();
      await actorContext.close();
    }
  });

qa('TC_VAL_08', 'Kiểm tra giá trị sai kiểu trong phiếu và mã trang', 'Nhân viên',
  'Tiêu đề trống, categoryId là chữ, trường dư và page ngoài kiểu số.',
  'API trả 422 với VALIDATION_ERROR cho từng yêu cầu sai.',
  async ({ page, trace }) => {
    expect((await signIn(page.request, trace, actors.USER)).status).toBe(200);
    for (const body of [
      { title: '  ', categoryId: 1, description: 'Kiểm thử' },
      { title: 'Phiếu QA', categoryId: 'abc', description: 'Kiểm thử' },
      { title: 'Phiếu QA', categoryId: 1, description: 'Kiểm thử', unknownField: 'nhập bừa' },
    ]) expect(await call(page.request, trace, 'POST', '/tickets', body)).toMatchObject({
      status: 422, error: { code: 'VALIDATION_ERROR' },
    });
    expect((await call(page.request, trace, 'GET', '/tickets?page=abc')).status).toBe(422);
  });

qa('TC_VAL_09', 'Giữ thẻ định dạng vô hại và dấu nháy dưới dạng văn bản', 'Nhân viên',
  'Tiêu đề chứa một thẻ định dạng mark vô hại dưới dạng văn bản, mô tả có nháy đơn, nháy kép và ký tự Unicode.',
  'Tạo 201, đọc lại nguyên văn, tìm lại đúng phiếu và giao diện không sinh thẻ mark từ tiêu đề.',
  async ({ page, trace }, info) => {
    expect((await signIn(page.request, trace, actors.USER)).status).toBe(200);
    const categories = await call(page.request, trace, 'GET', '/categories?isActive=true');
    expect(categories.status).toBe(200);
    const categoryId = categories.data.find(row => row.isActive).id;
    const key = 'QA-markup-' + randomBytes(4).toString('hex');
    const title = '<mark>' + key + '</mark>';
    const description = 'O’Neil nói: "Máy B bị lỗi" và ghi lại O\'Neil.';
    const result = await call(page.request, trace, 'POST', '/tickets', { title, description, categoryId });
    expect(result.status).toBe(201);
    const path = '/tickets/' + result.data.id;
    const reread = await call(page.request, trace, 'GET', path);
    expect(reread.data).toMatchObject({ title, description });
    const search = await call(page.request, trace, 'GET', '/tickets?search=' + key);
    expect(search.data.some(row => row.id === result.data.id)).toBe(true);
    await page.goto('/help-center' + path + '/view');
    await expect(page.locator('#title')).toHaveValue(title);
    await expect(page.locator('#description')).toHaveValue(description);
    await expect(page.locator('mark').filter({ hasText: key })).toHaveCount(0);
    await snap(page, info, 'van-ban-chua-dau-nhay-va-the-mark');
  });

qa('TC_VAL_10', 'SMTP kiểm tra cấu hình, thông tin sai và gửi thử đúng', 'Quản trị',
  'Cổng 0, email người nhận sai, mật khẩu SMTP sai rồi gửi thử bằng cấu hình loopback hợp lệ.',
  'Cổng và email lỗi trả 422. Sai xác thực SMTP trả 502. Kiểm tra và gửi hợp lệ trả 204, có nhật ký TEST/SENT.',
  async ({ page, trace }, info) => {
    test.skip(process.env.QA_SMTP_LOOPBACK !== '1', 'Cần SMTP loopback chạy trong container QA');
    test.setTimeout(45000);
    expect((await signIn(page.request, trace, actors.ADMIN)).status).toBe(200);
    const form = {
      provider: 'CUSTOM', host: '127.0.0.1', port: 2525, secureType: 'NONE',
      username: 'qa-smtp', password: 'qa-loopback-only', fromEmail: 'support@example.test', fromName: 'Trạm Hỗ Trợ QA',
    };
    expect((await call(page.request, trace, 'PUT', '/settings/email', { ...form, port: 0 })).status).toBe(422);
    expect((await call(page.request, trace, 'POST', '/settings/email/test', { settings: form, recipient: 'khong-phai-email' })).status).toBe(422);
    expect(await call(page.request, trace, 'POST', '/settings/email/verify', {
      settings: { ...form, password: 'sai-mat-khau-loopback' },
    })).toMatchObject({ status: 502, error: { code: 'SMTP_CONNECTION_FAILED' } });
    expect((await call(page.request, trace, 'POST', '/settings/email/verify', { settings: form })).status).toBe(204);
    expect((await call(page.request, trace, 'POST', '/settings/email/test', {
      settings: form, recipient: 'qa-smtp-check@example.test',
    })).status).toBe(204);
    const logs = await call(page.request, trace, 'GET', '/settings/email/logs?page=1');
    expect(logs.data.rows.some(row => row.recipient === 'qa-smtp-check@example.test' && row.event === 'TEST'
      && row.status === 'SENT')).toBe(true);
    await page.goto('/admin-management/settings/email');
    await page.getByRole('button', { name: 'Nhật ký gửi mail' }).click();
    await expect(page.getByText('qa-smtp-check@example.test', { exact: true }).first()).toBeVisible();
    await snap(page, info, 'nhat-ky-smtp-gui-thu');
  });

qa('TC_VAL_11', 'Form giải thích tại chỗ khi email sai định dạng', 'Khách',
  'Điền email thiếu tên miền, điền các trường khác hợp lệ rồi rời ô email.',
  'Nút gửi bị khóa và form hiển thị lời giải thích cạnh trường email.',
  async ({ page, trace }, info) => {
    await fillRegistration(page, 'Kiểm tra thông báo tại chỗ', 'khong-co-ten-mien', 'Qa8!onlyForValidation');
    const input = page.locator('#register-email');
    const visibleHint = input.locator('..').getByText(/không hợp lệ|đúng định dạng|nhập.*email/i);
    await expect(input).toHaveClass(/ng-invalid/);
    const canSubmit = await page.locator('form button[type=submit]').isEnabled();
    expect(canSubmit).toBe(false);
    const hasHint = (await visibleHint.count()) > 0 && await visibleHint.first().isVisible();
    trace.push({
      path: '/register', invalidEmail: true, canSubmit, fieldErrorVisible: hasHint,
      associatedError: await input.getAttribute('aria-describedby'),
    });
    if (!hasHint) await snap(page, info, 'DEF-02-email-sai-khong-giai-thich');
    expect(hasHint, 'Sau khi rời ô email, form cần giải thích định dạng sai ngay tại trường').toBe(true);
  });
