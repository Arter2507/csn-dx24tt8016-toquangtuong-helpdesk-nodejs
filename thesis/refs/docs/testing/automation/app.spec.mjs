import { test as base, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { accounts, baseURL, evidenceRoot, requireIsolatedDatabase } from './environment.mjs';

const test = base.extend({
  page: async ({ page }, use, info) => {
    const log = [];
    const safePath = url => new URL(url).pathname.replace(/\/[a-f0-9]{32,}/gi, '/[redacted]');
    page.on('pageerror', error => log.push({ type: 'pageerror', name: error.name, message: error.message.split('\n')[0].slice(0, 200) }));
    page.on('console', msg => {
      if (msg.type() === 'error') log.push({ type: 'console', text: msg.text().split('\n')[0].slice(0, 200) });
    });
    page.on('response', res => {
      if (res.url().includes('/api/') || res.status() >= 400) {
        log.push({ type: 'response', method: res.request().method(), path: safePath(res.url()), code: res.status(), requestId: res.headers()['x-request-id'] });
      }
    });
    page.on('requestfailed', request => log.push({
      type: 'network', method: request.method(), path: safePath(request.url()), reason: request.failure()?.errorText,
    }));
    await use(page);
    if (info.status !== info.expectedStatus) {
      const directory = join(evidenceRoot, 'error_logs');
      await mkdir(directory, { recursive: true });
      const filename = join(directory, info.title.split(' | ')[0] + '.json');
      await writeFile(filename, JSON.stringify({ page: safePath(page.url()), events: log }, null, 2));
      await info.attach('Nhật ký console và network', { path: filename, contentType: 'application/json' });
    }
  },
});

const permissions = accounts();
const api = '/api/v1';
const screens = join(evidenceRoot, 'ui_passed');

function qa(id, title, role, steps, expected, check, input = 'Dữ liệu hiện có trong bản sao MySQL') {
  test(id + ' | ' + title, { annotation: [
    { type: 'Vai trò', description: role }, { type: 'Bước thực hiện', description: steps },
    { type: 'Kết quả mong đợi', description: expected }, { type: 'Dữ liệu', description: input },
  ] }, check);
}

async function screenshot(page, filename, info) {
  await mkdir(screens, { recursive: true });
  const file = join(screens, filename + '.png');
  await page.evaluate(() => document.fonts.ready);
  if (filename === '01-dang-nhap') {
    const size = await page.locator('.login-art').evaluate(async element => {
      const imageUrl = getComputedStyle(element, '::before').backgroundImage
        .replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
      const artwork = new Image();
      artwork.src = imageUrl;
      await artwork.decode();
      return artwork.naturalWidth;
    });
    expect(size).toBeGreaterThan(0);
  }
  await page.screenshot({ path: file, animations: 'disabled', fullPage: false });
  info.annotations.push({ type: 'Ảnh giao diện', description: 'ui_passed/' + filename + '.png' });
}

async function login(page, role) {
  const { login, password } = permissions[role];
  test.skip(!login || !password, 'Thiếu tài khoản hiện có cho ' + role);
  await page.goto('/login');
  await expect(page.locator('#login-title')).toContainText('Đăng nhập');
  await page.locator('#login-email').fill(login);
  await page.locator('#login-password').fill(password);
  const loginResponse = page.waitForResponse(res => res.url().endsWith('/auth/login') && res.request().method() === 'POST');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const response = await loginResponse;
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  expect(data.role).toBe(role);
  await expect(page).not.toHaveURL(/\/login(?:[?#]|$)/);
  return data;
}

async function findPage(page, path, heading) {
  await page.goto(path);
  await expect(page).toHaveURL(url => url.pathname === path.split('?')[0]);
  await expect(page.getByRole('heading', { level: 1, name: heading }).first()).toBeVisible();
}

async function request(page, method, path, data) {
  return page.request.fetch(api + path, { method, data, headers: { Origin: baseURL } });
}

qa('TC_UI_AUTH_01', 'Khách được đưa về đăng nhập', 'Khách', 'Mở FAQ khi chưa có phiên. Quan sát điều hướng và tiêu đề.', 'Về màn hình đăng nhập và không hiện kho nội bộ.', async ({ page }, info) => {
  await page.goto('/help-center/faq');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('#login-title')).toContainText('Đăng nhập');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toHaveCount(0);
  await screenshot(page, '01-dang-nhap', info);
});

qa('TC_UI_AUTH_02', 'Mật khẩu sai hiện trạng thái lỗi', 'Khách', 'Điền tên đăng nhập hiện có và mật khẩu sai, nhấn Đăng nhập.', 'API trả 401, trang hiển thị thông báo và giữ form đăng nhập.', async ({ page }, info) => {
  const { login: username } = permissions.USER;
  test.skip(!username, 'Thiếu tài khoản nhân viên hiện có');
  await page.goto('/login');
  await page.locator('#login-email').fill(username);
  await page.locator('#login-password').fill('qa-invalid-password');
  const result = page.waitForResponse(response => response.url().endsWith('/auth/login'));
  await page.locator('button[type=submit]').click();
  expect((await result).status()).toBe(401);
  await expect(page.locator('.notice.error, [role=alert]').first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  const directory = join(evidenceRoot, 'validation');
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, 'tu-choi-mat-khau-sai.png'), animations: 'disabled' });
  info.annotations.push({ type: 'Bằng chứng', description: 'validation/tu-choi-mat-khau-sai.png' });
}, 'Tên đăng nhập nhân viên và một mật khẩu cố tình sai');

qa('TC_UI_AUTH_03', 'Nút xem mật khẩu hoạt động độc lập', 'Khách', 'Mở đăng nhập, điền mật khẩu kiểm thử, bật và tắt nút mắt.', 'Input chuyển password → text → password, giữ nguyên giá trị.', async ({ page }) => {
  await page.goto('/login');
  const input = page.locator('#login-password');
  const toggle = page.locator('app-password-field button');
  await input.fill('password-for-ui-only');
  await expect(input).toHaveAttribute('type', 'password');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(input).toHaveValue('password-for-ui-only');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'password');
}, 'Chuỗi kiểm thử chỉ điền trong form, không gửi API');

