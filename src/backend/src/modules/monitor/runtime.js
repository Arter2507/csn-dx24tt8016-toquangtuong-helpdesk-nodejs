import { appendFileSync, closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const capacity = 500;
const entries = new Array(capacity);
const seconds = new Array(300);
const file = process.env.SYSTEM_LOG_FILE || join(tmpdir(), 'tram-ho-tro-server-runtime.log');
let sequence = 0;
let cpu = process.cpuUsage();
let sampledAt = performance.now();
let cpuPercent = 0;

function push(entry) {
  const id = ++sequence;
  entries[(id - 1) % capacity] = { id, ...entry };
}

function readRuntimeTail() {
  let fd;
  try {
    fd = openSync(file, 'r');
    const end = fstatSync(fd).size;
    const start = Math.max(0, end - 65_536);
    const buffer = Buffer.alloc(end - start);
    const length = readSync(fd, buffer, 0, buffer.length, start);
    for (const line of buffer.subarray(0, length).toString().split('\n').slice(start ? 1 : 0)) {
      const [date, level, event] = line.split('\t');
      if (/^\d{13}$/.test(date) && ['INFO', 'WARN', 'ERROR'].includes(level) &&
          /^[A-Z0-9_]{1,80}$/.test(event ?? '')) push({ at: Number(date), level, event });
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('SYSTEM_LOG_TAIL_UNAVAILABLE');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function logRuntime(level, event) {
  const at = Date.now();
  push({ at, level, event });
  try {
    appendFileSync(file, [at, level, event].join('\t') + '\n', { mode: 0o600 });
  } catch {
    console.warn('SYSTEM_LOG_WRITE_UNAVAILABLE');
  }
}

export function startRuntimeMonitor() {
  readRuntimeTail();
  logRuntime('INFO', 'SERVER_LISTENING');
}

function pathLabel(req, res) {
  const route = req.route?.path;
  if (typeof route !== 'string') return '/api/v1/[unmatched]';
  const template = (route.startsWith('/api/v1/') ? route :
    (req.baseUrl || res.locals.monitorResourceMount || '') + route).replace(/\/$/, '');
  return /^\/api\/v1(?:\/[a-zA-Z0-9_:-]+)*$/.test(template) ? template : '/api/v1/[route]';
}

export function observeApi(req, res, next) {
  if (!req.path.startsWith('/api/v1/') || req.path.startsWith('/api/v1/system-monitor') ||
      req.path === '/api/v1/auth/mode') return next();
  const start = performance.now();
  res.once('finish', () => {
    const at = Date.now();
    const second = Math.floor(at / 1000);
    const index = second % seconds.length;
    if (seconds[index]?.second !== second) seconds[index] = { second, ok: 0, redirect: 0, client: 0, server: 0 };
    const status = res.statusCode;
    const group = status >= 500 ? 'server' : status >= 400 ? 'client' : status >= 300 ? 'redirect' : 'ok';
    seconds[index][group]++;
    const level = { server: 'ERROR', client: 'WARN', redirect: 'INFO', ok: 'SUCCESS' }[group];
    const error = res.locals.monitorError;
    const errorCode = /^[A-Z][A-Z0-9_]{0,79}$/.test(error?.code) ? error.code : undefined;
    const fields = error?.fields.filter(field => typeof field === 'string' && /^[\w.]{1,64}$/.test(field)).slice(0, 8);
    push({ at, level, method: req.method, endpoint: pathLabel(req, res), status, errorCode, fields,
      durationMs: Math.round((performance.now() - start) * 10) / 10, organizationId: req.account?.organizationId ?? null });
  });
  next();
}

export function monitorFrame(after, organizationId) {
  const now = Math.floor(Date.now() / 1000);
  const series = Array.from({ length: 30 }, (_, index) => ({
    at: (now - 299 + index * 10) * 1000, count: 0,
  }));
  const distribution = { ok: 0, redirect: 0, client: 0, server: 0 };
  for (const window of seconds) {
    if (!window || window.second < now - 299 || window.second > now) continue;
    let count = 0;
    for (const key of Object.keys(distribution)) {
      distribution[key] += window[key];
      count += window[key];
    }
    series[Math.floor((window.second - now + 299) / 10)].count += count;
  }
  const time = performance.now();
  if (time - sampledAt >= 1000) {
    const next = process.cpuUsage();
    cpuPercent = (next.user + next.system - cpu.user - cpu.system) / ((time - sampledAt) * 10);
    cpu = next;
    sampledAt = time;
  }
  const logs = [];
  for (let id = Math.max(after + 1, sequence - capacity + 1); id <= sequence; id++) {
    const { organizationId: org, ...entry } = entries[(id - 1) % capacity];
    if (org == null || org === organizationId) logs.push(entry);
  }
  return {
    cursor: sequence, uptimeSeconds: Math.floor(process.uptime()), rssBytes: process.memoryUsage.rss(),
    cpuPercent: Math.round(cpuPercent * 10) / 10, series, distribution, logs,
  };
}
