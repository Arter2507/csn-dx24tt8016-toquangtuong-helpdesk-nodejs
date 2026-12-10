import { readFileSync, statSync } from 'node:fs';

const path = process.env.CONTAINER_LOG_FILE;
let entries = [];
let modified = 0;
let checkedAt = 0;

export function containerLogs(after) {
  const now = Date.now();
  if (path && now - checkedAt >= 1000) {
    checkedAt = now;
    try {
      const stat = statSync(path);
      if (stat.mtimeMs !== modified && stat.size <= 512 * 1024) {
        entries = JSON.parse(readFileSync(path, 'utf8'));
        modified = stat.mtimeMs;
      }
    } catch {
      entries = [];
      modified = 0;
    }
  }
  return entries.filter(entry => entry.id > after);
}