for (const [index, role, heading, name] of [
  [4, 'ADMIN', /tổng quan|xin chào|dashboard/i, '02-dashboard-quan-tri'],
  [5, 'DISPATCHER', /điều phối/i, '03-dashboard-dieu-phoi'],
  [6, 'TECHNICIAN', /tổng quan cá nhân/i, '04-dashboard-ky-thuat'],
  [7, 'USER', /bạn cần hỗ trợ/i, '05-trang-chu-help-center'],
]) {
  qa('TC_UI_AUTH_0' + index, 'Đăng nhập và mở không gian theo vai trò', role, 'Đăng nhập qua form. Mở trang mặc định và kiểm tra tiêu đề.', 'Máy chủ xác nhận vai trò và giao diện mở đúng không gian.', async ({ page }, info) => {
    const current = await login(page, role);
    info.annotations.push({ type: 'Tài khoản', description: current.fullName });
    if (role !== 'USER') await page.goto('/admin-management');
    await expect(page.getByRole('heading', { name: heading, level: 1 }).first()).toBeVisible();
    if (role === 'USER') await expect(page).not.toHaveURL(/admin-management/);
    await screenshot(page, name, info);
  }, 'Tài khoản hiện có của vai trò ' + role);
}

qa('TC_UI_RBAC_01', 'Nhân viên không vào danh sách nhân sự', 'USER', 'Đăng nhập, mở trực tiếp đường dẫn quản trị nhân sự và xác nhận API.', 'Không hiện trang nhân sự. API trả 403.', async ({ page }) => {
  await login(page, 'USER');
  await page.goto('/admin-management/users');
  await expect(page).not.toHaveURL(/\/admin-management\/users$/);
  expect((await request(page, 'GET', '/users')).status()).toBe(403);
});

qa('TC_UI_RBAC_02', 'Chuyên viên không vào màn hình cấu hình SMTP', 'TECHNICIAN', 'Mở trực tiếp trang SMTP sau khi đăng nhập chuyên viên.', 'Không hiện cấu hình SMTP. API trả 403.', async ({ page }) => {
  await login(page, 'TECHNICIAN');
  await page.goto('/admin-management/settings/email');
  await expect(page).not.toHaveURL(/\/admin-management\/settings\/email$/);
  expect((await request(page, 'GET', '/settings/email')).status()).toBe(403);
});

qa('TC_UI_AUTH_08', 'Đăng xuất từ menu tài khoản', 'USER', 'Mở menu tài khoản, bấm Đăng xuất, thử vào lại trang chủ.', 'Trang chuyển về đăng nhập, phiên cũ trả 401.', async ({ page }) => {
  await login(page, 'USER');
  const accountMenu = page.locator('header details summary').filter({ has: page.locator('.bi-chevron-down') }).last();
  if (await accountMenu.count()) await accountMenu.click();
  else await page.locator('header details summary').last().click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await request(page, 'GET', '/auth/me')).status()).toBe(401);
});

