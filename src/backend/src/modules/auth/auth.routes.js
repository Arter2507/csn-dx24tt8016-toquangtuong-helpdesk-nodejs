import { createHash, randomBytes } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { jwtVerify, SignJWT } from 'jose';
import { Router } from 'express';
import { z } from 'zod';
import { usernameInput } from './username.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { config } from '../../configs/env.js';
import { authRepository } from './auth.repository.js';
import { activationHash, invalidActivation } from '../organizations/activation.js';
import { requirePersonalAccount } from '../organizations/permissions.js';
import { membershipHistory } from '../organizations/membership-history.js';
import { forbidden } from '../organizations/permissions.js';
import { sendPasswordChanged, sendRecoveryPassword } from '../notifications/outgoing-mail.js';
import { temporaryPassword } from './temporary-password.js';
import { mailEnabled } from '../notifications/mail-rules.js';
import { pool } from '../../database/pool.js';
export { requireAdmin } from '../organizations/permissions.js';

const accessCookie = 'tram_meo_access';
const refreshCookie = 'tram_meo_refresh';
const accessSeconds = 15 * 60;
const secret = new TextEncoder().encode(config.auth.secret);
const claims = { issuer: 'tram-meo', audience: 'tram-meo-web', algorithms: ['HS256'] };
const attempts = new Map();
const writeOrigins = new Set([config.auth.origin]);
const loopback = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.exec(config.auth.origin);
if (process.env.NODE_ENV === 'development' && loopback) {
  const [, host, port = ''] = loopback;
  writeOrigins.add('http://' + (host === 'localhost' ? '127.0.0.1' : 'localhost') + port);
}
if (config.dataSource === 'mysql' && (secret.length < 32 || !Number.isSafeInteger(config.auth.refreshDays)
  || config.auth.refreshDays < 1 || config.auth.refreshDays > 30)) {
  throw new Error('MySQL cần JWT_SECRET ít nhất 32 byte và REFRESH_TOKEN_DAYS từ 1 đến 30');
}
const password = z.string().min(1).refine(value => Buffer.byteLength(value) <= 72);
export const newPassword = password.refine(value => value.length >= 8);
function checkPasswordComplexity(value) {
  if (!/\p{Lu}/u.test(value) || !/\p{Ll}/u.test(value) || !/[0-9]/.test(value)) {
    throw new AppError(422, 'PASSWORD_COMPLEXITY');
  }
}
const digest = value => createHash('sha256').update(value).digest('hex');
const refreshToken = () => randomBytes(32).toString('hex');
const unauthorized = () => new AppError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập');

const cookies = { httpOnly: true, secure: config.auth.secureCookies, sameSite: 'strict' };
const accessOptions = { ...cookies, path: '/api/v1' };
const refreshOptions = { ...cookies, path: '/api/v1/auth' };

function cookie(req, name) {
  return req.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
}

function readRefresh(req) {
  const token = cookie(req, refreshCookie);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

async function readAccess(req) {
  const token = cookie(req, accessCookie);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, claims);
    if (/^\d+$/.test(payload.sid) && /^\d+$/.test(payload.sub)) {
      return { id: payload.sid, userId: payload.sub };
    }
  } catch {
    // A missing or expired session is handled by the refresh endpoint.
  }
  return null;
}

async function issue(res, sessionId, account, token) {
  const access = await new SignJWT({ sid: String(sessionId) })
    .setProtectedHeader({ alg: 'HS256' }).setIssuer(claims.issuer).setAudience(claims.audience)
    .setSubject(String(account.id)).setIssuedAt().setExpirationTime('15m').sign(secret);
  res.cookie(accessCookie, access, { ...accessOptions, maxAge: accessSeconds * 1000 });
  res.cookie(refreshCookie, token, { ...refreshOptions, maxAge: config.auth.refreshDays * 86400000 });
  res.json({ success: true, data: account, meta: null });
}

function clearCookies(res) {
  res.clearCookie(accessCookie, accessOptions);
  res.clearCookie(refreshCookie, refreshOptions);
}

