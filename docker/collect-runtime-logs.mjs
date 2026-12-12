import { createSocket } from 'node:dgram';
import { renameSync, writeFileSync } from 'node:fs';

const capacity = 300;
const entries = [];
let cursor = Date.now() * 1000;
let changed = false;

function diagnostic(source, text) {
  if (source === 'backend') {
    return text.match(/^API_ERROR [A-Z0-9_]{3,49}(?: src\/[\w/.-]+:\d+:\d+){0,5}$/)?.[0]
      ?? text.match(/^Helpdesk API đang chạy tại cổng \d{1,5}$/)?.[0]
      ?? text.match(/^Lỗi tác vụ thông báo \w+ [A-Z0-9_]{2,49}$/)?.[0]
      ?? text.match(/^Không gửi được email trạng thái phiếu \d+ [A-Z0-9_]{2,49}$/)?.[0]
      ?? text.match(/\b(?:ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EADDRINUSE|EAI_AGAIN|EAUTH|EDNS|ER_[A-Z_]+)\b/)?.[0]
      ?? text.match(/^(?:Error|TypeError|ReferenceError|SyntaxError|RangeError):/)?.[0]
      ?? text.match(/(?:file:\/\/)?\/app\/(src\/[\w/.-]+:\d+:\d+)/)?.[1]
      ?? text.match(/^Restarting 'src\/server\.js'$/)?.[0];
  }
  if (source === 'mysql') {
    const code = text.match(/\[MY-\d{6}\]/)?.[0];
    const state = text.match(/\b(?:ready for connections|Shutdown complete|Shutdown initiated|initialization has (?:started|ended))\b/i)?.[0];
    return [code, state].filter(Boolean).join(' ');
  }
  const build = text.match(/Application bundle generation (?:complete|failed)\. \[\d+(?:\.\d+)? seconds\]/)?.[0];
  if (build) return build;
  if (/Changes detected\. Rebuilding|Watch mode enabled|Page reload sent|Component update sent/.test(text)) {
    return text.match(/Changes detected\. Rebuilding|Watch mode enabled|Page reload sent|Component update sent/)[0];
  }
  if (/"msg":"serving initial configuration"/.test(text)) return 'Caddy: serving initial configuration';
  if (/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} \[notice\] \d+#\d+: start worker processes$/.test(text)) {
    return 'Nginx: start worker processes';
  }
  return text.match(/\b(?:TS|NG)\d{4,5}\b/)?.[0];
}

function persist() {
  writeFileSync('/logs/runtime.tmp', JSON.stringify(entries), { mode: 0o644 });
  renameSync('/logs/runtime.tmp', '/logs/runtime.json');
  changed = false;
}

const socket = createSocket('udp4');
socket.on('message', message => {
  const match = /^<(\d{1,3})>1 (\S+) \S+ tram-(backend|mysql|frontend) \S+ \S+ \S+ ([\s\S]+)$/.exec(message.toString('utf8', 0, 8192));
  if (!match) return;
  const [, priority, time, source, body] = match;
  const at = Date.parse(time);
  if (!Number.isFinite(at)) return;
  const text = body.trim();
  // Raw stdout can contain credentials or tenant data. Publish only recognized diagnostics.
  const event = diagnostic(source, text);
  if (!event) return;
  const severity = Number(priority) % 8;
  const declared = source === 'mysql' ? text.match(/\[(Error|Warning|System|Note)\]/)?.[1] : undefined;
  const level = declared ? { Error: 'ERROR', Warning: 'WARN', System: 'INFO', Note: 'INFO' }[declared]
    : /"level":"error"|^API_ERROR |^Lỗi tác vụ|:\s*$/.test(text) ? 'ERROR'
    : /"level":"warn"|^Không gửi được email/.test(text) ? 'WARN'
    : /"level":"info"/.test(text) ? 'INFO' : severity <= 3 ? 'ERROR' : severity === 4 ? 'WARN' : 'INFO';
  entries.push({ id: ++cursor, at, source, level, event: event.slice(0, 700) });
  if (entries.length > capacity) entries.shift();
  changed = true;
});
socket.bind(5514, '0.0.0.0', () => {
  persist();
  writeFileSync('/tmp/log-collector-ready', '');
});
setInterval(() => { if (changed) persist(); }, 1000).unref();