for (const [id, path, heading, screenshotName, endpointExpected] of [
  ['TC_UI_VIEW_01', '/admin-management/tickets', /yêu cầu hỗ trợ/i, '06-danh-sach-phieu', '/tickets'],
  ['TC_UI_VIEW_02', '/admin-management/tickets?view=folders', /yêu cầu hỗ trợ|thư mục phiếu/i, '07-thu-muc-phieu', '/tickets/folders'],
  ['TC_UI_VIEW_03', '/admin-management/tasks', /bàn làm việc|nhiệm vụ/i, '12-bang-dieu-phoi', '/tasks'],
  ['TC_UI_VIEW_04', '/admin-management/users', /^nhân sự$/i, '15-quan-ly-nhan-su', '/users'],
  ['TC_UI_VIEW_05', '/admin-management/settings/organizations', /tổ chức/i, '16-co-cau-to-chuc', '/organizations'],
  ['TC_UI_VIEW_06', '/admin-management/categories/ticket-types', /loại phiếu/i, '17-danh-muc-loai-phieu', '/categories'],
  ['TC_UI_VIEW_07', '/admin-management/categories/roles', /vai trò|phân quyền/i, '18-vai-tro-va-phan-quyen', '/organizations/roles'],
  ['TC_UI_VIEW_08', '/admin-management/settings/email', /^cài đặt$/i, '19-cau-hinh-smtp', '/settings/email'],
  ['TC_UI_VIEW_09', '/admin-management/settings/sla', /sla/i, '20-chinh-sach-sla', '/settings/sla'],
  ['TC_UI_VIEW_10', '/admin-management/reports', /báo cáo/i, '21-bao-cao-va-thong-ke', '/reports/summary'],
  ['TC_UI_VIEW_11', '/admin-management/backup', /sao lưu/i, '22-sao-luu-va-khoi-phuc', '/backups'],
  ['TC_UI_VIEW_12', '/admin-management/bot-scenarios', /kịch bản/i, '23-kich-ban-chatbot', '/bot-scenarios'],
]) {
  qa(id, 'Mở ' + screenshotName.replace(/^\d+-/, '').replaceAll('-', ' '), 'ADMIN', 'Đăng nhập, truy cập ' + path + ' và chờ dữ liệu.', 'Tiêu đề đúng và API ' + endpointExpected + ' trả 200 trước khi chụp.', async ({ page }, info) => {
    await login(page, 'ADMIN');
    const loaded = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === api + endpointExpected && response.request().method() === 'GET' && response.status() === 200;
    }, { timeout: 12_000 });
    await Promise.all([loaded, findPage(page, path, heading)]);
    await screenshot(page, screenshotName, info);
  });
}

qa('TC_UI_VIEW_13', 'Xem chi tiết phiếu có lịch sử chuyển tuyến', 'ADMIN', 'Đọc danh sách phiếu năm 2026, tìm một phiếu có dấu vết chuyển tuyến, mở chi tiết.', 'Giao diện hiển thị chi tiết phiếu thật và phần lịch sử.', async ({ page }, info) => {
  await login(page, 'ADMIN');
  const response = await request(page, 'GET', '/tickets?limit=50');
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  const histories = await Promise.all(data.slice(0, 35).map(async ticket => {
    const history = await request(page, 'GET', '/tickets/' + ticket.id + '/history');
    return { ticket, events: (await history.json()).data ?? [] };
  }));
  const match = histories.find(item => item.events.some(event => event.type === 'ROUTING_CHANGED' && event.newValue?.action === 'transfer'));
  test.skip(!match, 'Bản sao MySQL thiếu phiếu chuyển tuyến trong 35 phiếu gần nhất');
  await page.goto('/admin-management/tickets/' + match.ticket.id + '/view');
  await expect(page.locator('#title')).toHaveValue(match.ticket.title);
  await expect(page.getByRole('region', { name: 'Tiến độ yêu cầu' })).toBeVisible();
  await screenshot(page, '08-chi-tiet-phieu-chuyen-tuyen', info);
});

qcKnowledge('TC_UI_KB_01', 'Tin tức & Hướng dẫn tải lô theo cuộn', 'guides', 'BLOG', '.public-article-card', 6, '09-tin-tuc-va-huong-dan');
qcKnowledge('TC_UI_KB_02', 'FAQ tải lô theo cuộn', 'faq', 'FAQ', 'app-help-articles .faq-link', 8, '10-cau-hoi-thuong-gap');
function qcKnowledge(id, title, route, type, selector, batch, file) {
  qa(id, title, 'USER', 'Mở kho nội bộ, đổi số mục sang 25, cuộn đến điểm tải tiếp.', 'API gửi lô đầu và bắt đầu lô tiếp theo ở đúng offset. Bố cục giữ số cột chuẩn.', async ({ page }, info) => {
    await login(page, 'USER');
    await page.goto('/help-center/' + route);
    const rows = page.locator(selector);
    await expect(rows.first()).toBeVisible();
    await screenshot(page, file, info);
    const size = page.locator('.knowledge-pagination select');
    const batchAt = offset => page.waitForResponse(res => {
      const url = new URL(res.url());
      return url.pathname === api + '/knowledge' && url.searchParams.get('type') === type
        && url.searchParams.get('page_size') === '25' && Number(url.searchParams.get('batch_offset') ?? 0) === offset;
    }, { timeout: 10000 });
    const first = batchAt(0);
    const trigger = page.locator('.knowledge-pagination .field-trigger').last();
    if (await trigger.count()) {
      await trigger.click();
      await page.getByRole('button', { name: '25', exact: true }).click();
    } else await size.selectOption({ label: '25' });
    expect((await (await first).json()).data).toHaveLength(batch);
    await expect(rows).toHaveCount(batch);
    const next = batchAt(batch);
    await page.locator('.knowledge-feed-end').scrollIntoViewIfNeeded();
    expect((await (await next).json()).data).toHaveLength(batch);
    await expect(rows).toHaveCount(2 * batch);
  }, 'Dataset FAQ/Tin tức hiện có, 25 mục mỗi trang');
}

