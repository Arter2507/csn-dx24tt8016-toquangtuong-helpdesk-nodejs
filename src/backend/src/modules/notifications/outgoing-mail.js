import { readFileSync } from 'node:fs';
import { config } from '../../configs/env.js';
import { pool } from '../../database/pool.js';

import { mailEnabled, sendEventMail } from './mail-rules.js';

const { mailLanguage } = config.notifications;
const templates = JSON.parse(readFileSync(new URL('./mail-templates.json', import.meta.url), 'utf8'));

export function ticketMailStatus(status) {
  return (templates[mailLanguage] ?? templates.vi).statuses[status] ?? status;
}

export async function sendRecoveryPassword(email, password, org) {
  const message = mailLanguage === 'en'
    ? 'Temporary password: ' + password + '\nValid for 30 minutes. Sign in and choose a new password.'
    : 'Mật khẩu tạm thời: ' + password + '\nCó hiệu lực trong 30 phút. Đăng nhập và thiết lập mật khẩu mới.';
  await sendEventMail(org, 'PASSWORD', email, { message, url: new URL('/login', config.auth.origin).href });
}

export async function sendPasswordChanged(email, org) {
  if (!await mailEnabled(org,'PASSWORD')) return;
  const message = mailLanguage === 'en'
    ? 'Your password was changed. Contact your administrator if you did not make this change.'
    : 'Mật khẩu của bạn đã thay đổi. Hãy liên hệ quản trị viên nếu bạn không thực hiện.';
  await sendEventMail(org, 'PASSWORD', email, { message });
}

export async function queueStatusMail(conn, { id, code, requesterId }, status) {
  const [[member]] = await conn.execute("SELECT organization_id AS org FROM organization_members WHERE user_id=? AND status='ACTIVE'",[requesterId]);
  if (!member || !await mailEnabled(member.org,'TICKET_UPDATE',conn)) return;
  await conn.execute(
    'INSERT INTO ticket_status_mail (ticket_id, ticket_code, user_id, ticket_status, available_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))',
    [id, code, requesterId, status],
  );
}

async function claimMail() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      'UPDATE ticket_status_mail SET failed_at = UTC_TIMESTAMP(3) WHERE attempts >= 5 AND sent_at IS NULL AND failed_at IS NULL AND available_at <= UTC_TIMESTAMP(3)',
    );
    const [[job]] = await conn.query(
      `SELECT id, ticket_id AS ticketId, ticket_code AS code, user_id AS userId, ticket_status AS status, attempts
       FROM ticket_status_mail
       WHERE sent_at IS NULL AND failed_at IS NULL AND available_at <= UTC_TIMESTAMP(3)
       ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (job) {
      await conn.execute(
        'UPDATE ticket_status_mail SET attempts = attempts + 1, available_at = UTC_TIMESTAMP(3) + INTERVAL 2 MINUTE WHERE id = ?',
        [job.id],
      );
    }
    await conn.commit();
    return job;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function deliverStatusMail() {
  for (let count = 0; count < 10; count++) {
    const job = await claimMail();
    if (!job) return;
    const [[recipient]] = await pool.execute(
      `SELECT u.email, t.title, m.organization_id AS org FROM tickets t JOIN users u ON u.id = t.requester_id
       JOIN organization_members m ON m.user_id = u.id
       WHERE t.id = ? AND t.display_code = ? AND u.id = ? AND t.archived_at IS NULL
         AND m.status = 'ACTIVE' AND u.is_active = 1 AND u.password_hash IS NOT NULL`,
      [job.ticketId, job.code, job.userId],
    );
    if (!recipient?.email || !await mailEnabled(recipient.org,'TICKET_UPDATE')) {
      await pool.execute('UPDATE ticket_status_mail SET failed_at = UTC_TIMESTAMP(3) WHERE id = ? AND attempts = ?', [job.id, job.attempts + 1]);
      continue;
    }
    const url = new URL('/help-center/tickets/' + job.ticketId + '/view', config.auth.origin);
    const fields = { ...job, title: recipient.title, status: ticketMailStatus(job.status), url };
    try {
      await sendEventMail(recipient.org, 'TICKET_UPDATE', recipient.email, fields,
        '<ticket-status-' + job.id + '@' + url.hostname + '>');
      await pool.execute('UPDATE ticket_status_mail SET sent_at = UTC_TIMESTAMP(3) WHERE id = ? AND attempts = ?', [job.id, job.attempts + 1]);
    } catch (error) {
      const delay = Math.min(30 * 2 ** job.attempts, 1800);
      await pool.execute(
        'UPDATE ticket_status_mail SET available_at = TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(3)) WHERE id = ? AND attempts = ?',
        [delay, job.id, job.attempts + 1],
      );
      console.warn('Không gửi được email trạng thái phiếu', job.id, error.code ?? 'MAIL_ERROR');
    }
  }
}
