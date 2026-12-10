import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const evidenceRoot = fileURLToPath(new URL('../evidence/', import.meta.url));
export const baseURL = (process.env.QA_BASE_URL ?? 'http://127.0.0.1:4301').replace(/\/$/, '');
export const roles = ['ADMIN', 'DISPATCHER', 'TECHNICIAN', 'USER'];

export function accounts() {
  const localRows = new Map();
  try {
    for (const line of readFileSync(new URL('../../../../../README.accounts.local.md', import.meta.url), 'utf8').split(/\r?\n/)) {
      const [role, , login, , password] = line.split('|').slice(1, -1)
        .map(field => field.trim().replace(/^`|`$/g, ''));
      const key = role?.split(' ')[0];
      if (roles.includes(key)) localRows.set(key, { login, password });
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return Object.fromEntries(roles.map(role => [role, {
    login: process.env[`QA_${role}_LOGIN`] || localRows.get(role)?.login,
    password: process.env[`QA_${role}_PASSWORD`] || localRows.get(role)?.password,
  }]));
}

export function requireIsolatedDatabase() {
  const url = new URL(baseURL);
  if (process.env.QA_ALLOW_WRITES !== '1' || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
    throw new Error('Đặt QA_ALLOW_WRITES=1 và QA_BASE_URL trỏ vào bản sao MySQL dành riêng cho QA.');
  }
}