qa('TC_UI_TKT_01', 'Phiếu trống không được gửi', 'USER', 'Mở form gửi yêu cầu, nhấn Gửi yêu cầu khi chưa nhập dữ liệu.', 'Form chỉ ra trường bắt buộc và không phát POST tạo phiếu.', async ({ page }) => {
  await login(page, 'USER');
  await page.goto('/help-center/tickets/new');
  await expect(page.locator('#title')).toBeVisible();
  const posts = [];
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/tickets')) posts.push(r); });
  await page.locator('form button[type=submit]').first().click();
  await expect(page.locator('#title')).toHaveAttribute('aria-invalid', 'true');
  expect(posts).toHaveLength(0);
});

qa('TC_UI_TKT_02', 'Tạo phiếu bằng form và lưu dữ liệu', 'USER', 'Chọn loại phần cứng, nhập tiêu đề và mô tả, gửi yêu cầu, mở lại chi tiết.', 'API trả 201, đúng người gửi và mã HW. Chi tiết tải lại hiển thị tiêu đề.', async ({ page }, info) => {
  requireIsolatedDatabase();
  const actor = await login(page, 'USER');
  await page.goto('/help-center/tickets/new');
  const title = 'QA UI · Máy in kẹt giấy ' + Date.now().toString(36);
  await page.locator('#title').fill(title);
  await page.locator('#description').fill('Giấy bị kẹt trong khay số hai sau khi in tài liệu nội bộ.');
  const select = page.locator('#categoryId');
  const field = select.locator('..').locator('.field-trigger');
  if (await field.count()) {
    await field.click();
    await page.locator('.custom-select-panel:popover-open').getByRole('button', { name: /phần cứng/i }).first().click();
  } else {
    const value = await select.getByRole('option', { name: /phần cứng/i }).first().getAttribute('value');
    await select.selectOption(value);
  }
  await screenshot(page, '11-form-tao-phieu', info);
  const result = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/tickets'));
  await page.locator('form button[type=submit]').first().click();
  const response = await result;
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  expect(data.requesterId).toBe(actor.id);
  expect(data.code).toMatch(/^HW-\d{4,}$/);
  const detail = await request(page, 'GET', '/tickets/' + data.id);
  expect((await detail.json()).data.title).toBe(title);
}, 'Tiêu đề QA UI, loại Phần cứng, mô tả lỗi máy in');

qa('TC_UI_TASK_01', 'Tạo, hoàn thành và xóa nhiệm vụ trên giao diện', 'TECHNICIAN', 'Mở bàn làm việc, tạo nhiệm vụ có tiêu đề, chuyển qua Danh sách, tích hoàn thành rồi xóa với xác nhận.', 'Tạo trả 201, cập nhật trả 200, xóa trả 204 và nhiệm vụ biến mất khỏi danh sách.', async ({ page }, info) => {
  requireIsolatedDatabase();
  await login(page, 'TECHNICIAN');
  await page.goto('/admin-management/tasks');
  await page.getByRole('button', { name: 'Tạo nhiệm vụ', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const title = 'QA UI · Kiểm tra nhóm ' + Date.now().toString(36);
  await dialog.locator('input[name=title]').fill(title);
  await dialog.locator('textarea[name=description]').fill('Đối chiếu thông tin thiết bị với người gửi.');
  const create = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/tasks'));
  await dialog.locator('button[type=submit]').click();
  const response = await create;
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toBeVisible();
  const update = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/tasks/' + data.id));
  await row.getByRole('checkbox').check();
  expect((await update).status()).toBe(200);
  await expect(row.getByRole('checkbox')).toBeChecked();
  await screenshot(page, '13-danh-sach-nhiem-vu', info);
  await page.getByRole('button', { name: 'Lịch', exact: true }).click();
  await screenshot(page, '14-lich-nhiem-vu', info);
  await page.getByRole('button', { name: 'Danh sách', exact: true }).click();
  await row.getByRole('button', { name: title, exact: true }).click();
  await dialog.getByRole('button', { name: 'Xóa nhiệm vụ', exact: true }).click();
  const archived = page.waitForResponse(res => res.request().method() === 'DELETE' && res.url().endsWith('/tasks/' + data.id));
  await page.getByRole('button', { name: 'Xóa', exact: true }).click();
  expect((await archived).status()).toBe(204);
  await expect(row).toHaveCount(0);
});

qa('TC_UI_HELP_01', 'Mở chat nội bộ từ Help Center', 'USER', 'Đăng nhập và mở cổng Chat trực tiếp. Kiểm tra danh sách hội thoại.', 'Giao diện chat hiện và dữ liệu hội thoại trả 200.', async ({ page }, info) => {
  await login(page, 'USER');
  await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === api + '/live-support' && r.status() === 200, { timeout: 12000 }),
    page.goto('/help-center/live-support'),
  ]);
  await expect(page).toHaveURL(/\/help-center\/live-support/);
  await screenshot(page, '24-chat-ho-tro', info);
});

