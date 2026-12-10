import { AppError } from '../shared/errors.js';
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const malformed = err instanceof SyntaxError && err.status === 400;
  const known = err instanceof AppError;
  const code = malformed ? 'BAD_REQUEST' : known ? err.code : 'INTERNAL_ERROR';
  res.locals.monitorError = {
    code,
    fields: known && code === 'VALIDATION_ERROR' && Array.isArray(err.details)
      ? err.details.map(detail => detail.field) : [],
  };
  if (!malformed && !known && req.path.startsWith('/api/v1/')) {
    const frames = String(err.stack ?? '').split('\n').slice(1)
      .flatMap(line => line.match(/(?:file:\/\/)?\/app\/(src\/[\w/.-]+:\d+:\d+)/)?.[1] ?? [])
      .slice(0, 5);
    const cause = /^([A-Z][A-Z_\d]{2,48})$/.test(err.code) ? err.code : 'UNEXPECTED_ERROR';
    console.error('API_ERROR %s %s', cause, frames.join(' '));
  }
  res.status(malformed ? 400 : known ? err.status : 500).json({ success: false, error: {
    code,
    message: malformed ? 'JSON không hợp lệ' : known ? err.message : 'Lỗi hệ thống',
    details: known ? err.details : []
  }, requestId: req.id });
}