export function sameOrigin(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !writeOrigins.has(req.get('Origin'))) {
    return next(forbidden());
  }
  next();
}

export async function currentAccount(req) {
  const session = await readAccess(req);
  return session ? authRepository.session(session.id, session.userId) : null;
}

export async function requireAccount(req, res, next) {
  const user = await currentAccount(req);
  if (!user) throw unauthorized();
  req.account = user;
  next();
}

export const authRoutes = Router();
authRoutes.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function checkRate(req, res, operation, limit) {
  const now = Date.now();
  for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address);
  const address = operation + ':' + req.ip;
  const attempt = attempts.get(address) ?? { count: 0, until: now + accessSeconds * 1000 };
  if (attempt.count >= limit) {
    res.set('Retry-After', String(Math.ceil((attempt.until - now) / 1000)));
    throw new AppError(429, 'LOGIN_LIMIT', 'Bạn đã thử đăng nhập quá nhiều lần');
  }
  attempt.count++;
  attempts.set(address, attempt);
  return attempt;
}

const emailInput = z.email().max(254).transform(value => value.toLowerCase());

authRoutes.post('/forgot-password', validate(z.object({ email: emailInput }).strict(), 'body'), async (req, res) => {
  checkRate(req, res, 'forgot-password', 5);
  const [[{ id: org } = {}]] = await pool.query('SELECT id FROM organizations ORDER BY id LIMIT 1');
  if (!org || !await mailEnabled(org,'PASSWORD')) throw new AppError(503, 'PASSWORD_RECOVERY_UNAVAILABLE');
  const { email } = req.validated.body;
  const temporary = temporaryPassword();
  void hash(temporary, 12).then(passwordHash =>
    authRepository.issueRecovery(email, passwordHash, async organization => {
      const target = organization ?? org;
      if (!await mailEnabled(target, 'PASSWORD')) return false;
      await sendRecoveryPassword(email, temporary, target);
      return true;
    }),
  ).catch(error => console.warn('Không gửi được email khôi phục mật khẩu', error.code ?? 'MAIL_ERROR'));
  res.status(202).json({ success: true, data: null, meta: null });
});

authRoutes.post('/reset-password', validate(z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: newPassword,
}).strict(), 'body'), async (req, res) => {
  checkRate(req, res, 'reset-password', 10);
  const { token, password } = req.validated.body;
  const account = await authRepository.resetPassword(digest(token), await hash(password, 12));
  if (!account) throw new AppError(422, 'PASSWORD_RESET_INVALID');
  if (account.organizationId) void sendPasswordChanged(account.email, account.organizationId)
    .catch(error => console.warn('Không gửi được thông báo mật khẩu', error.code ?? 'MAIL_ERROR'));
  clearCookies(res);
  res.status(204).end();
});

authRoutes.post('/register', validate(z.object({
  email: emailInput, fullName: z.string().trim().min(1).max(150), password: newPassword,
}).strict(), 'body'), async (req, res) => {
  checkRate(req, res, 'register', 10);
  const input = req.validated.body;
  await authRepository.register(input, await hash(input.password, 12));
  res.status(201).json({ success: true, data: { status: 'UNASSIGNED' }, meta: null });
});

authRoutes.post('/activate', validate(z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: newPassword.optional(),
}).strict(), 'body'), async (req, res) => {
  checkRate(req, res, 'activate', 15);
  const input = req.validated.body;
  if (!await authRepository.activate(activationHash(input.token), input.password ? await hash(input.password, 12) : null)) {
    throw invalidActivation();
  }
  if (!input.password) clearCookies(res);
  res.status(204).end();
});

const loginInput = z.union([
  z.object({ identifier: z.union([emailInput, usernameInput]), password }).strict(),
  z.object({ email: emailInput, password }).strict(),
]);
authRoutes.post('/login', validate(loginInput, 'body'), async (req, res) => {
  const attempt = checkRate(req, res, 'login', 30);
  const { identifier, email, password: supplied } = req.validated.body;
  const credentials = await authRepository.credentials(identifier ?? email);
  const matches = await compare(supplied, credentials?.passwordHash ?? '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');
  const account = matches && credentials ? await authRepository.account(credentials.id) : null;
  if (!account) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu chưa đúng');
  const refresh = refreshToken();
  const session = await authRepository.create(account.id, credentials.passwordHash, digest(refresh), config.auth.refreshDays);
  if (!session) throw unauthorized();
  attempt.count--;
  await issue(res, session, account, refresh);
});

