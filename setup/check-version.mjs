import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json'));
assert.match(version, /^\d+\.\d+\.\d+$/);
for (const dir of ['backend', 'frontend']) {
  assert.equal(JSON.parse(read('src/' + dir + '/package.json')).version, version, dir);
}
assert.equal(read('README.md').split(/\r?\n/)[0], '# Trạm Hỗ Trợ v' + version);
assert.equal(read('CHANGELOG.md').match(/^## (\S+)/m)?.[1], version);
console.log('Trạm Hỗ Trợ v' + version + ' — phiên bản khớp ở cả ba gói, README và CHANGELOG.');
