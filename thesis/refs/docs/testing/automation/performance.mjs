import { accounts, baseURL, requireIsolatedDatabase } from './environment.mjs';

requireIsolatedDatabase();
const origin = process.env.PERF_ORIGIN ?? baseURL;
const { login: identifier, password } = accounts().ADMIN;
if (!identifier || !password) throw new Error('Thiếu tài khoản quản trị dành cho QA.');

const rounds = 15;
const ceil = (value) => Number(value.toFixed(2));
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const to = process.env.PERF_TO ?? day.format(new Date());
const from = process.env.PERF_FROM ?? day.format(new Date(Date.parse(to) - 89 * 86_400_000));
if (![from, to].every(value => /^\d{4}-\d{2}-\d{2}$/.test(value)) || from > to) {
  throw new Error('PERF_FROM và PERF_TO phải là khoảng ngày YYYY-MM-DD.');
}

function client() {
  let cookie = '';
  async function request(path, { method = 'GET', data, stream = false } = {}) {
    const response = await fetch(baseURL + '/api/v1' + path, {
      method,
      headers: { Origin: origin, ...(cookie && { Cookie: cookie }),
        ...(data !== undefined && { 'Content-Type': 'application/json' }) },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(method + ' ' + path + ' trả về HTTP ' + response.status);
    }
    const issued = response.headers.getSetCookie();
    if (issued.length) cookie = issued.map(value => value.split(';', 1)[0]).join('; ');
    if (stream) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let chunk = '';
      try {
        while (!chunk.includes('\n\n')) {
          const next = await reader.read();
          if (next.done || chunk.length > 1024 * 1024) throw new Error('Thiếu bản tin SSE đầu tiên.');
          chunk += decoder.decode(next.value, { stream: true });
        }
        if (!chunk.startsWith('data: ')) throw new Error('Bản tin giám sát không đúng định dạng.');
        JSON.parse(chunk.split('\n', 1)[0].slice(6));
        return { bytes: Buffer.byteLength(chunk) };
      } finally {
        await reader.cancel();
      }
    }
    if (response.status === 204) return { bytes: 0 };
    const body = await response.text();
    return { envelope: JSON.parse(body), bytes: Buffer.byteLength(body) };
  }
  const signIn = () => request('/auth/login', { method: 'POST', data: { identifier, password } });
  const signOut = () => request('/auth/logout', { method: 'POST' });
  return { request, signIn, signOut };
}

async function measure(endpoint, targetMs, count, run) {
  const durations = [];
  let bytes = 0;
  for (let index = 0; index < count; index++) {
    const start = performance.now();
    const result = await run();
    durations.push(performance.now() - start);
    bytes += result.bytes;
  }
  durations.sort((a, b) => a - b);
  return {
    endpoint, targetMs, samples: count,
    averageMs: ceil(durations.reduce((sum, value) => sum + value, 0) / count),
    p95Ms: ceil(durations[Math.ceil(count * 0.95) - 1]),
    averageBytes: Math.round(bytes / count),
  };
}

const admin = client();
await admin.signIn();
const results = [];
try {
  for (let index = 0; index < 5; index++) {
    // Reuse one client per measurement and revoke each session outside the timed region.
    const sample = client();
    try {
      results.push(await measure('POST /auth/login', null, 1, sample.signIn));
    } finally {
      await sample.signOut();
    }
  }
  const login = results.splice(0, 5);
  results.push({
    endpoint: 'POST /auth/login', targetMs: null, samples: login.length,
    averageMs: ceil(login.reduce((sum, row) => sum + row.averageMs, 0) / login.length),
    p95Ms: Math.max(...login.map(row => row.p95Ms)), averageBytes: login[0].averageBytes,
  });

  const tickets = '/tickets?pageSize=20&sortOrder=desc';
  const list = await admin.request(tickets);
  const ticket = list.envelope.data[0];
  if (!ticket) throw new Error('Cần ít nhất một phiếu trong MySQL QA để đo chi tiết.');
  const endpoints = [
    ['/auth/mode', 50], ['/auth/me', 50], ['/settings/sla', 50], ['/notifications', 50],
    [tickets, 150], ['/tickets/' + ticket.id, 150],
    ['/knowledge?type=FAQ&page=1&page_size=20', 150],
    ['/knowledge?type=GUIDE&page=1&page_size=20&sort_by=newest', 150],
    ['/knowledge?type=BLOG&page=1&page_size=20&sort_by=newest', 150],
    ['/users?pageSize=20', 150],
    ['/tickets/overview-workload', 300], ['/reports/summary?start=' + from + '&end=' + to, 300],
    ['/system-monitor/stream', 50],
  ];
  for (const [path, limit] of endpoints) {
    const request = () => admin.request(path, { stream: path === '/system-monitor/stream' });
    await request();
    results.push(await measure('GET ' + path, limit, rounds, request));
  }

  const dashboardTickets = async () => {
    let bytes = 0;
    for (let page = 1; ; page++) {
      const result = await admin.request(
        '/tickets?pageSize=100&createdSince=' + from + '&page=' + page + (process.env.PERF_COMPACT === '1' ? '&view=summary' : ''),
      );
      bytes += result.bytes;
      if (page >= result.envelope.meta.totalPages) return { bytes };
    }
  };
  const dashboard = async () => {
    const responses = await Promise.all([
      dashboardTickets(), admin.request('/categories?pageSize=100'), admin.request('/tickets/overview-workload'),
    ]);
    return { bytes: responses.reduce((sum, response) => sum + response.bytes, 0) };
  };
  await dashboard();
  results.push(await measure('Dashboard (luồng tải dữ liệu)', 300, rounds, dashboard));
  console.log(JSON.stringify({ baseURL, from, to, ticketCount: list.envelope.meta.totalItems, results }, null, 2));
} finally {
  await admin.signOut();
}
