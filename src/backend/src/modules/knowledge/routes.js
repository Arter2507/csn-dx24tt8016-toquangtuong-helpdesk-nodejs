import { json, Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { requireAccount, sameOrigin } from '../auth/auth.routes.js';
import { hasPermission, isAdmin, isTechnician, requireAdmin, requireMember, requirePermission } from '../organizations/permissions.js';
import { idSchema } from '../categories/category.validator.js';
import { fileType } from '../tickets/attachments.js';
import { articleExcerpt } from './article-excerpt.js';
import { ticketsMysql } from '../tickets/mysql.repository.js';
import { unitCanProcess } from '../tickets/unit-scope.js';
import { ticketComments } from '../tickets/comments.js';

const imageLimit = 350 * 1024;
const image = z.object({
  id: z.uuid(),
  src: z.string().max(Math.ceil(imageLimit / 3) * 4 + 32).refine(src => {
    const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
    if (!match) return false;
    const bytes = Buffer.from(match[2], 'base64');
    return bytes.length <= imageLimit && bytes.toString('base64') === match[2] && fileType(bytes) === match[1];
  }),
}).strict();

const articleTypes = ['FAQ', 'GUIDE', 'PROCEDURE', 'ANNOUNCEMENT'];
const articleStatuses = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED'];
const input = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(12000),
  categoryId: z.number().int().positive().safe(),
  visibility: z.enum(['PUBLIC', 'INTERNAL']),
  contentType: z.enum(articleTypes).optional(),
  status: z.enum(articleStatuses).optional(),
  images: z.array(image).max(3).refine(rows => new Set(rows.map(row => row.id)).size === rows.length).optional(),
}).strict();

const activityFields = `COUNT(CASE WHEN viewed=1 THEN 1 END) AS views,
  ROUND(AVG(helpful)*100) AS helpfulPercent,
  COUNT(CASE WHEN helpful=1 THEN 1 END) AS helpfulCount,
  COUNT(CASE WHEN helpful=0 THEN 1 END) AS unhelpfulCount`;
const select = `SELECT a.id, a.title, a.category_id AS categoryId, c.name AS category,
  a.visibility, a.content_type AS contentType, a.updated_at AS updatedAt, a.status, a.author_id AS authorId, author.full_name AS authorName,
  a.source_article_id AS sourceArticleId,
  EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = a.author_id AND p.avatar_mime IS NOT NULL) AS authorHasAvatar,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.viewed = 1) AS views,
  (SELECT ROUND(AVG(k.helpful) * 100) FROM knowledge_article_activity k WHERE k.article_id = a.id) AS helpfulPercent,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.helpful=1) AS helpfulCount,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.helpful=0) AS unhelpfulCount`;
const source = ' FROM knowledge_articles a LEFT JOIN categories c ON c.id = a.category_id LEFT JOIN users author ON author.id = a.author_id';
const activity = row => ({
  views: Number(row.views),
  helpfulPercent: row.helpfulPercent == null ? null : Number(row.helpfulPercent),
  helpfulCount: Number(row.helpfulCount),
  unhelpfulCount: Number(row.unhelpfulCount),
});
const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });
const missing = () => new AppError(404, 'NOT_FOUND');
const forbidden = () => new AppError(403, 'FORBIDDEN');
const conflict = () => new AppError(409, 'CONFLICT');
const staff = account => isAdmin(account) || isTechnician(account);
const mayRead = (row, account, publicOnly) => row.status === 'PUBLISHED'
  ? row.visibility === 'PUBLIC' || (!publicOnly && staff(account))
  : !publicOnly && (isAdmin(account) || (isTechnician(account) && Number(row.authorId) === account.id));

async function adapt(rows, account) {
  const contributor = isTechnician(account) && hasPermission(account, 'knowledge:contribute');
  const eligible = new Set();
  if (contributor) {
    const distinct = [...new Set(rows.filter(row => row.status === 'PUBLISHED' && row.categoryId).map(row => Number(row.categoryId)))];
    await Promise.all(distinct.map(async id => {
      if (await unitCanProcess(account, id)) eligible.add(id);
    }));
  }
  return rows.map(row => ({
    ...row, id: Number(row.id), categoryId: row.categoryId == null ? null : Number(row.categoryId),
    authorId: row.authorId == null ? null : Number(row.authorId),
    authorHasAvatar: Boolean(row.authorHasAvatar),
    sourceArticleId: row.sourceArticleId == null ? null : Number(row.sourceArticleId),
    ...activity(row),
    canEdit: (isAdmin(account) && hasPermission(account, 'knowledge:contribute') || (contributor && (row.status === 'PUBLISHED'
      ? Number(row.authorId) === account.id || eligible.has(Number(row.categoryId))
      : row.status === 'DRAFT' && Number(row.authorId) === account.id))),
  }));
}

