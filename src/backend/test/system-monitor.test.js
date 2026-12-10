import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { monitorFrame, observeApi } from '../src/modules/monitor/runtime.js';

test('runtime keeps only the latest 500 logs and measures the full traffic window', () => {
  for (let i = 0; i < 511; i++) {
    const req = {
      path: '/api/v1/tickets/123',
      originalUrl: '/api/v1/tickets/123?secret=never-in-logs',
      method: 'GET',
      baseUrl: '',
      route: { path: '/:id' },
      account: { organizationId: i === 510 ? 2 : 1 },
    };
    const res = Object.assign(new EventEmitter(), {
      statusCode: i % 2 === 0 ? 200 : 404,
      locals: {
        monitorResourceMount: '/api/v1/tickets',
        ...(i === 509 && { monitorError: { code: 'VALIDATION_ERROR', fields: ['categoryId', 'unsafe data'] } }),
      },
    });
    observeApi(req, res, () => res.emit('finish'));
  }
  const admin = monitorFrame(0, 1);
  const otherOrganization = monitorFrame(0, 2);
  assert.equal(admin.logs.length, 499);
  assert.equal(otherOrganization.logs.length, 1);
  assert.equal(admin.logs[0].id, 12);
  assert.equal(admin.distribution.ok + admin.distribution.client, 511);
  assert.equal(admin.series.reduce((total, point) => total + point.count, 0), 511);
  assert.equal(admin.logs.at(-1).endpoint, '/api/v1/tickets/:id');
  assert.equal(admin.logs.at(-1).errorCode, 'VALIDATION_ERROR');
  assert.deepEqual(admin.logs.at(-1).fields, ['categoryId']);
  assert.ok(!JSON.stringify(admin).includes('never-in-logs'));
  assert.deepEqual(monitorFrame(admin.cursor, 1).logs, []);
});
