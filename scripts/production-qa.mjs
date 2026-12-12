import { execFileSync } from 'node:child_process';

export const base = new URL(process.env.QA_PRODUCTION_URL ?? 'https://localhost');
if (base.protocol !== 'https:' || base.pathname !== '/' || base.username || base.password) {
  throw new Error('QA_PRODUCTION_URL cần là origin HTTPS.');
}
export const project = process.env.QA_COMPOSE_PROJECT ?? 'tram-ho-tro-production-qa';
export const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', windowsHide: true, timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'],
}).trim();

export function qaContainers() {
  if (process.env.QA_ALLOW_WRITES !== '1' || !['localhost', '127.0.0.1'].includes(base.hostname)
      || !/^[a-z0-9_-]+-qa$/.test(project)) {
    throw new Error('Dùng origin HTTPS loopback, project Compose có hậu tố -qa và QA_ALLOW_WRITES=1.');
  }
  const containers = Object.fromEntries(['frontend', 'backend', 'db'].map(service => {
    const ids = docker('ps', '-q', '--no-trunc', '--filter', 'label=com.docker.compose.project=' + project,
      '--filter', 'label=com.docker.compose.service=' + service).split(/\s+/);
    if (ids.length !== 1 || !ids[0]) throw new Error('Cần một container QA đang chạy cho ' + service);
    return [service, ids[0]];
  }));
  const published = JSON.parse(docker('inspect', '--format', '{{json (index .NetworkSettings.Ports "443/tcp")}}', containers.frontend));
  if (!published?.some(({ HostIp, HostPort }) => HostIp === '127.0.0.1' && HostPort === (base.port || '443'))) {
    throw new Error('Cổng HTTPS loopback không thuộc dự án QA đã cấu hình.');
  }
  return containers;
}

export function client() {
  let session = [];
  async function request(path, { method = 'GET', data, expected = 200, stream, origin = base.origin } = {}) {
    const response = await fetch(new URL('/api/v1' + path, base), {
      method,
      headers: {
        Origin: origin,
        ...(session.length && { Cookie: session.join('; ') }),
        ...(data !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'error',
      signal: stream ?? AbortSignal.timeout(15_000),
    });
    if (response.status !== expected) {
      const code = await response.json().then(value => value?.error?.code).catch(() => undefined);
      throw new Error(method + ' ' + path.split('?')[0] + ': HTTP ' + response.status
        + (/^[A-Z_]+$/.test(code ?? '') ? ' ' + code : ''));
    }
    const cookies = response.headers.getSetCookie();
    if (cookies.length) session = cookies.map(value => value.split(';', 1)[0]);
    if (stream) {
      if (!response.headers.get('content-type')?.startsWith('text/event-stream')) {
        await response.body.cancel();
        throw new Error(path + ': phản hồi không phải SSE.');
      }
      return response.body;
    }
    if (response.status === 204) return { cookies };
    return { ...await response.json(), cookies };
  }
  const login = (identifier, password) => request('/auth/login', { method: 'POST', data: { identifier, password } });
  const logout = () => request('/auth/logout', { method: 'POST', expected: 204 }).catch(() => {});
  return { request, login, logout };
}

export async function loginAdmin() {
  const { QA_ADMIN_LOGIN, QA_ADMIN_PASSWORD } = process.env;
  if (!QA_ADMIN_LOGIN || !QA_ADMIN_PASSWORD) throw new Error('Thiếu QA_ADMIN_LOGIN hoặc QA_ADMIN_PASSWORD.');
  const admin = client();
  const result = await admin.login(QA_ADMIN_LOGIN, QA_ADMIN_PASSWORD);
  if (result.data?.role !== 'ADMIN') throw new Error('Cần vai trò ADMIN để kiểm thử.');
  return { admin, result };
}

export async function readSse(body, onFrame, parse = JSON.parse) {
  let buffer = '';
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const payload = frame.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6));
      if (payload.length && onFrame(parse(payload.join('\n'))) === false) return;
    }
    if (buffer.length > 4 * 1024 * 1024) throw new Error('Bản tin SSE vượt giới hạn đọc.');
  }
}
