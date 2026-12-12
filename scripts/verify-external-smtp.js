import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { base, client, loginAdmin, qaContainers } from './production-qa.mjs';

const {
  SMTP_HOST, SMTP_PORT = '587', SMTP_USER, SMTP_PASSWORD, MAIL_FROM,
  QA_SMTP_TEST_TO, QA_SMTP_ACTIVATION_TO, QA_SMTP_RECOVERY_TO, QA_SMTP_RECEIPT_DIR,
} = process.env;
const port = Number(SMTP_PORT);
const recipients = { TEST: QA_SMTP_TEST_TO, ACTIVATION: QA_SMTP_ACTIVATION_TO, PASSWORD: QA_SMTP_RECOVERY_TO };
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !email.test(MAIL_FROM ?? '') || ![465, 587].includes(port)
    || Object.values(recipients).some(value => !email.test(value ?? ''))
    || QA_SMTP_ACTIVATION_TO.toLowerCase() === QA_SMTP_RECOVERY_TO.toLowerCase()) {
  throw new Error('Cần cấu hình SMTP 465/587, địa chỉ gửi và hai địa chỉ tài khoản QA khác nhau.');
}
qaContainers();
const { admin } = await loginAdmin();
const recovery = client();
const settings = { provider: SMTP_HOST === 'smtp.gmail.com' ? 'GMAIL' : 'CUSTOM', host: SMTP_HOST,
  port, secureType: port === 465 ? 'TLS' : 'STARTTLS', username: SMTP_USER,
  password: SMTP_PASSWORD, fromEmail: MAIL_FROM, fromName: 'Trạm Hỗ Trợ QA' };
const write = (path, data, method = 'POST', expected = 204) => admin.request(path, { method, expected, data });
const smtpPath = '/settings/email';
const output = process.env.QA_SMTP_REPORT ?? '.tmp/smtp-result.json';
const report = { startedAt: new Date().toISOString(), host: SMTP_HOST, port, transport: settings.secureType,
  connectionVerified: false, smtpAccepted: {}, mailboxReceived: {}, accountCheck: {} };
let saved = false;

async function createMember(address, kind) {
  return (await write('/users', { email: address, fullName: 'QA SMTP ' + kind, role: 'USER' }, 'POST', 201)).data;
}

async function logs(afterId, timeout = 30000) {
  const end = Date.now() + timeout;
  let matches = [];
  while (Date.now() < end) {
    const response = await admin.request(smtpPath + '/logs');
    matches = response.data.rows.filter(row => row.id > afterId && recipients[row.event]?.toLowerCase() === row.recipient.toLowerCase());
    if (Object.keys(recipients).every(event => matches.some(row => row.event === event))) break;
    await wait(1000);
  }
  return matches;
}

async function receiptProof() {
  if (!QA_SMTP_RECEIPT_DIR) return;
  const requireBackend = createRequire(new URL('../src/backend/package.json', import.meta.url));
  const { simpleParser } = requireBackend('mailparser');
  const receipt = {};
  for (const event of Object.keys(recipients)) {
    const message = await simpleParser(await readFile(join(QA_SMTP_RECEIPT_DIR, event + '.eml')));
    const targets = message.to?.value ?? [];
    if (!targets.some(target => target.address.toLowerCase() === recipients[event].toLowerCase())
        || !message.messageId || !message.date || +message.date < Date.parse(report.startedAt) - 5000
        || message.subject !== report.smtpAccepted[event].subject) throw new Error('Bằng chứng hộp thư không khớp sự kiện ' + event);
    receipt[event] = { id: message.messageId, date: message.date.toISOString(), text: message.text ?? '' };
    report.mailboxReceived[event] = true;
  }
  const passwordFrom = message => /(?:Temporary password|Mật khẩu tạm thời):\s*([\w-]{10})(?![\w-])/i.exec(message)?.[1];
  const token = /\/activate#token=([a-f0-9]{64})/.exec(receipt.ACTIVATION.text)?.[1];
  const activationPassword = passwordFrom(receipt.ACTIVATION.text);
  const recoveryPassword = passwordFrom(receipt.PASSWORD.text);
  if (!token || !activationPassword || !recoveryPassword) throw new Error('Email thiếu liên kết kích hoạt hoặc mật khẩu tạm thời.');
  const activation = client();
  try {
    await activation.request('/auth/activate', { method: 'POST', expected: 204, data: { token } });
    const activated = await activation.login(QA_SMTP_ACTIVATION_TO, activationPassword);
    const restored = await recovery.login(QA_SMTP_RECOVERY_TO, recoveryPassword);
    report.accountCheck = { activation: activated.data.mustChangePassword === true, recovery: restored.data.mustChangePassword === true };
    if (!report.accountCheck.activation || !report.accountCheck.recovery) throw new Error('Phiên tạm thiếu yêu cầu đổi mật khẩu.');
  } finally {
    await activation.logout();
  }
}

try {
  const existing = (await admin.request(smtpPath)).data;
  if (existing?.source === 'DATABASE') throw new Error('Dùng tổ chức QA chưa lưu cấu hình SMTP trong database.');
  await write(smtpPath, settings, 'PUT');
  saved = true;
  await write(smtpPath + '/verify', {});
  report.connectionVerified = true;

  const before = (await admin.request(smtpPath + '/logs')).data.rows[0]?.id ?? 0;
  await write(smtpPath + '/test', { recipient: QA_SMTP_TEST_TO });
  const activation = await createMember(QA_SMTP_ACTIVATION_TO, 'kích hoạt');
  const invitation = await write('/users/' + activation.id + '/invitation', { sendEmail: true }, 'POST', 200);
  if (invitation.data.delivery !== 'SENT') throw new Error('Không gửi được thư kích hoạt.');

  const user = await createMember(QA_SMTP_RECOVERY_TO, 'khôi phục');
  const token = new URLSearchParams(new URL(user.invitation.path, base).hash.slice(1)).get('token');
  await recovery.request('/auth/activate', { method: 'POST', expected: 204,
    data: { token, password: 'Qa@A9' + randomBytes(16).toString('hex') } });
  await recovery.request('/auth/forgot-password', { method: 'POST', expected: 202, data: { email: QA_SMTP_RECOVERY_TO } });

  for (const row of await logs(before)) {
    report.smtpAccepted[row.event] = { status: row.status, logId: row.id, subject: row.subject, sentAt: row.sentAt };
  }
  if (Object.keys(recipients).some(event => report.smtpAccepted[event]?.status !== 'SENT')) {
    throw new Error('Nhật ký ứng dụng chưa xác nhận đủ ba loại thư.');
  }
  if (QA_SMTP_RECEIPT_DIR) {
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      const files = await readdir(QA_SMTP_RECEIPT_DIR);
      if (Object.keys(recipients).every(event => files.includes(event + '.eml'))) break;
      await wait(1000);
    }
    await receiptProof();
  }
  console.log(QA_SMTP_RECEIPT_DIR ? 'Đã xác nhận SMTP và hộp thư cho ba loại email.' :
    'Máy chủ SMTP đã chấp nhận ba loại email. Kết quả hộp thư cần bằng chứng EML.');
} catch (error) {
  report.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  try {
    if (saved) await write(smtpPath, undefined, 'DELETE');
  } finally {
    await Promise.all([admin.logout(), recovery.logout()]);
    report.endedAt = new Date().toISOString();
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  }
}
