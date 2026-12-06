import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { accounts, baseURL, evidenceRoot, requireIsolatedDatabase } from './environment.mjs';

const actors = accounts();
const api = (context, method, path, data) =>
  context.fetch('/api/v1' + path, { method, data, headers: { Origin: baseURL } });
const permanent = 'New!ReleasePassword82';

async function data(pending, status = 200) {
  const response = await pending;
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return (await response.json()).data;
}

const signIn = (context, role) => data(api(context, 'POST', '/auth/login', {
  identifier: actors[role].login, password: actors[role].password,
}));

function qa(id, title, role, steps, expected, check) {
  test(id + ' | ' + title, { annotation: [
    { type: 'Vai trò', description: role },
    { type: 'Bước thực hiện', description: steps },
    { type: 'Kết quả mong đợi', description: expected },
    { type: 'Dữ liệu', description: 'MySQL QA, Microsoft Edge và SMTP cục bộ khi áp dụng' },
  ] }, check);
}

async function snap(page, info, name) {
  await mkdir(join(evidenceRoot, 'retest'), { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  const artwork = page.locator('.login-art');
  if (await artwork.count()) {
    await artwork.evaluate(async element => {
      const background = getComputedStyle(element, '::before').backgroundImage;
      const url = /^url\(["']?(.*?)["']?\)$/.exec(background)?.[1];
      if (url) {
        const image = new Image();
        image.src = url;
        await image.decode();
      }
    });
  }
  await page.screenshot({ path: join(evidenceRoot, 'retest', name + '.png'), animations: 'disabled' });
  info.annotations.push({ type: 'Ảnh giao diện', description: 'retest/' + name + '.png' });
}

async function createMember(admin, sendActivation) {
  const email = 'qa-auth-' + randomBytes(5).toString('hex') + '@example.test';
  const { id } = await signIn(admin, 'ADMIN');
  const member = await data(await api(admin, 'GET', '/users/' + id));
  if (sendActivation) {
    const setting = {
      provider: 'CUSTOM', host: '127.0.0.1', port: 2525, secureType: 'NONE',
      username: 'qa-smtp', password: 'qa-loopback-only', fromEmail: 'support@example.test', fromName: 'Trạm Hỗ Trợ QA',
    };
    const configured = await api(admin, 'PUT', '/settings/email', setting);
    expect([200, 204]).toContain(configured.status());
    for (const rule of ['ACTIVATION', 'PASSWORD']) {
      expect((await api(admin, 'PUT', '/settings/email/rules/' + rule, { enabled: true })).status()).toBe(204);
    }
  }
  return data(await api(admin, 'POST', '/users', {
    fullName: 'Kiểm thử vòng đời tài khoản', email, role: 'USER', unitId: member.unitId,
    ...(sendActivation ? { sendActivation: true } : {}),
  }), 201);
}

async function temporaryMail(email) {
  if (!/^qa-auth-[a-f0-9]+@example\.test$/.test(email)) throw new Error('Invalid test mailbox');
  let content = '';
  await expect.poll(() => {
    content = execFileSync('docker', ['exec', 'tram-ho-tro-qa-backend-1', 'node', '--input-type=module', '-e',
      "import { readFile, unlink } from 'node:fs/promises'; import { simpleParser } from 'mailparser'; const path='/tmp/'+process.argv[1]+'.eml'; try { const mail=await simpleParser(await readFile(path)); await unlink(path); process.stdout.write(mail.text); } catch(e) { if(e.code!=='ENOENT') process.exit(1); }",
      email], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
    return Boolean(content);
  }, { timeout: 12000 }).toBe(true);
  const password = /(?:Mật khẩu tạm thời|Temporary password): ([A-Za-z0-9_-]{10})/.exec(content)?.[1];
  expect(Boolean(password), 'Email có mật khẩu tạm thời').toBe(true);
  return { password, token: /\/activate#token=([a-f0-9]{64})/.exec(content)?.[1] };
}

async function assertForced(page, info, account, password, reason, heading, outfile) {
  await page.goto('/login');
  await page.locator('#login-email').fill(account.email);
  await page.locator('#login-password').fill(password);
  const signedIn = page.waitForResponse(response => response.url().endsWith('/auth/login'));
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  expect((await data(await signedIn)).tempPasswordReason).toBe(reason);
  await expect(page).toHaveURL(/\/complete-password-change$/);
  const blocked = await api(page.request, 'GET', '/tickets');
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  await page.goto('/admin-management');
  await expect(page).toHaveURL(/\/complete-password-change$/);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await snap(page, info, outfile);
  await page.locator('[name=password]').fill(permanent);
  await page.locator('[name=confirmed]').fill(permanent + '!');
  const submit = page.locator('form button[type=submit]');
  await submit.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('[name=confirmed]').fill(permanent);
  const submitted = page.waitForResponse(response => response.url().endsWith('/auth/complete-password-change'));
  await submit.click();
  expect((await data(await submitted)).mustChangePassword).toBe(false);
  await expect(page).not.toHaveURL(/\/complete-password-change$/);
  expect((await api(page.request, 'GET', '/tickets')).status()).toBe(200);
}

test.beforeAll(() => requireIsolatedDatabase());

qa('TC_VAL_11', 'Form báo lỗi khi nhập email sai định dạng', 'Khách',
  'Mở đăng ký, nhập email sai, rời ô email rồi sửa lại.',
  'Thông báo gắn với ô email, nút gửi bị khóa, thông báo hết khi sửa đúng.', async ({ page }, info) => {
    await page.goto('/register');
    const email = page.locator('#register-email');
    await page.locator('#register-name').fill('Kiểm tra định dạng email');
    await page.locator('input[name=password]').fill(permanent);
    await page.locator('input[name=confirmPassword]').fill(permanent);
    await email.fill('khong-co-ten-mien');
    await email.press('Tab');
    const hint = page.locator('#register-email-error');
    await expect(hint).toBeVisible();
    await expect(email).toHaveAttribute('aria-describedby', 'register-email-error');
    await expect(page.locator('form [type=submit]')).toBeDisabled();
    await snap(page, info, 'DEF-02-email-sai-co-giai-thich');
    await email.fill('khach@example.test');
    await expect(hint).toHaveCount(0);
    await expect(page.locator('form [type=submit]')).toBeEnabled();
  });

qa('TC_UI_SPEC_01', 'Chuyên viên chỉ mở chi tiết được sau khi tự nhận', 'ADMIN, TECHNICIAN',
  'Tạo phiếu, chuyển về hàng đợi đơn vị, mở trực tiếp rồi tự nhận và mở lại.',
  'Hàng đợi chỉ trả tóm tắt. Chi tiết và lịch sử trả 404 trước khi nhận. Sau khi tự nhận, chi tiết trả 200.', async ({ request, page }, info) => {
    await signIn(request, 'ADMIN');
    const technician = await signIn(page.request, 'TECHNICIAN');
    const member = await data(await api(request, 'GET', '/users/' + technician.id));
    const categories = await data(await api(request, 'GET', '/categories?isActive=true'));
    const options = await Promise.all(categories.filter(category => category.isActive).map(async category => ({
      category,
      routes: await data(await api(request, 'GET', '/tickets/routing-options?categoryId=' + category.id)),
    })));
    const match = options.find(({ routes }) => routes.units.some(unit => unit.id === member.unitId)
      && routes.technicians.some(agent => agent.id === technician.id));
    expect(Boolean(match), 'Có danh mục thuộc chuyên môn của chuyên viên').toBe(true);
    const ticket = await data(await api(request, 'POST', '/tickets', {
      title: 'Kiểm tra quyền mở phiếu hàng đợi ' + Date.now(),
      description: 'Máy trạm gặp lỗi và chờ phòng kỹ thuật tiếp nhận.',
      categoryId: match.category.id,
    }), 201);
    const path = '/tickets/' + ticket.id;
    const routed = await data(await api(request, 'PUT', path + '/routing', {
      version: ticket.version, unitId: member.unitId, assigneeId: null, note: 'Gửi về hàng đợi đơn vị.',
    }));
    const queue = await data(await api(page.request, 'GET', '/tickets?work=1&deskScope=queue&search=' + encodeURIComponent(ticket.title)));
    const item = queue.find(row => row.id === ticket.id);
    expect(item?.description).toBe('');
    expect(item.history).toEqual([]);
    expect((await api(page.request, 'GET', path)).status()).toBe(404);
    expect((await api(page.request, 'GET', path + '/history')).status()).toBe(404);
    await page.goto('/admin-management' + path + '/view');
    await expect(page.locator('#title')).toBeHidden();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await snap(page, info, 'DEF-01-chan-mo-phieu-khi-chua-nhan');
    await data(await api(page.request, 'PUT', path + '/claim', { version: routed.version }));
    expect((await data(await api(page.request, 'GET', path))).assigneeId).toBe(technician.id);
  });

qa('TC_AUTH_ACT_01', 'Kích hoạt qua email và đổi mật khẩu lần đầu', 'ADMIN, USER',
  'Gửi thư SMTP, thử đăng nhập trước kích hoạt, xác nhận từ link, đăng nhập tạm, thử mở nghiệp vụ và đổi mật khẩu.',
  'Token dùng một lần. Mật khẩu tạm chỉ mở form bắt buộc và hết dùng sau khi đổi.',
  async ({ request, page }, info) => {
    const account = await createMember(request, true);
    expect(account.status).toBe('PENDING_ACTIVATION');
    expect(account.activationDelivery).toBe('SENT');
    const { token, password } = await temporaryMail(account.email);
    expect(Boolean(token), 'Email có liên kết xác nhận').toBe(true);
    expect((await api(page.request, 'POST', '/auth/login', { identifier: account.email, password })).status()).toBe(401);
    await page.goto('/activate#token=' + token + '&temporary=1');
    const activate = page.getByRole('button', { name: /kích hoạt/i });
    await expect(activate).toBeVisible();
    await snap(page, info, 'ACT-01-xac-nhan-kich-hoat');
    const submitted = page.waitForResponse(response => response.url().endsWith('/auth/activate'));
    await activate.click();
    expect((await submitted).status()).toBe(204);
    await expect(page).toHaveURL(/\/login/);
    expect((await api(page.request, 'POST', '/auth/activate', { token })).status()).toBe(422);
    await assertForced(page, info, account, password, 'ACTIVATION',
      'Thiết lập mật khẩu mới lần đầu', 'ACT-02-thiet-lap-mat-khau-lan-dau');
    expect((await api(page.request, 'POST', '/auth/login', { identifier: account.email, password })).status()).toBe(401);
  });

qa('TC_AUTH_PWD_01', 'Quên mật khẩu qua SMTP và thay mật khẩu tạm', 'USER',
  'Gửi yêu cầu quên mật khẩu, đọc thư, thử mật khẩu cũ, đăng nhập tạm rồi đổi.',
  'Mật khẩu cũ bị thu hồi, quyền nghiệp vụ bị khóa cho tới khi chọn mật khẩu mới.',
  async ({ request, page }, info) => {
    const account = await createMember(request, false);
    const fragment = new URL(account.invitation.path, baseURL).hash.slice(1);
    const oldPassword = 'Old!ReleasePassword82';
    expect((await api(page.request, 'POST', '/auth/activate', {
      token: new URLSearchParams(fragment).get('token'), password: oldPassword,
    })).status()).toBe(204);
    await page.goto('/forgot-password');
    await page.locator('[name=email]').fill(account.email);
    const sent = page.waitForResponse(response => response.url().endsWith('/auth/forgot-password'));
    await page.locator('form [type=submit]').click();
    expect((await sent).status()).toBe(202);
    await expect(page.getByRole('status')).toBeVisible();
    await snap(page, info, 'PWD-01-gui-yeu-cau-khoi-phuc');
    const { password } = await temporaryMail(account.email);
    expect((await api(page.request, 'POST', '/auth/login', { identifier: account.email, password: oldPassword })).status()).toBe(401);
    await assertForced(page, info, account, password, 'RECOVERY',
      'Đặt lại mật khẩu mới', 'PWD-02-bat-buoc-dat-lai-mat-khau');
  });

qa('TC_MON_01', 'Admin theo dõi API và nhật ký thực qua SSE', 'ADMIN, TECHNICIAN',
  'Kiểm tra phân quyền, tạo request thành công/lỗi, lọc, tạm dừng và xóa nhật ký.',
  'Chuyên viên nhận 403. Admin thấy dữ liệu trực tiếp và terminal đổi màu theo chế độ.',
  async ({ request, page }, info) => {
    await signIn(request, 'TECHNICIAN');
    expect((await api(request, 'GET', '/system-monitor/stream')).status()).toBe(403);
    await signIn(page.request, 'ADMIN');
    await page.addInitScript(() => {
      const NativeEventSource = window.EventSource;
      window.EventSource = class extends NativeEventSource {
        close() {
          if (this.url.endsWith('/system-monitor/stream')) window.monitorStreamClosed = true;
          super.close();
        }
      };
    });
    await page.goto('/admin-management/system-monitor');
    const terminal = page.locator('.runtime-terminal');
    await expect(terminal).toBeVisible();
    const marker = 'qa-string-not-in-monitor';
    expect((await api(page.request, 'GET', '/categories?query=' + marker)).status()).toBe(200);
    expect((await api(page.request, 'GET', '/tickets/2147483600?query=' + marker)).status()).toBe(404);
    await expect(terminal.getByText('GET /api/v1/categories', { exact: true }).first()).toBeVisible();
    await expect(terminal.getByText('GET /api/v1/tickets/:id', { exact: true }).first()).toBeVisible();
    await expect(terminal).not.toContainText(marker);
    await expect(terminal).toHaveCSS('background-color', 'rgb(24, 24, 27)');
    await snap(page, info, 'MON-01-giam-sat-navy-sang');
    await terminal.scrollIntoViewIfNeeded();
    await snap(page, info, 'MON-03-terminal-che-do-sang');
    await terminal.getByRole('button', { name: 'WARN', exact: true }).click();
    await expect(terminal.locator('.terminal-line [data-level="SUCCESS"]')).toHaveCount(0);
    await terminal.getByRole('button', { name: /tạm dừng/i }).click();
    await expect(terminal.getByRole('button', { name: /tiếp tục/i })).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await expect(terminal).toHaveCSS('background-color', 'rgb(1, 36, 86)');
    await snap(page, info, 'MON-02-terminal-che-do-toi');
    await terminal.getByRole('button', { name: /xóa/i }).click();
    await expect(terminal.locator('.terminal-line')).toHaveCount(0);
    await page.locator('a[href="/admin-management/tickets"]').first().click();
    await expect(terminal).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.monitorStreamClosed)).toBe(true);
  });

qa('TC_THEME_01', 'Thương hiệu Navy mặc định và favicon mới', 'Khách',
  'Mở đăng nhập trong phiên mới, kiểm tra màu và tải icon SVG, ICO.',
  'Màu Navy có mã #1E3A8A, hai tệp icon tải được.', async ({ page }) => {
    await page.goto('/login');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-palette', 'navy');
    expect(await root.evaluate(element => getComputedStyle(element).getPropertyValue('--accent-light').trim())).toBe('#1e3a8a');
    for (const icon of ['favicon.svg', 'favicon.ico']) {
      expect((await page.request.get('/' + icon)).status()).toBe(200);
    }
    await page.evaluate(() => localStorage.setItem('helpdesk.palette', 'rose'));
    await page.reload();
    await expect(root).toHaveAttribute('data-palette', 'rose');
  });
