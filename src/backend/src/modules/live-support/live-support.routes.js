import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { idSchema } from '../categories/category.validator.js';
import { requirePermission } from '../organizations/permissions.js';
import { discardFailedUpload, prepareAttachments, receiveTicket, sendStoredAttachment } from '../tickets/attachments.js';
import { canCoordinateChat, liveSupport } from './live-support.service.js';

const id = z.number().int().positive().safe();
const fileParams = idSchema.extend({ messageId: z.coerce.number().int().positive().safe(), file: z.string().regex(/^[a-f0-9]{32}$/) });
const before = z.object({ before: z.coerce.number().int().positive().safe().optional() });
const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });

function dispatcher(req, res, next) {
  if (!canCoordinateChat(req.account)) return next(new AppError(403, 'FORBIDDEN'));
  next();
}

export const liveSupportRoutes = Router();
liveSupportRoutes.get('/', requirePermission('chat:list'), async (req, res) => send(res, await liveSupport.recent(req.account, false)));
liveSupportRoutes.get('/queue', requirePermission('chat:queue'), dispatcher, async (req, res) => send(res, await liveSupport.recent(req.account, true)));
liveSupportRoutes.get('/tickets/:id', requirePermission('chat:view'), requirePermission('ticket:view'), validate(idSchema, 'params'), validate(before, 'query'),
  async (req, res) => send(res, await liveSupport.transcript(req.account, req.validated.params.id, req.validated.query.before)));
liveSupportRoutes.get('/tickets/:id/messages/:messageId/attachments/:file', requirePermission('chat:view'), requirePermission('ticket:view'),
  validate(fileParams, 'params'), async (req, res, next) => {
    const { id, messageId, file } = req.validated.params;
    return sendStoredAttachment(await liveSupport.attachment(req.account, null, messageId, file, id), req, res, next);
  });
liveSupportRoutes.get('/:id/messages/:messageId/attachments/:file', requirePermission('chat:view'),
  validate(fileParams, 'params'), async (req, res, next) => {
    const { id, messageId, file } = req.validated.params;
    return sendStoredAttachment(await liveSupport.attachment(req.account, id, messageId, file), req, res, next);
  });
liveSupportRoutes.get('/:id/avatar', requirePermission('chat:view'), validate(idSchema, 'params'), async (req, res) => {
  const profile = await liveSupport.avatar(req.account, req.validated.params.id);
  res.set('X-Content-Type-Options', 'nosniff').type(profile.mime).send(profile.avatar);
});
liveSupportRoutes.get('/:id/context', dispatcher, requirePermission('chat:queue'), requirePermission('chat:view'),
  validate(idSchema, 'params'), async (req, res) =>
    send(res, await liveSupport.context(req.account, req.validated.params.id)));
liveSupportRoutes.get('/:id', requirePermission('chat:view'), validate(idSchema, 'params'), validate(before, 'query'),
  async (req, res) => send(res, await liveSupport.detail(req.account, req.validated.params.id, req.validated.query.before)));

liveSupportRoutes.post('/', requirePermission('chat:create'), validate(z.object({ language: z.enum(['vi', 'en']) }).strict(), 'body'),
  async (req, res) => send(res, await liveSupport.start(req.account, req.validated.body.language), 201));
liveSupportRoutes.post('/:id/typing', requirePermission('chat:edit'), validate(idSchema, 'params'),
  validate(z.object({ active: z.boolean() }).strict(), 'body'), async (req, res) => {
    await liveSupport.type(req.account, req.validated.params.id, req.validated.body.active);
    res.status(204).end();
  });
liveSupportRoutes.post('/:id/messages', requirePermission('chat:edit'), validate(idSchema, 'params'),
  receiveTicket, validate(z.object({ body: z.string().trim().max(2000) }).strict(), 'body'), async (req, res) => {
    const files = req.files ?? [];
    const { body } = req.validated.body;
    if (!body && !files.length) throw new AppError(422, 'VALIDATION_ERROR');
    const attachments = await prepareAttachments([], files, [], true);
    await liveSupport.send(req.account, req.validated.params.id, body, attachments, files);
    res.status(204).end();
  }, discardFailedUpload);

liveSupportRoutes.post('/:id/quick-reply', requirePermission('chat:edit'), validate(idSchema, 'params'),
  validate(z.object({ messageId: id, option: z.number().int().min(0).max(5) }).strict(), 'body'), async (req, res) => {
    const { messageId, option } = req.validated.body;
    await liveSupport.quickReply(req.account, req.validated.params.id, messageId, option);
    res.status(204).end();
  });

liveSupportRoutes.post('/:id/end', requirePermission('chat:edit'), validate(idSchema, 'params'), async (req, res) => {
  await liveSupport.end(req.account, req.validated.params.id);
  res.status(204).end();
});

for (const [action, guards] of [['handoff', []], ['claim', [dispatcher]], ['close', [dispatcher]]]) {
  liveSupportRoutes.post('/:id/' + action, ...guards, requirePermission(action === 'handoff' ? 'chat:edit' : 'chat:' + action), validate(idSchema, 'params'), async (req, res) => {
    await liveSupport[action](req.account, req.validated.params.id);
    res.status(204).end();
  });
}

liveSupportRoutes.post('/:id/resolve-bot', requirePermission('chat:edit'), validate(idSchema, 'params'),
  async (req, res) => {
    await liveSupport.resolveBot(req.account, req.validated.params.id);
    res.status(204).end();
  });

liveSupportRoutes.get('/:id/conversion-draft', requirePermission('chat:convert'), dispatcher, validate(idSchema, 'params'),
  async (req, res) => send(res, await liveSupport.conversionDraft(req.account, req.validated.params.id)));
liveSupportRoutes.post('/:id/convert', requirePermission('chat:convert'), dispatcher, validate(idSchema, 'params'),
  validate(z.object({ title: z.string().trim().min(1).max(200), description: z.string().trim().max(9800).optional(),
    categoryId: id, unitId: id.nullable().optional(), assigneeId: id.nullable().optional() }).strict(), 'body'),
  async (req, res) => send(res, await liveSupport.convert(req.account, req.validated.params.id, req.validated.body)));
liveSupportRoutes.post('/:id/rate', requirePermission('chat:edit'), validate(idSchema, 'params'),
  validate(z.object({ rating: z.number().int().min(1).max(5) }).strict(), 'body'), async (req, res) => {
    await liveSupport.rate(req.account, req.validated.params.id, req.validated.body.rating);
    res.status(204).end();
  });
