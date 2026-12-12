import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const baseURL = new URL(process.env.QA_PRODUCTION_URL ?? 'https://localhost');
assert.equal(baseURL.protocol, 'https:');
const { QA_ADMIN_LOGIN, QA_ADMIN_PASSWORD, QA_TLS_CERT } = process.env;
if (!QA_ADMIN_LOGIN || !QA_ADMIN_PASSWORD) throw new Error('Thiếu tài khoản quản trị QA.');
const args = [];
if (QA_TLS_CERT) {
  const { publicKey } = new X509Certificate(await readFile(QA_TLS_CERT));
  const spki = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  args.push('--ignore-certificate-errors-spki-list=' + spki);
}
const browser = await chromium.launch({ channel: process.env.QA_BROWSER ?? 'msedge', args });
try {
  const context = await browser.newContext({ baseURL: baseURL.origin });
  const page = await context.newPage();
  const browserErrors = [];
  const insecureRequests = [];
  const failedResponses = [];
  page.on('console', message => {
    if (/mixed content|blocked by cors/i.test(message.text())) browserErrors.push(message.text());
  });
  page.on('pageerror', error => browserErrors.push(error.message));
  page.on('request', request => {
    if (/^(http|ws):/.test(request.url())) insecureRequests.push(new URL(request.url()).pathname);
  });
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().includes('/api/v1/auth/')) {
      failedResponses.push([response.status(), new URL(response.url()).pathname]);
    }
  });

  const loginPage = await page.goto('/admin-management/system-monitor');
  assert.equal(loginPage.status(), 200);
  await page.locator('#login-email').waitFor();
  assert.equal(new URL(page.url()).pathname, '/login');
  assert.equal(await page.locator('html').evaluate(element => element.lang), 'vi');
  assert.match(await page.locator('#login-title').textContent(), /Đăng nhập/);
  assert.equal(await page.locator('link[href$="management-surfaces.css"]').count(), 0);
  await page.evaluate(() => localStorage.setItem('tram-meo.language', 'en'));
  await page.reload();
  await expect(page.locator('#login-title')).toHaveText(/Sign in/i);

  const loadedStyles = page.waitForResponse(response => response.url().endsWith('/management-surfaces.css'));
  const stream = page.waitForResponse(response => response.url().endsWith('/system-monitor/stream'));
  await page.locator('#login-email').fill(QA_ADMIN_LOGIN);
  await page.locator('#login-password').fill(QA_ADMIN_PASSWORD);
  await page.locator('form.login-panel button[type="submit"]').click();
  await page.waitForURL('**/admin-management/system-monitor');
  assert.equal((await loadedStyles).status(), 200);
  assert.equal((await stream).status(), 200);
  await page.locator('.connection.live').waitFor();
  assert.equal(await page.locator('html').evaluate(element => element.lang), 'en');
  await page.locator('app-notification-bell').waitFor({ state: 'attached' });
  const font = await page.locator('.brand-mark .bi-headset').first().evaluate(element =>
    getComputedStyle(element, '::before').fontFamily);
  assert.match(font, /bootstrap-icons/);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('16px bootstrap-icons')), true);
  const cssOrder = await page.locator('head link[rel="stylesheet"]').evaluateAll(links =>
    links.map(link => new URL(link.href).pathname.split('/').at(-1)));
  const portalStyle = cssOrder.indexOf('management-surfaces.css');
  assert.ok(portalStyle > 0 && cssOrder[portalStyle - 1].startsWith('styles-')
    && cssOrder[portalStyle + 1].startsWith('styles-tail-'));

  await page.goto('/admin-management/tickets');
  await page.locator('.route-view table').first().waitFor();
  for (const width of [1440, 1920, 390]) {
    await page.setViewportSize({ width, height: 940 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, 'Bảng phiếu làm tràn trang ở chiều rộng ' + width);
  }
  assert.deepEqual(browserErrors, []);
  assert.deepEqual(insecureRequests, []);
  assert.deepEqual(failedResponses, []);
  console.log(JSON.stringify({ browser: browser.version(), loginLocales: ['vi', 'en'],
    protectedRoute: true, lazyStyles: true, monitorSse: true, notificationBell: true, ticketLayoutWidths: [1440, 1920, 390], insecureRequests: 0, browserErrors: 0 }));
  await page.evaluate(async () => { await fetch('/api/v1/auth/logout', { method: 'POST' }); });
} finally {
  await browser.close();
}
