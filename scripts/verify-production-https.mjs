import assert from 'node:assert/strict';
import { base, client, loginAdmin, readSse } from './production-qa.mjs';

const http = new URL(process.env.QA_HTTP_ORIGIN ?? 'http://localhost');
const redirect = await fetch(new URL('/login?probe=https', http), { redirect: 'manual', signal: AbortSignal.timeout(8000) });
assert.equal(redirect.status, 308);
assert.equal(redirect.headers.get('location'), new URL('/login?probe=https', base).href);
await redirect.body.cancel();

const html = await fetch(new URL('/admin-management/system-monitor', base), { signal: AbortSignal.timeout(8000) });
assert.equal(html.status, 200);
assert.match(await html.text(), /<app-root>/);
const stylesheet = await fetch(new URL('/management-surfaces.css', base), { signal: AbortSignal.timeout(8000) });
assert.equal(stylesheet.status, 200);
assert.match(stylesheet.headers.get('content-type'), /^text\/css/);
await stylesheet.body.cancel();

await client().request('/system-monitor/stream', { expected: 401 });
await client().request('/auth/login', { method: 'POST', expected: 403, origin: 'https://qa-other.invalid', data: {} });

const { admin, result } = await loginAdmin();
try {
  assert.equal(result.cookies.length, 2);
  for (const cookie of result.cookies) {
    for (const flag of [/;\s*Secure(?:;|$)/i, /;\s*HttpOnly(?:;|$)/i, /;\s*SameSite=Strict(?:;|$)/i]) {
      assert.ok(flag.test(cookie), 'Cookie phiên thiếu một thuộc tính bảo mật.');
    }
  }
  assert.equal((await admin.request('/auth/me')).data.role, 'ADMIN');
  const ids = [];
  const start = performance.now();
  await readSse(await admin.request('/system-monitor/stream', { stream: AbortSignal.timeout(7000) }), frame => {
    assert.ok(Number.isFinite(frame.cursor));
    ids.push(frame.cursor);
    return ids.length < 3;
  });
  assert.equal(ids.length, 3);
  const durationMs = Math.round(performance.now() - start);
  console.log(JSON.stringify({ redirect: redirect.status, spa: html.status, authenticated: true, deniedOtherOrigin: 403,
    secureCookies: true, authorizedSseFrames: ids.length, monitorDurationMs: durationMs }));
  const notice = await admin.request('/notifications/stream', { stream: AbortSignal.timeout(5000) });
  let notification;
  await readSse(notice, frame => {
    notification = frame;
    return false;
  }, String);
  assert.equal(notification, 'refresh');
  console.log('SSE thông báo nhận được bản tin refresh qua HTTPS.');
} finally {
  await admin.logout();
}

if (process.env.QA_WSS_PROBE === '1') {
  const url = new URL('/socket.io/?transport=websocket', base);
  url.protocol = 'wss:';
  const connection = new WebSocket(url);
  try {
    const frame = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Quá thời gian chờ bản tin WSS.')), 5000);
      connection.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Không bắt tay WSS qua Nginx.'));
      }, { once: true });
      connection.addEventListener('message', event => {
        clearTimeout(timer);
        resolve(event.data);
      }, { once: true });
    });
    assert.equal(frame, 'helpdesk-qa-wss');
    console.log('WSS qua Nginx đã bắt tay và nhận bản tin từ upstream QA.');
  } finally {
    connection.close();
  }
}