qa('TC_UI_MOBILE_01', 'Help Center không tràn ngang ở 390 px', 'USER', 'Đổi viewport 390×844, mở Help Center ở chế độ điện thoại.', 'Nội dung sử dụng bề rộng viewport và nút tìm kiếm còn nhìn thấy.', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'USER');
  await expect(page.getByRole('heading', { name: /bạn cần hỗ trợ/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tìm kiếm', exact: true }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await screenshot(page, '25-help-center-dien-thoai', info);
});

qa('TC_UI_AUTH_09', 'Đăng ký chặn mật khẩu dưới tám ký tự', 'Khách', 'Mở trang đăng ký. Điền tên, email và mật khẩu 7 ký tự. Thử gửi.', 'Không tạo tài khoản. Form thông báo mật khẩu tối thiểu tám ký tự.', async ({ page }) => {
  await page.goto('/register');
  const form = page.locator('form');
  await form.locator('input[type=email]').fill('qa-register@example.test');
  await form.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Nhân sự Kiểm thử');
  const passwords = form.locator('input[type=password]');
  for (const field of await passwords.all()) await field.fill('1234567');
  await expect(form.getByRole('button', { name: /đăng ký/i }).first()).toBeDisabled();
});

qa('TC_UI_AUTH_10', 'Đổi mật khẩu kiểm tra xác nhận và mật khẩu hiện tại', 'USER', 'Mở Bảo mật & mật khẩu. Nhập xác nhận không khớp, sau đó sửa xác nhận và gửi mật khẩu hiện tại sai.', 'Lần đầu nút lưu bị khóa. Lần sau API trả 422 và gắn lỗi vào ô mật khẩu hiện tại.', async ({ page }) => {
  await login(page, 'USER');
  await page.goto('/help-center/profile');
  await page.getByRole('tab', { name: 'Bảo mật & mật khẩu' }).click();
  await page.locator('#profile-password-current').fill('Invalid1Password');
  await page.locator('#profile-password-next').fill('Different2Password');
  const confirmation = page.locator('#profile-password-confirmation');
  await confirmation.fill('Nonmatching3Password');
  const submit = page.locator('.profile-security button[type=submit]');
  await expect(submit).toBeDisabled();
  await confirmation.fill('Different2Password');
  const validation = page.waitForResponse(res => res.url().endsWith('/auth/me/password'), { timeout: 12000 });
  await submit.click();
  expect((await validation).status()).toBe(422);
  await expect(page.locator('#profile-password-current')).toHaveAttribute('aria-invalid', 'true');
}, 'Mật khẩu hiện tại cố tình sai, mật khẩu mới có độ dài và độ phức tạp phù hợp');

qa('TC_UI_MEMBER_01', 'Nhân sự tìm trực tiếp không cần Enter', 'ADMIN', 'Mở Nhân sự, lấy tên một người đang hiển thị, gõ tên vào ô tìm kiếm và quan sát phản hồi.', 'API nhận điều kiện tìm đã nhập, còn dòng phù hợp trước khi Enter.', async ({ page }) => {
  await login(page, 'ADMIN');
  await page.goto('/admin-management/users');
  const rows = page.locator('tbody tr[data-row-id]');
  await expect(rows.first()).toBeVisible();
  const name = await rows.first().locator('.iam-person > span').evaluate(el => el.firstChild.textContent.trim());
  const search = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname === api + '/users' && (url.searchParams.get('search') === name || url.searchParams.get('q') === name);
  }, { timeout: 12000 });
  await page.locator('#member-search').fill(name);
  expect((await search).status()).toBe(200);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(name);
});

