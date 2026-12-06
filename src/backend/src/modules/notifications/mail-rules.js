import { config } from '../../configs/env.js';
import { pool } from '../../database/pool.js';
import { smtpSettings, sendSystemMail } from './smtp.js';
import { readFileSync } from 'node:fs';

const templates = JSON.parse(readFileSync(new URL('./system-mail-templates.json', import.meta.url), 'utf8'));
export const mailEvents = Object.keys(templates.vi);

export function mailTemplate(event, rule) {
  const language = config.notifications.mailLanguage;
  const defaults = templates[language]?.[event] ?? templates.vi[event];
  return {
    subject:rule?.subject?.[language] ?? defaults.subject,
    body:rule?.body?.[language] ?? defaults.body,
  };
}

export async function mailEnabled(org, event, db = pool) {
  const [[rule]] = await db.execute(
    'SELECT is_enabled AS enabled FROM email_notification_rules WHERE organization_id=? AND event_type=?', [org,event],
  );
  return rule?.enabled !== 0 && Boolean((await smtpSettings(org,db))?.active);
}

export async function sendEventMail(org, event, to, fields, messageId) {
  const [[rule]] = await pool.execute(
    'SELECT subject_template AS subject,body_template AS body FROM email_notification_rules WHERE organization_id=? AND event_type=?',
    [org,event],
  );
  const template = mailTemplate(event,rule);
  const render = (text, values) => text.replace(/\{(\w+)\}/g, (_, field) => String(values[field] ?? ''));
  const accountMail = event === 'ACTIVATION' || event === 'PASSWORD';
  const bodyTemplate = event === 'ACTIVATION' && (!template.body.includes('{password}') || !template.body.includes('{url}'))
    ? templates[config.notifications.mailLanguage]?.ACTIVATION.body ?? templates.vi.ACTIVATION.body
    : event === 'PASSWORD' && !template.body.includes('{message}') ? templates.vi.PASSWORD.body : template.body;
  return sendSystemMail(org, await smtpSettings(org), to, event,
    render(template.subject, accountMail ? { name:fields.name } : fields), render(bodyTemplate, fields), messageId);
}

export async function queueEventMail(conn, userId, event, fields) {
  if (!userId) return;
  const [[member]] = await conn.execute("SELECT organization_id AS org FROM organization_members WHERE user_id=? AND status='ACTIVE'", [userId]);
  if (!member || !await mailEnabled(member.org,event,conn)) return;
  await conn.execute('INSERT INTO email_outbox (organization_id,user_id,event_type,fields) VALUES (?,?,?,?)',
    [member.org,userId,event,JSON.stringify(fields)]);
}

async function leaseMail() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[job]] = await conn.query(
      'SELECT * FROM email_outbox WHERE available_at<=UTC_TIMESTAMP(3) ORDER BY available_at,id LIMIT 1 FOR UPDATE SKIP LOCKED');
    if (job) {
      const delay = Math.min(60 * 2 ** job.attempts, 1800);
      await conn.execute(
        'UPDATE email_outbox SET available_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)), attempts=attempts+1 WHERE id=?', [delay,job.id]);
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

export async function deliverEventMail() {
  for (let count = 0; count < 10; count++) {
    const job = await leaseMail();
    if (!job) return;
    const [[person]] = await pool.execute(`SELECT u.email FROM users u JOIN organization_members m ON m.user_id=u.id
      WHERE u.id=? AND m.organization_id=? AND m.status='ACTIVE' AND u.is_active=1 AND u.password_hash IS NOT NULL`,
    [job.user_id,job.organization_id]);
    if (person && job.attempts < 5 && await mailEnabled(job.organization_id,job.event_type)) {
      try {
        const url = new URL(job.fields.path, config.auth.origin);
        await sendEventMail(job.organization_id,job.event_type,person.email,{ ...job.fields,url:url.href },
          '<system-mail-' + job.id + '@' + url.hostname + '>');
      } catch {
        continue;
      }
    }
    await pool.execute('DELETE FROM email_outbox WHERE id=?', [job.id]);
  }
}
