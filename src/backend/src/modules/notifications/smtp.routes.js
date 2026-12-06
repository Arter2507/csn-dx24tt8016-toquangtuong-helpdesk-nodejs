import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { encryptPassword, openSmtp, sendSystemMail, smtpReason, smtpSettings } from './smtp.js';
import { mailEvents, mailTemplate } from './mail-rules.js';

const settingsInput = z.object({
  provider: z.enum(['GMAIL','MICROSOFT','SES','CUSTOM']),
  host: z.string().trim().min(1).max(253).regex(/^[A-Za-z0-9][A-Za-z0-9.-]*$/),
  port: z.number().int().min(1).max(65535),
  secureType: z.enum(['NONE','TLS','STARTTLS']),
  username: z.string().trim().min(1).max(254),
  password: z.string().max(512).optional(),
  fromEmail: z.email().max(254),
  fromName: z.string().trim().max(150),
}).strict();
const respond = (res, data) => res.json({success:true,data,meta:null});
const targetInput = z.object({ settings:settingsInput.optional(), recipient:z.email().max(254).optional() });
export const smtpRoutes = Router();

async function withPassword(org, input) {
  const current = await smtpSettings(org);
  if (!input) return current;
  const saved = current?.host === input.host && current?.username === input.username ? current.encryptedPassword : null;
  const password = input.password || undefined;
  if (!saved && !password) throw new AppError(422, 'SMTP_PASSWORD_REQUIRED');
  return { ...input, active:true, encryptedPassword:saved, password };
}

smtpRoutes.get('/', async (req,res) => {
  const settings = await smtpSettings(req.account.organizationId);
  if (!settings) return respond(res,null);
  const { encryptedPassword, ...publicSettings } = settings;
  respond(res,{ ...publicSettings, hasPassword:Boolean(encryptedPassword || settings.source === 'ENV') });
});
smtpRoutes.put('/', validate(settingsInput,'body'), async (req,res) => {
  const org = req.account.organizationId;
  const s = await withPassword(org,req.validated.body);
  await pool.execute(`INSERT INTO smtp_settings
    (organization_id,provider,host,port,secure_type,username,encrypted_password,from_email,from_name)
    VALUES (?,?,?,?,?,?,?,?,?) AS saved ON DUPLICATE KEY UPDATE
    provider=saved.provider,host=saved.host,port=saved.port,secure_type=saved.secure_type,username=saved.username,
    encrypted_password=saved.encrypted_password,from_email=saved.from_email,from_name=saved.from_name,is_active=1,verified_at=NULL`,
  [org,s.provider,s.host,s.port,s.secureType,s.username,s.password ? encryptPassword(s.password,org) : s.encryptedPassword,s.fromEmail,s.fromName]);
  res.sendStatus(204);
});
smtpRoutes.delete('/', async (req,res) => {
  await pool.execute('DELETE FROM smtp_settings WHERE organization_id=?',[req.account.organizationId]);
  res.sendStatus(204);
});
for (const action of ['verify','test']) {
  smtpRoutes.post('/' + action, validate(targetInput,'body'), async (req,res) => {
    const org = req.account.organizationId;
    const { settings,recipient } = req.validated.body;
    if (action === 'test' && !recipient) throw new AppError(422,'VALIDATION_ERROR');
    const s = await withPassword(org,settings);
    try {
      if (action === 'verify') {
        await openSmtp(s,org).verify();
        if (!settings && s.source === 'DATABASE') await pool.execute(
          'UPDATE smtp_settings SET verified_at=UTC_TIMESTAMP(3) WHERE organization_id=? AND host=? AND username=? AND encrypted_password=?',
          [org,s.host,s.username,s.encryptedPassword]);
      } else {
        await sendSystemMail(org,s,recipient,'TEST','Trạm Hỗ Trợ • SMTP','Email kiểm tra cấu hình SMTP của Trạm Hỗ Trợ.');
      }
    } catch (error) {
      throw new AppError(502,'SMTP_CONNECTION_FAILED',smtpReason(error));
    }
    res.sendStatus(204);
  });
}
smtpRoutes.get('/rules', async (req,res) => {
  const [rules] = await pool.execute('SELECT event_type AS event,is_enabled AS enabled,subject_template AS subject,body_template AS body FROM email_notification_rules WHERE organization_id=?',
    [req.account.organizationId]);
  respond(res,mailEvents.map(event=>{
    const rule = rules.find(row=>row.event===event);
    return { event, enabled:rule?.enabled !== 0, ...mailTemplate(event,rule) };
  }));
});
smtpRoutes.put('/rules/:event', validate(z.object({ event:z.enum(mailEvents) }),'params'),
  validate(z.object({ enabled:z.boolean() }).strict(),'body'), async (req,res) => {
    await pool.execute(`INSERT INTO email_notification_rules (organization_id,event_type,is_enabled) VALUES (?,?,?) AS saved
      ON DUPLICATE KEY UPDATE is_enabled=saved.is_enabled`,[req.account.organizationId,req.validated.params.event,req.validated.body.enabled]);
    res.sendStatus(204);
  });
smtpRoutes.get('/logs', validate(z.object({page:z.coerce.number().int().min(1).max(100000).default(1)}),'query'), async (req,res) => {
  const org = req.account.organizationId;
  const offset = (req.validated.query.page-1)*20;
  const [[{ total }]] = await pool.execute('SELECT COUNT(*) AS total FROM email_logs WHERE organization_id=?',[org]);
  const [rows] = await pool.execute(`SELECT id,recipient,event_type AS event,subject,status,error_message AS error,sent_at AS sentAt
    FROM email_logs WHERE organization_id=? ORDER BY id DESC LIMIT 20 OFFSET ?`,[org,offset]);
  respond(res,{ rows,total:Number(total) });
});
