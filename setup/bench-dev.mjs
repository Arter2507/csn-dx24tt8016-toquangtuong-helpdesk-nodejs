import { execFileSync } from 'node:child_process';
import { freemem } from 'node:os';

function origin(service, port) {
  const address = execFileSync('docker', ['compose', '-f', 'docker/compose.yaml', 'port', service, String(port)], { encoding: 'utf8' }).trim();
  return 'http://127.0.0.1:' + Number(address.split(':').at(-1));
}

const web = origin('frontend', 4200);
const api = origin('backend', 3000);
console.log('RAM khả dụng:', Math.round(freemem() / 1048576), 'MiB');
for (const [url, pattern] of [
  [web + '/', /<app-root/],
  [web + '/main.js', /\S/],
  [web + '/api/v1/auth/mode', /^\s*\{/],
  [api + '/api/v1/auth/mode', /^\s*\{/],
]) {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const body = await response.text();
      if (!response.ok || !pattern.test(body) || (url.endsWith('.js') && body.trimStart().startsWith('<'))) {
        throw new Error('Phản hồi không hợp lệ, HTTP ' + response.status);
      }
      samples.push(Math.round(performance.now() - start));
    } catch (error) {
      console.error(url, error.message);
      process.exitCode = 1;
      break;
    }
  }
  samples.sort((a, b) => a - b);
  if (samples.length === 5) console.log(url, '5/5 · trung vị', samples[2], 'ms · cao nhất', samples[4], 'ms');
}