async function article(id, account, includeBody = true) {
  const [[row]] = await pool.execute(select + (includeBody ? ', a.body, a.images' : '') + source +
    ' WHERE a.id = ? AND a.organization_id = ? AND a.archived_at IS NULL', [id, account.organizationId]);
  return row;
}

export const knowledgeRoutes = Router();
knowledgeRoutes.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
knowledgeRoutes.use(sameOrigin, requireAccount, requireMember, requirePermission('knowledge:list'));

knowledgeRoutes.get('/', validate(z.object({
  q: z.string().trim().max(200).default(''),
  search: z.string().trim().max(200).optional(),
  type: z.enum([...articleTypes, 'BLOG']).optional(),
  suggestion: z.literal('true').optional(),
  category_id: z.coerce.number().int().positive().safe().optional(),
  visibility: z.enum(['PUBLIC', 'INTERNAL']).optional(),
  scope: z.enum(['published', 'mine', 'review']).optional(),
  sort_by: z.enum(['newest', 'most_viewed', 'most_helpful']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  categoryId: z.coerce.number().int().positive().safe().optional(),
  publicOnly: z.enum(['true']).optional(),
  publishedOnly: z.enum(['true']).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
  before: z.coerce.number().int().positive().safe().optional(),
}), 'query'), async (req, res) => {
  const { q, search, type, suggestion, categoryId, category_id, visibility, scope, sort_by, page, publicOnly,
    publishedOnly, limit, before } = req.validated.query;
  const account = req.account;
  const filters = ['a.archived_at IS NULL', 'a.organization_id = ?'];
  const params = [account.organizationId];
  if (publicOnly || !staff(account)) filters.push("a.status = 'PUBLISHED' AND a.visibility = 'PUBLIC'");
  else if (!isAdmin(account)) { filters.push("(a.status = 'PUBLISHED' OR a.author_id = ?)"); params.push(account.id); }
  if (publishedOnly) filters.push("a.status = 'PUBLISHED'");
  if (type === 'BLOG') filters.push("a.content_type <> 'FAQ'");
  else if (type) { filters.push('a.content_type = ?'); params.push(type); }
  const category = category_id ?? categoryId;
  if (category) {
    filters.push(`a.category_id IN (WITH RECURSIVE branch AS (
      SELECT id FROM categories WHERE id=?
      UNION ALL SELECT c.id FROM categories c JOIN branch b ON c.parent_id=b.id
    ) SELECT id FROM branch)`);
    params.push(category);
  }
  if (visibility) { filters.push('a.visibility = ?'); params.push(visibility); }
  if (scope === 'published') filters.push("a.status = 'PUBLISHED'");
  if (scope === 'mine') { filters.push('a.author_id = ?'); params.push(account.id); }
  if (scope === 'review') filters.push("a.status = 'PENDING_REVIEW'");
  if (before) { filters.push('a.id < ?'); params.push(before); }
  const tokens = (search ?? q).replace(/\bwi[ -]?fi\b/gi, 'Wi-Fi').match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  if (tokens.length) {
    const fulltext = 'MATCH(a.title,a.body) AGAINST (? IN NATURAL LANGUAGE MODE)';
    const fallback = tokens.map(() => "(LOCATE(?, a.title) > 0 OR LOCATE(?, a.body) > 0)").join(' AND ');
    filters.push('(' + fulltext + ' > 0 OR (' + fallback + '))');
    params.push(tokens.join(' '), ...tokens.flatMap(token => [token, token]));
  }
  const where = ' WHERE ' + filters.join(' AND ');
  const sorting = {
    newest: 'a.updated_at DESC, a.id DESC',
    most_viewed: 'views DESC, a.updated_at DESC, a.id DESC',
    most_helpful: 'helpfulPercent DESC, helpfulCount DESC, a.updated_at DESC, a.id DESC',
  }[sort_by] ?? 'a.id DESC';
  const [rows] = await pool.execute(select + ', a.body' + source + where +
    ' ORDER BY ' + (suggestion && tokens.length
      ? 'CASE WHEN LOCATE(?,a.title)>0 THEN 2 WHEN MATCH(a.title,a.body) AGAINST (? IN NATURAL LANGUAGE MODE)>0 THEN 1 ELSE 0 END DESC, ' : '') +
      sorting + ' LIMIT ? OFFSET ?', [...params,
      ...(suggestion && tokens.length ? [search ?? q, tokens.join(' ')] : []), limit, ((page ?? 1) - 1) * limit]);
  const data = await adapt(rows.map(({ body, ...row }) => ({ ...row, excerpt: articleExcerpt(body),
    readMinutes: Math.max(1, Math.ceil((body?.trim().split(/\s+/u).length ?? 0) / 200)) })), account);
  if (page === undefined) return send(res, data);
  const [[{ total }]] = await pool.execute('SELECT COUNT(*) AS total' + source + where, params);
  res.json({ success: true, data, meta: {
    page, pageSize: limit, totalItems: Number(total), totalPages: Math.max(1, Math.ceil(total / limit)),
  } });
});

knowledgeRoutes.get('/public-topics', async (req, res) => {
  const [rows] = await pool.execute(`WITH RECURSIVE branch(root_id, id) AS (
    SELECT id, id FROM categories WHERE code IN ('NETWORK','SOFTWARE','ACCOUNT','HARDWARE') AND is_active=1
    UNION ALL SELECT b.root_id, c.id FROM categories c JOIN branch b ON c.parent_id=b.id
  )
  SELECT root.id, root.code, COUNT(a.id) AS count
  FROM branch b JOIN categories root ON root.id=b.root_id
  LEFT JOIN knowledge_articles a ON a.category_id=b.id AND a.organization_id=?
    AND a.content_type='FAQ' AND a.visibility='PUBLIC' AND a.status='PUBLISHED' AND a.archived_at IS NULL
  GROUP BY root.id,root.code`, [req.account.organizationId]);
  send(res, rows.map(row => ({ id: Number(row.id), code: row.code, count: Number(row.count) })));
});

knowledgeRoutes.get('/categories', async (_req, res) => {
  const [rows] = await pool.execute('SELECT id, name FROM categories WHERE is_active = 1 ORDER BY name');
  send(res, rows.map(row => ({ id: Number(row.id), name: row.name })));
});

knowledgeRoutes.get('/from-ticket/:id', requirePermission('knowledge:contribute'), validate(idSchema, 'params'), async (req, res) => {
  const account = req.account;
  if (!staff(account)) throw forbidden();
  const ticket = await ticketsMysql.find(req.validated.params.id, account);
  if (!ticket || !['RESOLVED', 'CLOSED'].includes(ticket.status) ||
    (!isAdmin(account) && (ticket.assigneeId !== account.id || !ticket.canProcess))) throw missing();
  const resolution = ticket.history.filter(event => event.status === 'RESOLVED').at(-1)?.note;
  send(res, {
    title: ticket.title,
    body: [ticket.description, resolution].filter(Boolean).join('\n\n').slice(0,12000),
    categoryId: ticket.categoryId, visibility: 'INTERNAL', images: [],
  });
});

knowledgeRoutes.get('/:id/author-avatar', validate(idSchema, 'params'), async (req, res) => {
  const row = await article(req.validated.params.id, req.account, false);
  if (!row?.authorHasAvatar || !mayRead(row, req.account, false)) throw missing();
  const [[profile]] = await pool.execute(`SELECT p.avatar, p.avatar_mime AS mime
    FROM user_profiles p JOIN organization_members m ON m.user_id=p.user_id
    WHERE p.user_id=? AND m.organization_id=?`, [row.authorId, req.account.organizationId]);
  if (!profile?.avatar) throw missing();
  res.set('X-Content-Type-Options', 'nosniff').type(profile.mime).send(profile.avatar);
});

knowledgeRoutes.get('/:id', validate(idSchema, 'params'),
  validate(z.object({ publicOnly: z.enum(['true']).optional() }), 'query'), async (req, res) => {
  const row = await article(req.validated.params.id, req.account);
  const publicOnly = req.validated.query.publicOnly;
  if (!row || !mayRead(row, req.account, publicOnly)) throw missing();
  send(res, (await adapt([row], req.account))[0]);
});

knowledgeRoutes.use(json({ limit: '1500kb' }));
knowledgeRoutes.post('/:id/activity', validate(idSchema, 'params'),
  validate(z.object({ helpful: z.boolean().optional() }).strict(), 'body'), async (req, res) => {
    const { id } = req.validated.params;
    const row = await article(id, req.account, false);
    if (!row || row.status !== 'PUBLISHED' || !mayRead(row, req.account, false)) throw missing();
    const vote = req.validated.body.helpful ?? null;
    await pool.execute(`INSERT INTO knowledge_article_activity (article_id, user_id, viewed, helpful)
      VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE viewed = 1, helpful = COALESCE(?, helpful)`,
    [id, req.account.id, vote, vote]);
    const [[data]] = await pool.execute('SELECT ' + activityFields +
      ' FROM knowledge_article_activity WHERE article_id = ?', [id]);
    send(res, activity(data));
  });

knowledgeRoutes.get('/:id/feedback', requirePermission('knowledge:contribute'), validate(idSchema, 'params'), async (req, res) => {
  const { id } = req.validated.params;
  const row = await article(id, req.account, false);
  if (!row || !mayRead(row, req.account, false)) throw missing();
  if (!(await adapt([row], req.account))[0].canEdit) throw forbidden();
  const [rows] = await pool.execute(`SELECT f.user_id AS userId, f.reason, f.body, f.updated_at AS updatedAt
    FROM knowledge_article_feedback f WHERE f.article_id=? ORDER BY f.updated_at DESC, f.user_id DESC LIMIT 100`, [id]);
  send(res, rows);
});

knowledgeRoutes.post('/:id/feedback', validate(idSchema, 'params'),
  validate(z.object({ reason: z.enum(['OUTDATED','UNCLEAR','STILL_FAILS']), body: z.string().trim().max(1000) }).strict(), 'body'),
  async (req, res) => {
    const { id } = req.validated.params;
    const { reason, body } = req.validated.body;
    const row = await article(id, req.account, false);
    if (!row || row.status !== 'PUBLISHED' || !mayRead(row, req.account, false)) throw missing();
    await pool.execute(`INSERT INTO knowledge_article_feedback (article_id, user_id, reason, body)
      VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE reason=?, body=?, updated_at=UTC_TIMESTAMP(3)`,
    [id, req.account.id, reason, body, reason, body]);
    res.status(204).end();
  });

knowledgeRoutes.post('/:id/share', requirePermission('knowledge:contribute'), validate(idSchema, 'params'),
  validate(z.object({ ticketId: z.number().int().positive().safe() }).strict(), 'body'), async (req, res) => {
    if (!staff(req.account)) throw forbidden();
    const guide = await article(req.validated.params.id, req.account, false);
    if (!guide || guide.status !== 'PUBLISHED' || !mayRead(guide, req.account, false)) throw missing();
    req.params.ticketId = String(req.validated.body.ticketId);
    req.body = { body: guide.title + '\n/knowledge/' + guide.id, internal: guide.visibility === 'INTERNAL' };
    return ticketComments.shareGuide(req, res);
  });

async function checkCategory(id) {
  const [[row]] = await pool.execute('SELECT id FROM categories WHERE id = ? AND is_active = 1', [id]);
  if (!row) throw new AppError(422, 'INVALID_CATEGORY');
}
function draftStatus(account, value) {
  if (!staff(account) || (!isAdmin(account) && value === 'PUBLISHED')) throw forbidden();
  return value ?? (isAdmin(account) ? 'PUBLISHED' : 'DRAFT');
}
function fields(input) {
  return [input.title, input.body, input.visibility, input.categoryId, input.contentType ?? 'GUIDE',
    input.images === undefined ? null : JSON.stringify(input.images)];
}
async function create(account, input, status, revision = null) {
  const [result] = await pool.execute(`INSERT INTO knowledge_articles
    (title,body,visibility,category_id,content_type,images,status,organization_id,author_id,source_article_id,source_updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [...fields(input), status, account.organizationId, account.id, revision?.id ?? null, revision?.updatedAt ?? null]);
  return Number(result.insertId);
}

knowledgeRoutes.post('/', requirePermission('knowledge:contribute'), validate(input, 'body'), async (req, res) => {
  const payload = req.validated.body;
  const status = draftStatus(req.account, payload.status);
  await checkCategory(payload.categoryId);
  send(res, { id: await create(req.account, payload, status) }, 201);
});

knowledgeRoutes.put('/:id', requirePermission('knowledge:contribute'), validate(idSchema, 'params'), validate(input, 'body'), async (req, res) => {
  const account = req.account, payload = req.validated.body;
  const status = draftStatus(account, payload.status);
  const id = req.validated.params.id;
  const current = await article(id, account);
  if (!current || !mayRead(current, account, false)) throw missing();
  payload.contentType ??= current.contentType;
  await checkCategory(payload.categoryId);
  if (!isAdmin(account) && current.status === 'PUBLISHED') {
    if (Number(current.authorId) !== account.id && (!current.categoryId || !await unitCanProcess(account, current.categoryId))) throw forbidden();
    if (payload.images === undefined) payload.images = current.images ?? [];
    return send(res, { id: await create(account, payload, status, current) });
  }
  if ((!isAdmin(account) && (current.status !== 'DRAFT' || Number(current.authorId) !== account.id)) ||
      (status === 'PUBLISHED' && current.sourceArticleId)) throw conflict();
  const [result] = await pool.execute(`UPDATE knowledge_articles SET title=?, body=?, visibility=?, category_id=?, content_type=?,
    images=COALESCE(?,images), status=?, updated_at=UTC_TIMESTAMP(3)
    WHERE id=? AND organization_id=? AND archived_at IS NULL AND status=? AND updated_at=?`,
  [...fields(payload), status, id, account.organizationId, current.status, current.updatedAt]);
  if (!result.affectedRows) throw conflict();
  send(res, { id });
});

knowledgeRoutes.post('/:id/review', requireAdmin, requirePermission('knowledge:review'), validate(idSchema, 'params'),
  validate(z.object({ action: z.enum(['approve','return']) }).strict(), 'body'), async (req, res) => {
    const id = req.validated.params.id;
    const org = req.account.organizationId;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[pending]] = await conn.execute(
        "SELECT * FROM knowledge_articles WHERE id=? AND organization_id=? AND archived_at IS NULL FOR UPDATE", [id,org],
      );
      if (!pending) throw missing();
      if (pending.status !== 'PENDING_REVIEW') throw conflict();
      let publishedId = id;
      if (req.validated.body.action === 'return') {
        await conn.execute("UPDATE knowledge_articles SET status='DRAFT', updated_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
      } else if (pending.source_article_id) {
        const [result] = await conn.execute(`UPDATE knowledge_articles SET title=?, body=?, visibility=?, category_id=?, content_type=?,
          images=?, updated_at=UTC_TIMESTAMP(3)
          WHERE id=? AND organization_id=? AND status='PUBLISHED' AND archived_at IS NULL AND updated_at=?`,
        [pending.title,pending.body,pending.visibility,pending.category_id,pending.content_type,
          pending.images == null ? null : JSON.stringify(pending.images),pending.source_article_id,org,pending.source_updated_at]);
        if (!result.affectedRows) throw conflict();
        publishedId = Number(pending.source_article_id);
        await conn.execute('UPDATE knowledge_articles SET archived_at=UTC_TIMESTAMP(3) WHERE id=?', [id]);
      } else {
        await conn.execute("UPDATE knowledge_articles SET status='PUBLISHED', updated_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
      }
      await conn.commit();
      send(res, { id: publishedId });
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  });

knowledgeRoutes.delete('/:id', requireAdmin, requirePermission('knowledge:review'), validate(idSchema, 'params'), async (req, res) => {
  const [result] = await pool.execute('UPDATE knowledge_articles SET archived_at = UTC_TIMESTAMP(3) WHERE id = ? AND organization_id = ? AND archived_at IS NULL',
    [req.validated.params.id, req.account.organizationId]);
  if (!result.affectedRows) throw missing();
  res.status(204).end();
});
