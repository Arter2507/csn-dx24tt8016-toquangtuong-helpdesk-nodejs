import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accounts, baseURL, evidenceRoot, requireIsolatedDatabase } from './environment.mjs';

requireIsolatedDatabase();
const collectionPath = fileURLToPath(new URL('../postman/IT_Helpdesk_API.postman_collection.json', import.meta.url));
const environment = JSON.parse(readFileSync(new URL('../postman/IT_Helpdesk_Local.postman_environment.json', import.meta.url)));
const collection = JSON.parse(readFileSync(collectionPath));
const auth = Object.entries(accounts());
for (const [role, account] of auth) {
  if (!account.login || !account.password) throw new Error('Thiếu thông tin đăng nhập QA cho ' + role);
}
const values = { baseUrl: baseURL, runId: Date.now().toString(36).toUpperCase() };
for (const [role, account] of auth) {
  values[role + '_LOGIN'] = account.login;
  values[role + '_PASSWORD'] = account.password;
}
const fixtures = mkdtempSync(join(tmpdir(), 'tram-ho-tro-newman-'));
const output = join(evidenceRoot, 'postman');
mkdirSync(output, { recursive: true });
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

try {
  const environmentPath = join(fixtures, 'environment.json');
  const rawPath = join(fixtures, 'run.json');
  for (const variable of environment.values) variable.value = values[variable.key];
  writeFileSync(environmentPath, JSON.stringify(environment), { mode: 0o600 });
  const cli = createRequire(import.meta.url).resolve('newman/bin/newman.js');
  const result = spawnSync(process.execPath, [cli, 'run', collectionPath, '-e', environmentPath,
    '--reporters', 'json', '--reporter-json-export', rawPath,
    '--timeout-request', '12000', '--timeout', '180000', '--color', 'off',
  ], { encoding: 'utf8', maxBuffer: 2_000_000 });
  if (result.error) throw result.error;

  const { run } = JSON.parse(readFileSync(rawPath));
  const requests = new Map(collection.item.flatMap(group => group.item.map(item => [item.name, {
    group: group.name, url: item.request.url.raw.replace('{{baseUrl}}', ''), method: item.request.method,
  }])));
  const rows = run.executions.map(execution => {
    const item = requests.get(execution.item.name);
    const [id, title] = execution.item.name.split(' | ');
    const status = execution.response?.code ?? null;
    const expected = Number(execution.item.event.find(event => event.listen === 'test').script.exec[0].match(/HTTP (\d+)/)[1]);
    const durationMs = execution.response?.responseTime ?? null;
    const assertions = (execution.assertions ?? []).map(a => ({ name: a.assertion, passed: !a.error }));
    const matched = run.failures.filter(f => f.source?.name === execution.item.name);
    return {
      id, title, ...item, expected, status, durationMs,
      requestId: execution.response?.header?.find(header => header.key.toLowerCase() === 'x-request-id')?.value ?? null,
      assertions,
      result: status === null ? 'Blocked' :
        status === expected && assertions.length > 0 && assertions.every(a => a.passed) && matched.length === 0 ? 'Pass' : 'Fail',
    };
  });
  const totals = Object.fromEntries(['Pass', 'Fail', 'Blocked'].map(key => [key, rows.filter(row => row.result === key).length]));
  const assertions = rows.flatMap(row => row.assertions);
  const report = {
    runner: 'Newman CLI', startedAt: new Date(run.timings.started).toISOString(),
    finishedAt: new Date(run.timings.completed).toISOString(), assertions: assertions.length,
    assertionFailures: assertions.filter(assertion => !assertion.passed).length,
    totals, requests: rows,
  };
  writeFileSync(join(output, 'postman_results.json'), JSON.stringify(report, null, 2) + '\n');
  const style = 'body{font:15px system-ui;color:#182a44;background:#f1f5fa;margin:36px} h1{margin-bottom:5px} p{color:#496079}'
    + 'table{border-collapse:collapse;width:100%;background:#fff} th,td{text-align:left;padding:9px 10px;border-bottom:1px solid #d7e0eb}'
    + 'th{background:#173554;color:white} tbody tr:nth-child(even){background:#f6f9fc} code{font-size:12px}'
    + '.Pass{color:#126644;font-weight:700}.Fail{color:#9b202d;font-weight:700}.Blocked{color:#7a5616}';
  const head = '<thead><tr><th>Ca</th><th>Nghiệp vụ</th><th>API</th><th>HTTP dự kiến</th><th>HTTP thực tế</th><th>ms</th><th>Kết quả</th></tr></thead>';
  const renderTable = entries => '<table>' + head + '<tbody>' + entries.map(row =>
    '<tr><td>' + escape(row.id) + '</td><td>' + escape(row.title) + '</td><td><code>'
    + row.method + ' ' + escape(row.url) + '</code></td><td>' + row.expected + '</td><td>' + (row.status ?? '—')
    + '</td><td>' + (row.durationMs ?? '—') + '</td><td class="' + row.result + '">' + row.result + '</td></tr>').join('\n') + '</tbody></table>';
  const examples = ['TC_API_AUTH_02', 'TC_API_RBAC_01', 'TC_API_TKT_04', 'TC_API_TKT_05',
    'TC_API_TASK_04', 'TC_API_TASK_05', 'TC_API_TASK_06', 'TC_API_CONFIG_04', 'TC_API_REPORT_03'];
  const html = '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Kết quả kiểm thử API</title><style>'
    + style + '</style><h1>Trạm Hỗ Trợ · Kết quả kiểm thử API</h1><p>Newman CLI · MySQL · '
    + escape(new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(report.finishedAt)))
    + '</p><p><b>' + rows.length + ' yêu cầu</b> · ' + totals.Pass + ' đạt · ' + totals.Fail + ' lỗi · '
    + totals.Blocked + ' bị chặn · ' + report.assertions + ' xác nhận</p>'
    + '<h2>Ca tiêu biểu</h2>' + renderTable(examples.map(id => rows.find(row => row.id === id)).filter(Boolean))
    + '<h2>Kết quả toàn bộ yêu cầu</h2>' + renderTable(rows) + '</html>';
  writeFileSync(join(output, 'postman_report.html'), html);
  console.log(JSON.stringify({ totals, assertions: report.assertions,
    findings: rows.filter(row => row.result !== 'Pass').map(({ id, expected, status, assertions }) => ({
      id, expected, status, failed: assertions.filter(a => !a.passed).map(a => a.name),
    })),
  }));
  process.exitCode = result.status || (totals.Fail || totals.Blocked ? 1 : 0);
} finally {
  for (const file of ['environment.json', 'run.json']) rmSync(join(fixtures, file), { force: true });
  rmdirSync(fixtures);
}
