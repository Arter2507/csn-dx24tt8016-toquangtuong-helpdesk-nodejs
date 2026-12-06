import { app } from './app.js';
import { config } from './configs/env.js';
import { warnUpcomingAssignment, warnUpcomingSla } from './modules/notifications/sla-warnings.js';
import { deliverEventMail } from './modules/notifications/mail-rules.js';
import { deliverStatusMail } from './modules/notifications/outgoing-mail.js';
import { runBackgroundWrite } from './modules/backups/maintenance.js';
import { expireLiveSupport } from './modules/live-support/live-support.service.js';
import { autoAssignTickets } from './modules/tickets/auto-assignment.js';
import { logRuntime, startRuntimeMonitor } from './modules/monitor/runtime.js';
if (config.dataSource !== 'mysql') throw new Error('Máy chủ yêu cầu MySQL.');
if (process.env.NODE_ENV === 'production') {
  const origin = new URL(config.auth.origin);
  if (config.dataSource !== 'mysql' || config.auth.secret.length < 32 ||
      origin.protocol !== 'https:' || origin.origin !== config.auth.origin) {
    throw new Error('Production cần MySQL, JWT_SECRET tối thiểu 32 ký tự và CORS_ORIGIN là origin HTTPS.');
  }
}
const server = app.listen(config.port, config.host);
server.once('listening', () => {
  startRuntimeMonitor();
  console.log('Helpdesk API đang chạy tại cổng ' + config.port);
  process.send?.('ready');
  if (config.dataSource === 'mysql') {
    for (const job of [warnUpcomingSla, warnUpcomingAssignment, deliverStatusMail, deliverEventMail, expireLiveSupport, autoAssignTickets]) {
      let running = false;
      const run = async () => {
        if (running) return;
        running = true;
        try {
          await runBackgroundWrite(job);
        } catch (error) {
          logRuntime('ERROR', 'BACKGROUND_JOB_FAILED');
          console.error('Lỗi tác vụ thông báo', job.name, error.code ?? 'NOTIFICATION_ERROR');
        } finally {
          running = false;
        }
      };
      void run();
      const timer = setInterval(run, 15000);
      timer.unref();
      server.once('close', () => clearInterval(timer));
    }
  }
});
server.on('error', error => {
  logRuntime('ERROR', 'SERVER_LISTEN_FAILED');
  console.error('Không thể mở API tại cổng ' + config.port + ' (' + (error.code ?? error.message) + ').');
  process.exitCode = 1;
  if (process.connected) process.disconnect();
});