qa('TC_UI_SMTP_01', 'Lưu, xác thực và gửi thư tới SMTP loopback', 'ADMIN', 'Mở Form SMTP. Nhập thông tin loopback, lưu, kiểm tra kết nối và gửi vào hộp thư QA. Kiểm tra nhật ký.', 'Thông tin được lưu, xác thực và gửi thử trả 204; nhật ký có sự kiện TEST/SENT.', async ({ page }, info) => {
  test.skip(process.env.QA_SMTP_LOOPBACK !== '1', 'Chưa khởi động SMTP loopback trong container QA');
  requireIsolatedDatabase();
  await login(page, 'ADMIN');
  await page.goto('/admin-management/settings/email');
  const editor = page.locator('.smtp-page').getByRole('button', { name: /thiết lập máy chủ mail|^sửa$/i }).first();
  await editor.click();
  const dialog = page.getByRole('dialog');
  const provider = dialog.locator('select[name=provider]').locator('..').locator('.field-trigger');
  await provider.click();
  await page.locator('.custom-select-panel:popover-open').getByRole('button', { name: /tùy chỉnh|khác|custom/i }).click();
  for (const [name, value] of Object.entries({
    host: '127.0.0.1', port: '2525', username: 'qa-smtp', password: 'qa-loopback-only',
    fromEmail: 'support@example.test', fromName: 'Trạm Hỗ Trợ QA',
  })) await dialog.locator('input[name=' + name + ']').fill(value);
  await dialog.getByRole('radio', { name: 'Không mã hóa', exact: true }).check();
  const save = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/settings/email'));
  await dialog.locator('button[form=smtp-form]').click();
  expect((await save).status()).toBe(204);
  await expect(dialog).toBeHidden();
  const verifyButton = page.getByRole('button', { name: 'Kiểm tra kết nối', exact: true });
  await expect(verifyButton).toBeEnabled();
  const verify = page.waitForResponse(r => r.url().endsWith('/settings/email/verify'));
  await verifyButton.click();
  expect((await verify).status()).toBe(204);
  await page.getByRole('textbox', { name: 'Email người nhận', exact: true }).fill('qa-smtp-check@example.test');
  const testMail = page.waitForResponse(r => r.url().endsWith('/settings/email/test'));
  await page.getByRole('button', { name: 'Gửi email kiểm thử', exact: true }).click();
  expect((await testMail).status()).toBe(204);
  const logs = await request(page, 'GET', '/settings/email/logs?page=1');
  const { data } = await logs.json();
  expect(data.rows.some(row => row.event === 'TEST' && row.status === 'SENT' && row.recipient === 'qa-smtp-check@example.test')).toBe(true);
  await screenshot(page, '28-smtp-da-xac-thuc', info);
});

qa('TC_UI_KB_03', 'Gợi ý trực tiếp khi tìm Wi-Fi', 'USER', 'Gõ Wi-Fi vào ô tìm kiếm trên Help Center. Bấm bài được gợi ý.', 'Danh sách hiện trước khi gửi form và mở bài phù hợp.', async ({ page }, info) => {
  await login(page, 'USER');
  const search = page.locator('.help-search input[type=search]');
  await search.fill('Wi-Fi');
  const match = page.locator('app-help-search-suggestions li a').first();
  await expect(match).toBeVisible();
  await screenshot(page, '26-goi-y-tim-kiem', info);
  const href = await match.getAttribute('href');
  await match.click();
  await expect(page).toHaveURL(url => url.pathname === href);
}, 'Từ khóa Wi-Fi trong dữ liệu MySQL hiện có');

qa('TC_UI_KB_04', 'Khung lọc FAQ vừa màn hình 320 px', 'USER', 'Mở FAQ ở độ rộng 320 px, đo chiều rộng của nội dung và khung lọc.', 'Hai bộ lọc nằm cùng hàng và không thoát khung chủ.', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await login(page, 'USER');
  await page.goto('/help-center/faq');
  const filters = page.locator('.faq-results-filters .field-trigger');
  await expect(filters).toHaveCount(2);
  const [first, second] = await filters.evaluateAll(controls => controls.map(element => element.getBoundingClientRect().toJSON()));
  expect(first.top).toBe(second.top);
  expect(second.right).toBeLessThanOrEqual(320);
});

qa('TC_UI_MOBILE_02', 'Mở công cụ hỗ trợ bằng bàn phím trên mobile', 'USER', 'Mở Help Center 390×844, focus tìm kiếm và phát hiện nút gửi bằng phím Tab.', 'Focus chuyển sang nút Tìm kiếm còn hiển thị.', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'USER');
  await page.locator('.help-search input').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.help-search button[type=submit]')).toBeFocused();
});

