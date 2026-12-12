import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../docker/', import.meta.url));
const file = new URL('../docker/.env.demo', import.meta.url);
const stop = process.argv[2] === 'stop';
if (!stop && !existsSync(file)) {
  const keys = ['MYSQL_PASSWORD', 'MYSQL_ROOT_PASSWORD', 'JWT_SECRET'];
  writeFileSync(file, keys.map(key => key + '=' + randomBytes(32).toString('hex')).join('\n'), {flag:'wx', mode:0o600});
}
const env = {...process.env, MYSQL_DATABASE:'helpdesk_demo', MYSQL_USER:'demo_app',
  FRONTEND_PORT:'4290', API_PORT:'3090', RUNTIME_LOG_PORT:'15590',
  CORS_ORIGIN:'http://127.0.0.1:4290', SMTP_HOST:'', SMTP_USER:'', SMTP_PASSWORD:'', MAIL_FROM:'', INBOUND_MAIL_TOKEN:''};
for (const key of ['MYSQL_PASSWORD','MYSQL_ROOT_PASSWORD','JWT_SECRET']) delete env[key];
function run(args,input) {
  const result = spawnSync('docker',['compose','--env-file','.env.demo','-p','tram-ho-tro-demo','-f','compose.yaml',...args],
    {cwd,env,input,stdio:[input?'pipe':'inherit','inherit','inherit']});
  if(result.status!==0) process.exit(result.status??1);
}
if(stop) run(['down']);
else {
  run(['up','-d','--build','--wait','db','backend']);
  run(['exec','-T','backend','node','--input-type=module','-'],readFileSync(new URL('./demo-users.mjs',import.meta.url)));
  run(['up','-d','--build','--wait','frontend']);
  console.log('Demo: http://127.0.0.1:4290/');
}
