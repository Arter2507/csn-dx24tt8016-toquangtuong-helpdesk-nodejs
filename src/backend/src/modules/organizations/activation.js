import { pool } from '../../database/pool.js';
import { config } from '../../configs/env.js';
import { mailEnabled, sendEventMail } from '../notifications/mail-rules.js';
import { createHash, randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import { AppError } from '../../shared/errors.js';
import { temporaryPassword } from '../auth/temporary-password.js';

export const activationHash = token => createHash('sha256').update(token).digest('hex');
export const invalidActivation = () => new AppError(422, 'INVITATION_INVALID', 'Liên kết kích hoạt đã hết hạn hoặc đã được dùng');

export async function issueInvitation(connection, memberId, byEmail = false) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 86_400_000);
  const password = byEmail ? temporaryPassword() : null;
  const [result] = await connection.execute(
    'UPDATE users SET activation_token_hash = ?, activation_expires_at = ?, activation_sent_at = NULL, ' +
      'activation_password_hash = ?, must_change_password = ?, temp_password_reason = ?, temp_password_expires_at = ? ' +
      'WHERE id = ? AND is_active = 1 AND password_hash IS NULL',
    [activationHash(token), expiresAt, password ? await hash(password, 12) : null, byEmail,
      byEmail ? 'ACTIVATION' : null, byEmail ? expiresAt : null, memberId],
  );
  if (!result.affectedRows) throw invalidActivation();
  return { path: '/activate#token=' + token + (byEmail ? '&temporary=1' : ''), expiresAt, ...(byEmail ? { password } : {}) };
}

export async function deliverInvitation(org, person, invitation) {
  if (!await mailEnabled(org,'ACTIVATION')) return { delivery:'UNAVAILABLE' };
  try {
    await sendEventMail(org,'ACTIVATION',person.email,{
      name:person.fullName, url:new URL(invitation.path,config.auth.origin).href,
      password:invitation.password,
    });
    const sentAt = new Date();
    const token = new URLSearchParams(new URL(invitation.path, config.auth.origin).hash.slice(1)).get('token');
    await pool.execute('UPDATE users SET activation_sent_at=? WHERE id=? AND activation_token_hash=?',
      [sentAt,person.id,activationHash(token)]);
    return { delivery:'SENT', sentAt };
  } catch {
    return { delivery:'FAILED' };
  }
}