qa('TC_UI_Flow_01', 'Vòng đời phiếu qua ba phiên đăng nhập thật', 'USER → DISPATCHER → TECHNICIAN → USER',
  'Đăng nhập bằng ba context độc lập. Tạo phiếu và điều phối qua API, gửi phản hồi bằng form kỹ thuật. Nghiệm thu, đánh giá và kiểm tra lịch sử.',
  'Thông báo đến kỹ thuật, phản hồi công khai hiển thị và đánh giá chỉ thực hiện một lần.',
  async ({ browser, page }, info) => {
    requireIsolatedDatabase();
    test.setTimeout(100_000);
    const user = await login(page, 'USER');
    const dispatch = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const technical = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    try {
      const coordinatorPage = await dispatch.newPage();
      const techPage = await technical.newPage();
      await login(coordinatorPage, 'DISPATCHER');
      const technician = await login(techPage, 'TECHNICIAN');
      async function data(actor, method, path, payload, code = 200) {
        const res = await request(actor, method, path, payload);
        expect(res.status(), method + ' ' + path).toBe(code);
        return (await res.json()).data;
      }
      const categories = await data(page, 'GET', '/categories?isActive=true');
      const choices = await Promise.all(categories.filter(category => category.isActive).map(async category => ({
        category,
        technicians: await data(coordinatorPage, 'GET', '/tickets/technicians?categoryId=' + category.id),
      })));
      const qualified = choices.find(choice => choice.technicians.some(agent => agent.id === technician.id));
      test.skip(!qualified, 'Kỹ thuật viên đại diện chưa được gán chuyên môn ở danh mục nào');
      const ticket = await data(page, 'POST', '/tickets', {
        title: 'QA UI · Thiết bị không hoàn tất công việc ' + Date.now().toString(36),
        description: 'Người dùng đã khởi động lại nhưng lỗi vẫn xảy ra. Cần đội hỗ trợ kiểm tra.',
        categoryId: qualified.category.id,
      }, 201);
      expect(ticket.requesterId).toBe(user.id);
      const path = '/tickets/' + ticket.id;
      const currentAssignment = await data(coordinatorPage, 'GET', path);
      const assigned = currentAssignment.assigneeId === technician.id ? currentAssignment :
        await data(coordinatorPage, 'PUT', path + '/assignee', { assigneeId: technician.id, version: currentAssignment.version });
      expect(assigned.assigneeId).toBe(technician.id);
      await expect.poll(async () => {
        const inbox = await data(techPage, 'GET', '/notifications');
        return inbox.some(n => n.ticketId === ticket.id && n.type === 'ASSIGNEE_CHANGED');
      }).toBe(true);
      await data(techPage, 'POST', path + '/transitions', { version: assigned.version, toStatus: 'IN_PROGRESS' });
      await techPage.goto('/admin-management' + path + '/view');
      const comment = techPage.locator('#ticket-comment');
      const text = 'Đã xác định hiện tượng và hướng dẫn người gửi kiểm tra lại.';
      await comment.fill(text);
      const reply = techPage.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith(path + '/comments'));
      await comment.locator('..').getByRole('button', { name: /gửi/i }).last().click();
      expect((await reply).status()).toBe(201);
      const current = await data(techPage, 'GET', path);
      const resolved = await data(techPage, 'POST', path + '/transitions', {
        version: current.version, toStatus: 'RESOLVED', resolutionCode: 'CONFIGURED',
        cause: 'Sai thiết lập', note: 'Đã chỉnh cấu hình và xác nhận thiết bị hoạt động.',
      });
      expect(Date.parse(resolved.chatExpiresAt)).toBeGreaterThan(Date.now());
      const closed = await data(page, 'POST', path + '/transitions', {
        version: resolved.version, toStatus: 'CLOSED', note: 'Đã kiểm tra và xác nhận xử lý thành công.',
      });
      expect(closed.status).toBe('CLOSED');
      await data(page, 'POST', path + '/feedback', { helpful: true, rating: 5 });
      expect((await request(page, 'POST', path + '/feedback', { helpful: true, rating: 5 })).status()).toBe(409);
      await page.goto('/help-center' + path + '/view');
      await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
      await screenshot(page, '27-trao-doi-va-nghiem-thu-phieu', info);
    } finally {
      await technical.close();
      await dispatch.close();
    }
  }, 'Nhân viên, Điều phối, Kỹ thuật có sẵn; phiếu và đánh giá mới trên bản sao QA');

