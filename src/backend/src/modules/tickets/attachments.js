import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { open, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import multer from 'multer';
import { config } from '../../configs/env.js';
import { AppError } from '../../shared/errors.js';

const maxFiles = 5;
const maxBytes = 50_000_000;
const persistent = config.dataSource === 'mysql';
let directory = persistent ? resolve(config.uploadDir) : undefined;

const receive = multer({
  storage: multer.diskStorage({
    destination(req, file, done) {
      try {
        ensureAttachmentDirectory();
        done(null, directory);
      } catch (error) { done(error); }
    }
  }),
  preservePath: false,
  defParamCharset: 'utf8',
  limits: { files: maxFiles, fileSize: maxBytes + 1, fields: 1, fieldSize: 100_000, fieldNestingDepth: 0 }
}).array('attachments', maxFiles);

export function ensureAttachmentDirectory() {
  if (persistent) mkdirSync(directory, { recursive: true });
  if (!directory) {
    directory = mkdtempSync(join(tmpdir(), 'helpdesk-demo-'));
    process.once('exit', () => rmSync(directory, { recursive: true, force: true }));
  }
}

export function getAttachmentPath(id) {
  return directory && typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? join(directory, id) : null;
}

export async function discardAttachments(ids) {
  if (!directory) return;
  await Promise.allSettled(ids.map(id => unlink(join(directory, id))));
}

export function receiveTicket(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  if (Number(req.get('Content-Length')) > maxBytes + 200_000) {
    return next(new AppError(413, 'ATTACHMENT_SIZE', 'Tổng dung lượng đính kèm tối đa 50 MB.'));
  }
  receive(req, res, async error => {
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_FIELD_VALUE';
      return next(new AppError(tooLarge ? 413 : 422, 'INVALID_UPLOAD',
        tooLarge ? 'Dung lượng đính kèm vượt giới hạn.' : 'Yêu cầu tải lên không hợp lệ hoặc có hơn 5 tệp.'));
    }
    if (error) return next(error.code ? error : new AppError(400, 'INVALID_UPLOAD', 'Không thể đọc dữ liệu tải lên.'));
    try {
      req.body = JSON.parse(req.body.ticket);
    } catch {
      await discardAttachments(req.files.map(file => file.filename));
      return next(new AppError(422, 'VALIDATION_ERROR', 'Thiếu thông tin yêu cầu hợp lệ.'));
    }
    next();
  });
}

export async function discardFailedUpload(error, req, res, next) {
  await discardAttachments((req.files ?? []).filter(file => !file.committed).map(file => file.filename));
  next(error);
}

export function fileType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))) return 'image/gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export async function prepareAttachments(existing, files, removed = [], allowLog = false) {
  if (removed.some(id => !existing.some(file => file.id === id))) {
    throw new AppError(422, 'INVALID_UPLOAD', 'Tệp cần gỡ không thuộc yêu cầu này.');
  }
  const kept = existing.filter(file => !removed.includes(file.id));
  if (kept.length + files.length > maxFiles) {
    throw new AppError(422, 'ATTACHMENT_COUNT', 'Mỗi yêu cầu chỉ được đính kèm tối đa 5 tệp.');
  }
  if ([...kept, ...files].reduce((total, file) => total + file.size, 0) > maxBytes) {
    throw new AppError(413, 'ATTACHMENT_SIZE', 'Tổng dung lượng đính kèm tối đa 50 MB.');
  }
  const added = [];
  for (const file of files) {
    const handle = await open(file.path, 'r');
    const header = Buffer.alloc(12);
    try { await handle.read(header, 0, header.length, 0); }
    finally { await handle.close(); }
    let type = fileType(header);
    const log = allowLog && /\.(txt|log)$/i.test(file.originalname);
    if (!type && log && file.size <= 1_000_000) {
      const text = await readFile(file.path);
      if (!text.includes(0) && Buffer.from(text.toString('utf8')).equals(text)) type = 'text/plain';
    }
    if (!type || (type !== file.mimetype && !(log && type === 'text/plain'))) {
      throw new AppError(422, 'INVALID_FILE_TYPE', 'Chỉ hỗ trợ ảnh PNG, JPEG, GIF, WebP và tệp PDF hợp lệ.');
    }
    const name = file.originalname.replace(/[\p{Cc}]/gu, '').slice(0, 180) || 'tep-dinh-kem';
    added.push({ id: file.filename, name, size: file.size, type });
  }
  return [...kept, ...added];
}

export function sendAttachment(tickets, req, res, next) {
  const ticket = tickets.find(item => item.id === Number(req.params.ticketId) && !item.archivedAt);
  return sendStoredAttachment(ticket?.attachments?.find(item => item.id === req.params.attachmentId), req, res, next);
}

export function sendStoredAttachment(file, req, res, next) {
  const path = getAttachmentPath(file?.id);
  if (!path) return next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp đính kèm.'));
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Content-Type': file.type });
  const sendError = error => {
    if (error) next(error.status === 404 ? new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp đính kèm.') : error);
  };
  if (req.query.preview === '1' && ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return res.sendFile(path, sendError);
  res.download(path, file.name, sendError);
}
