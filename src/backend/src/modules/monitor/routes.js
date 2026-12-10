import { Router } from 'express';
import { currentAccount } from '../auth/auth.routes.js';
import { isAdmin } from '../organizations/permissions.js';
import { monitorFrame } from './runtime.js';
import { containerLogs } from './container-logs.js';

export const monitorRoutes = Router();
const connectionLimit = 16;
let connections = 0;

monitorRoutes.get('/stream', (req, res) => {
  if (connections >= connectionLimit) return res.sendStatus(429);
  connections++;
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  let after = 0;
  let afterContainer = 0;
  let sending = false;
  const emit = async () => {
    if (sending || res.destroyed || res.writableEnded) return;
    if (res.writableNeedDrain) {
      res.end();
      return;
    }
    sending = true;
    try {
      const account = await currentAccount(req);
      if (!isAdmin(account) || account.mustChangePassword || account.organizationId !== req.account.organizationId) {
        res.end();
        return;
      }
      if (res.destroyed || res.writableEnded) return;
      const data = monitorFrame(after, account.organizationId);
      after = data.cursor;
      data.containerLogs = containerLogs(afterContainer);
      afterContainer = data.containerLogs.at(-1)?.id ?? afterContainer;
      res.write('data: ' + JSON.stringify(data) + '\n\n');
    } catch {
      res.end();
    } finally {
      sending = false;
    }
  };
  const timer = setInterval(emit, 1000);
  res.once('close', () => {
    clearInterval(timer);
    connections--;
  });
  void emit();
});
