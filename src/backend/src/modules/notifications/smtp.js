import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from '../../configs/env.js';
import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';

const key = () => createHmac('sha256', process.env.SMTP_ENCRYPTION_KEY || config.auth.secret)
  .update('tram-ho-tro/smtp/v1').digest();

export function encryptPassword(password, organizationId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(String(organizationId)));
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

function decryptPassword(value, organizationId) {
  const data = Buffer.from(value, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(String(organizationId)));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

export async function smtpSettings(org, db = pool) {
  const [[row]] = await db.execute(`SELECT provider, host, port, secure_type AS secureType, username,
    encrypted_password AS encryptedPassword, from_email AS fromEmail, from_name AS fromName,
    is_active AS active, verified_at AS verifiedAt FROM smtp_settings WHERE organization_id=?`, [org]);
  if (row) return { ...row, source: 'DATABASE' };
  const { smtpHost, smtpPort, smtpUser, mailFrom } = config.notifications;
  return smtpHost && mailFrom ? {
    provider: 'CUSTOM', host: smtpHost, port: smtpPort, username: smtpUser,
    secureType: smtpPort === 465 ? 'TLS' : config.auth.secureCookies ? 'STARTTLS' : 'NONE',
    fromEmail: mailFrom, fromName: '', active: true, verifiedAt: null, source: 'ENV',
  } : null;
}

export function openSmtp(settings, org) {
  if (!settings?.active) throw new AppError(503, 'SMTP_UNAVAILABLE');
  const password = settings.password ?? (settings.source === 'ENV' ? config.notifications.smtpPassword :
    settings.encryptedPassword ? decryptPassword(settings.encryptedPassword, org) : undefined);
  return nodemailer.createTransport({
    host: settings.host, port: settings.port,
    secure: settings.secureType === 'TLS', requireTLS: settings.secureType === 'STARTTLS',
    auth: settings.username ? { user: settings.username, pass: password } : undefined,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    disableFileAccess: true, disableUrlAccess: true,
  });
}

export function smtpReason(error) {
  const code = /^[A-Z0-9_]{1,40}$/.test(error.code ?? '') ? error.code : 'SMTP_ERROR';
  return code + (Number.isInteger(error.responseCode) ? ' (' + error.responseCode + ')' : '');
}

export async function sendSystemMail(org, settings, recipient, event, subject, text, messageId) {
  let failure;
  try {
    const report = await openSmtp(settings, org).sendMail({
      from: { address: settings.fromEmail, name: settings.fromName }, to: recipient, subject, text,
      messageId, headers: { 'Auto-Submitted': 'auto-generated' },
    });
    if (!report.accepted.length) throw new AppError(502, 'SMTP_REJECTED');
  } catch (error) {
    failure = error;
  }
  await pool.execute(
    'INSERT INTO email_logs (organization_id,recipient,event_type,subject,status,error_message) VALUES (?,?,?,?,?,?)',
    [org, recipient, event, subject.slice(0, 255), failure ? 'FAILED' : 'SENT', failure ? smtpReason(failure) : null],
  );
  if (failure) throw failure;
}