qa('TC_UAT_EXT_01', 'Gửi thư qua nhà cung cấp SMTP bên ngoài', 'ADMIN', 'Cấu hình nhà cung cấp và xác nhận địa chỉ kiểm thử nhận thư.', 'Thư tới hộp thư của nhà cung cấp với đúng mẫu và người nhận.', async () => {
  test.skip(true, 'Cần máy chủ SMTP của đơn vị và hộp thư nhận do người dùng chỉ định. Kiểm thử tích hợp đã chạy luồng SMTP TCP nội bộ.');
}, 'Tài khoản SMTP và hộp thư nhận dành riêng cho UAT');

qa('TC_UI_SPEC_01', 'Đối chiếu phạm vi xem phiếu với đặc tả SRS', 'ADMIN → TECHNICIAN',
  'Lấy phòng ban của chuyên viên. Tạo phiếu đúng chuyên môn, định tuyến về phòng ban và để trống người xử lý. Mở phiếu bằng phiên chuyên viên.',
  'Theo mục RBAC trong SRS, chuyên viên chỉ xem phiếu được giao hoặc do chính mình gửi. Ca này dự kiến API 404 và giao diện không hiện nội dung.',
  async ({ browser, page }, info) => {
    requireIsolatedDatabase();
    test.setTimeout(80_000);
    await login(page, 'ADMIN');
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    try {
      const techPage = await context.newPage();
      const technician = await login(techPage, 'TECHNICIAN');
      const member = (await (await request(page, 'GET', '/users/' + technician.id)).json()).data;
      test.skip(!member?.unitId, 'Chuyên viên không có phòng ban trong dữ liệu QA');
      const categories = (await (await request(page, 'GET', '/categories?isActive=true')).json()).data;
      const paths = await Promise.all(categories.filter(category => category.isActive).map(async category => ({
        category,
        options: (await (await request(page, 'GET', '/tickets/routing-options?categoryId=' + category.id)).json()).data,
      })));
      const eligible = paths.find(({ options }) => options.units.some(unit => unit.id === member.unitId)
        && options.technicians.some(agent => agent.id === technician.id));
      test.skip(!eligible, 'Phòng ban và chuyên viên không có danh mục kỹ thuật chung');
      const created = await request(page, 'POST', '/tickets', {
        title: 'QA · Đối chiếu quyền xem hàng đợi ' + Date.now().toString(36),
        description: 'Máy trạm gặp lỗi và chờ phòng kỹ thuật tiếp nhận.',
        categoryId: eligible.category.id,
      });
      expect(created.status()).toBe(201);
      const { data: ticket } = await created.json();
      const path = '/tickets/' + ticket.id;
      const route = await request(page, 'PUT', path + '/routing', {
        version: ticket.version, unitId: member.unitId, assigneeId: null, note: 'Gửi về hàng đợi đơn vị QA.',
      });
      expect(route.status()).toBe(200);
      const response = await request(techPage, 'GET', path);
      let visible = false;
      if (response.ok()) {
        const { data } = await response.json();
        expect(data.assigneeId).toBe(null);
        expect(data.requesterId).not.toBe(technician.id);
        await techPage.goto('/admin-management' + path + '/view');
        await expect(techPage.locator('#title')).toHaveValue(ticket.title);
        visible = true;
        const directory = join(evidenceRoot, 'error_logs');
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, 'DEF-01-quyen-xem-hang-doi.json'), JSON.stringify({
          path: api + path, requestId: response.headers()['x-request-id'], expectedBySRS: 404,
          status: response.status(), assigneeId: data.assigneeId, requesterIsTechnician: false,
          handlingUnitId: data.handlingUnitId, viewShowsTitle: visible,
        }, null, 2));
        const defects = join(evidenceRoot, 'defects');
        await mkdir(defects, { recursive: true });
        await techPage.screenshot({ path: join(defects, 'DEF-01-quyen-xem-hang-doi.png'), fullPage: false, animations: 'disabled' });
        info.annotations.push({ type: 'Bằng chứng', description: 'defects/DEF-01-quyen-xem-hang-doi.png' });
      }
      expect({ status: response.status(), visible }, 'Đối chiếu mục quyền TECHNICIAN trong SRS').toEqual({ status: 404, visible: false });
    } finally {
      await context.close();
    }
  }, 'Phiếu do quản trị tạo, chưa có người xử lý và đã chuyển tới hàng đợi của chuyên viên');

qa('TC_UAT_EXT_02', 'Kiểm tra trên điện thoại vật lý', 'USER', 'Mở trang, đăng nhập và gửi phiếu bằng Safari iOS hoặc Chrome Android trên máy thật.', 'Form, tải tệp và danh sách sử dụng được bằng thao tác chạm.', async () => {
  test.skip(true, 'Môi trường này có trình duyệt Edge và viewport điện thoại; chưa có thiết bị vật lý để xác nhận.');
}, 'Điện thoại vật lý có thể truy cập bản triển khai QA');
