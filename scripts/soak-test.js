import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { base, client, loginAdmin, project, qaContainers, readSse } from './production-qa.mjs';

const duration = Number(process.env.QA_SOAK_SECONDS ?? 900);
const concurrency = Number(process.env.QA_SOAK_USERS ?? 8);
if (!Number.isInteger(duration) || duration < 15 || !Number.isInteger(concurrency) || concurrency < 2 || concurrency > 12) {
  throw new Error('QA_SOAK_SECONDS từ 15 và QA_SOAK_USERS từ 2 đến 12.');
}
const names = qaContainers();
const { admin } = await loginAdmin();
const runId = randomBytes(5).toString('hex');
const report = { runId, project, origin: base.origin, durationSeconds: duration, concurrency,
  startedAt: null, endedAt: null, samples: [], api: {}, sse: { connections: 0, frames: 0, maxGapMs: 0 }, errors: [] };
const users = [];
const monitorAbort = new AbortController();
const interrupted = new AbortController();
const delay = ms => wait(ms, null, { signal: interrupted.signal });
let start = 0;
let lastFrame = 0;

async function tracked(label, operation) {
  const stats = report.api[label] ??= { success: 0, errors: 0, totalMs: 0, maxMs: 0 };
  const at = performance.now();
  try {
    const value = await operation();
    stats.success++;
    const elapsed = performance.now() - at;
    stats.totalMs += elapsed;
    stats.maxMs = Math.max(stats.maxMs, elapsed);
    return value;
  } catch (error) {
    stats.errors++;
    if (report.errors.length < 25) {
      const detail = /^[A-Z0-9_]+$/.test(error.cause?.code ?? '') ? ' (' + error.cause.code + ')' : '';
      const now = performance.now();
      report.errors.push({ seconds: Math.round((now - start) / 1000),
        durationMs: Math.round(now - at), operation: label, message: error.message + detail });
    }
  }
}

function monitor(client, controller, ready) {
  return (async () => {
    try {
      const body = await client.request('/system-monitor/stream', { stream: controller.signal });
      report.sse.connections++;
      await readSse(body, () => {
        const now = performance.now();
        if (lastFrame) report.sse.maxGapMs = Math.max(report.sse.maxGapMs, now - lastFrame);
        lastFrame = now;
        report.sse.frames++;
        ready();
      });
      if (!controller.signal.aborted) throw new Error('Luồng giám sát đóng trước khi kết thúc.');
    } catch (error) {
      if (!controller.signal.aborted) {
        report.sse.errors = (report.sse.errors ?? 0) + 1;
        report.errors.push(error.message);
      }
    }
  })();
}

const dockerAsync = (...args) => promisify(execFile)('docker', args, { windowsHide: true, timeout: 20_000 })
  .then(({ stdout }) => stdout.trim());

async function sample(minute) {
  const ids = Object.values(names);
  const [statsText, stateText] = await Promise.all([
    dockerAsync('stats', '--no-stream', '--format', '{{json .}}', ...ids),
    dockerAsync('inspect', '--format', '{{.Id}} {{.State.OOMKilled}} {{.RestartCount}}', ...ids),
  ]);
  const stats = statsText.split('\n').map(line => JSON.parse(line));
  const states = new Map(stateText.split('\n').map(line => {
    const [id, oom, restarts] = line.split(' ');
    return [id, { oomKilled: oom === 'true', restarts: Number(restarts) }];
  }));
  const row = { minute, seconds: Math.round((performance.now() - start) / 1000), containers: {} };
  for (const [service, id] of Object.entries(names)) {
    const value = stats.find(item => item.ID === id || id.startsWith(item.ID));
    if (!value || !states.has(id)) throw new Error('Thiếu số liệu Docker cho ' + service);
    row.containers[service] = { cpuPercent: Number.parseFloat(value.CPUPerc), memory: value.MemUsage,
      memoryPercent: Number.parseFloat(value.MemPerc), ...states.get(id) };
  }
  report.samples.push(row);
  console.log(JSON.stringify(row));
}