authRoutes.post('/refresh', async (req, res) => {
  const current = readRefresh(req);
  if (!current) throw unauthorized();
  const refresh = refreshToken();
  const session = await authRepository.rotate(current, digest(refresh));
  if (!session) throw unauthorized();
  const account = await authRepository.session(session.id, session.userId);
  if (!account) throw unauthorized();
  await issue(res, session.id, account, refresh);
});

authRoutes.post('/logout', async (req, res) => {
  await authRepository.revoke(readRefresh(req), await readAccess(req));
  clearCookies(res);
  res.status(204).end();
});

authRoutes.get('/me', requireAccount, (req, res) => {
  res.json({ success: true, data: req.account, meta: null });
});

authRoutes.get('/my-organizations', requireAccount, requirePersonalAccount, validate(z.object({
  page: z.coerce.number().int().positive().max(100000).default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(10),
}).strict(), 'query'), async (req, res) => {
  const { page, pageSize } = req.validated.query;
  res.json(await membershipHistory(req.account.id, page, pageSize));
});

authRoutes.patch('/me', requireAccount, validate(z.object({
  fullName: z.string().trim().min(1).max(150),
  email: z.email().max(254).transform(value => value.toLowerCase()),
}).strict(), 'body'), async (req, res) => {
  if (req.account.mustChangePassword) throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED');
  if (req.validated.body.email !== req.account.email) throw forbidden();
  const account = await authRepository.updateProfile(req.account.id, req.validated.body);
  if (!account) throw unauthorized();
  res.json({ success: true, data: account, meta: null });
});

authRoutes.patch('/me/password', requireAccount, validate(z.object({
  currentPassword: password,
  newPassword,
}).strict(), 'body'), async (req, res) => {
  if (req.account.mustChangePassword) throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED');
  const { currentPassword, newPassword: nextPassword } = req.validated.body;
  const credentials = await authRepository.credentials(req.account.email);
  if (!credentials || !await compare(currentPassword, credentials.passwordHash)) {
    throw new AppError(422, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại chưa đúng');
  }
  if (nextPassword === currentPassword) throw new AppError(422, 'PASSWORD_REUSED');
  checkPasswordComplexity(nextPassword);
  if (!await authRepository.changePassword(req.account.id, credentials.passwordHash, await hash(nextPassword, 12))) {
    throw new AppError(409, 'CONFLICT', 'Thông tin tài khoản đã thay đổi');
  }
  if (req.account.organizationId) {
    void sendPasswordChanged(req.account.email, req.account.organizationId).catch(error => {
      console.warn('Không gửi được thông báo mật khẩu', error.code ?? 'MAIL_ERROR');
    });
  }
  clearCookies(res);
  res.status(204).end();
});

authRoutes.post('/complete-password-change', requireAccount, validate(z.object({
  password: newPassword,
}).strict(), 'body'), async (req, res) => {
  if (!req.account.mustChangePassword) throw new AppError(409, 'CONFLICT');
  const value = req.validated.body.password;
  checkPasswordComplexity(value);
  const credentials = await authRepository.temporaryCredentials(await readAccess(req));
  if (!credentials) throw unauthorized();
  if (await compare(value, credentials.passwordHash)) throw new AppError(422, 'PASSWORD_REUSED');
  const nextHash = await hash(value, 12);
  if (!await authRepository.changePassword(req.account.id, credentials.passwordHash, nextHash, true)) {
    throw new AppError(409, 'CONFLICT');
  }
  clearCookies(res);
  const refresh = refreshToken();
  const account = await authRepository.account(req.account.id);
  const session = account && await authRepository.create(account.id, nextHash, digest(refresh), config.auth.refreshDays);
  if (!session) throw unauthorized();
  await issue(res, session, account, refresh);
});