async function workload(user, index, categoryId, deadline) {
  let cycle = 0;
  let ticket;
  await delay(index * 140);
  while (!interrupted.signal.aborted && performance.now() < deadline) {
    cycle++;
    if (cycle === 1 || cycle % 12 === 0) {
      const response = await tracked('ticket:create', () => user.request('/tickets', { method: 'POST', expected: 201,
        data: { title: 'Soak ' + runId + ' ' + index + '/' + cycle,
          description: 'Phiếu kiểm thử tải QA cách ly.', categoryId } }));
      ticket = response?.data?.id ?? ticket;
    }
    const q = encodeURIComponent(cycle % 2 ? 'mạng' : 'email');
    await Promise.all([
      tracked('ticket:list', () => user.request('/tickets?pageSize=10')),
      tracked('faq:search', () => user.request('/knowledge?publicOnly=true&type=FAQ&page=1&page_size=10&q=' + q)),
      tracked('news:search', () => user.request('/knowledge?publicOnly=true&type=BLOG&page=1&page_size=10&q=' + q)),
      ...(ticket ? [tracked('ticket:detail', () => user.request('/tickets/' + ticket))] : []),
    ]);
    await delay(1500);
  }
}

let runError;
const streams = [];
const streamControllers = [monitorAbort];
try {
  const categories = await admin.request('/categories?pageSize=20');
  const categoryId = Number(process.env.QA_CATEGORY_ID ?? categories.data.find(row => row.isActive)?.id);
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) throw new Error('Thiếu danh mục phiếu đang hoạt động.');
  for (let index = 0; index < concurrency; index++) {
    const email = 'soak-' + runId + '-' + index + '@example.test';
    const password = 'Soak@A9' + randomBytes(16).toString('hex');
    const created = await admin.request('/users', { method: 'POST', expected: 201,
      data: { email, fullName: 'Kiểm thử tải ' + (index + 1), role: 'USER' } });
    const token = new URLSearchParams(new URL(created.data.invitation.path, base).hash.slice(1)).get('token');
    const user = client();
    await user.request('/auth/activate', { method: 'POST', expected: 204, data: { token, password } });
    await user.login(email, password);
    users.push(user);
  }

  // Refresh shortly before starting so the setup time does not consume the access-cookie lifetime.
  await Promise.all([admin, ...users].map(user => user.request('/auth/refresh', { method: 'POST' })));
  const first = Promise.withResolvers();
  streams.push(monitor(admin, monitorAbort, first.resolve));
  await Promise.race([first.promise, wait(8000, null, { ref: false }).then(() => { throw new Error('SSE không có bản tin đầu.'); })]);
  report.startedAt = new Date().toISOString();
  start = performance.now();
  const baseline = sample(0);
  const deadline = start + duration * 1000;
  const load = Promise.all(users.map((user, index) => workload(user, index, categoryId, deadline)));
  const handover = duration >= 780 ? (async () => {
    await delay(Math.max(0, start + 720_000 - performance.now()));
    await Promise.all([admin, ...users].map(user => tracked('auth:refresh', () => user.request('/auth/refresh', { method: 'POST' }))));
    const next = new AbortController();
    streamControllers.push(next);
    const ready = Promise.withResolvers();
    streams.push(monitor(admin, next, ready.resolve));
    await Promise.race([ready.promise, wait(8000, null, { ref: false }).then(() => { throw new Error('SSE không nối lại sau khi gia hạn.'); })]);
    monitorAbort.abort();
  })() : Promise.resolve();
  const sampling = (async () => {
    for (let seconds = 60; seconds < duration; seconds += 60) {
      await delay(Math.max(0, (start + seconds * 1000) - performance.now()));
      await sample(seconds / 60);
    }
  })();
  const jobs = [baseline, load, handover, sampling];
  try {
    await Promise.all(jobs);
  } catch (error) {
    interrupted.abort();
    await Promise.allSettled(jobs);
    throw error;
  }
  await sample(duration / 60);
} catch (error) {
  runError = error;
  report.errors.push(error.message);
} finally {
  for (const controller of streamControllers) controller.abort();
  await Promise.allSettled(streams);
  await Promise.all([admin, ...users].map(user => user.logout()));
  report.endedAt = new Date().toISOString();
  const totals = Object.values(report.api).reduce((sum, item) => ({
    success: sum.success + item.success, errors: sum.errors + item.errors,
  }), { success: 0, errors: 0 });
  report.totals = { ...totals, errorRate: totals.success + totals.errors ? totals.errors / (totals.success + totals.errors) : null };
  const output = process.env.QA_SOAK_REPORT ?? '.tmp/soak-result.json';
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ totals: report.totals, sse: report.sse, output }));
  if (runError || totals.errors || !totals.success || report.sse.errors || report.sse.maxGapMs > 6000
      || report.samples.some(sample => Object.entries(sample.containers).some(([service, item]) =>
        item.oomKilled || item.restarts > report.samples[0].containers[service].restarts))) {
    process.exitCode = 1;
  }
}
