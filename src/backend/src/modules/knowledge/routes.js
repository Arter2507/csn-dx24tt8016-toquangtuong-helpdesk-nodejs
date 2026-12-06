import { json, Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors.js';
import { requireAccount, sameOrigin } from '../auth/auth.routes.js';
import { hasPermission, isAdmin, isTechnician, requireAdmin, requireMember, requirePermission } from '../organizations/permissions.js';
import { idSchema } from '../categories/category.validator.js';
import { fileType } from '../tickets/attachments.js';
import { registerContentTypes, resolveContentType } from './content-types.js';
import { articleSearch, searchTerms } from './search.js';
import { articleExcerpt } from './article-excerpt.js';
import { ticketsMysql } from '../tickets/mysql.repository.js';
import { unitCanProcess } from '../tickets/unit-scope.js';
import { ticketComments } from '../tickets/comments.js';

const imageLimit = 350 * 1024;
const imageSource = limit => z.string().max(Math.ceil(limit / 3) * 4 + 32).refine(src => {
    const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
    if (!match) return false;
    const bytes = Buffer.from(match[2], 'base64');
    return bytes.length <= limit && bytes.toString('base64') === match[2] && fileType(bytes) === match[1];
});
const image = z.object({ id: z.uuid(), src: imageSource(imageLimit) }).strict();

const articleTypes = ['FAQ', 'GUIDE', 'PROCEDURE', 'ANNOUNCEMENT'];
const articleStatuses = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED'];
const input = z.object({
  title: z.string().trim().min(1).max(255),
  coverImage: imageSource(2 * 1024 * 1024).nullable().optional(),
  contentTypeId: z.number().int().positive().safe().nullable().optional(),
  incidentUntil: z.iso.datetime().nullable().optional(),
  shortSummary: z.string().trim().max(500).optional(),
  featured: z.boolean().optional(),
  source: z.string().trim().max(255).nullable().optional(),
  relatedGuideId: z.number().int().positive().safe().nullable().optional(),
  faqOrder: z.number().int().min(0).max(9999).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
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
  a.visibility, a.content_type AS contentType, COALESCE(a.content_type_id, legacy.id) AS contentTypeId,
  COALESCE(ct.name, legacy.name) AS contentTypeName, a.incident_until AS incidentUntil, (a.faq_pinned_at IS NOT NULL) AS faqPinned, a.updated_at AS updatedAt, a.published_at AS publishedAt, a.status, a.author_id AS authorId, COALESCE(a.author_name, author.full_name) AS authorName,
  a.slug, a.error_code AS errorCode, a.priority, a.image_ref AS imageRef, a.external_id AS externalId, a.source,
  a.source_article_id AS sourceArticleId, a.tags,
  (a.cover_image IS NOT NULL OR COALESCE(JSON_LENGTH(a.images), 0) > 0) AS hasCover,
  a.short_summary AS shortSummary, a.featured, a.related_guide_id AS relatedGuideId, a.faq_order AS faqOrder,
  guide.title AS relatedGuideTitle, guide.content_type AS relatedGuideType,
  EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = a.author_id AND p.avatar_mime IS NOT NULL) AS authorHasAvatar,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.viewed = 1) AS views,
  (SELECT ROUND(AVG(k.helpful) * 100) FROM knowledge_article_activity k WHERE k.article_id = a.id) AS helpfulPercent,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.helpful=1) AS helpfulCount,
  (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id = a.id AND k.helpful=0) AS unhelpfulCount`;
const source = ` FROM knowledge_articles a LEFT JOIN categories c ON c.id = a.category_id
  LEFT JOIN users author ON author.id = a.author_id
  LEFT JOIN content_types ct ON ct.id=a.content_type_id AND ct.organization_id=a.organization_id
  LEFT JOIN content_types legacy ON a.content_type_id IS NULL AND legacy.organization_id=a.organization_id AND BINARY legacy.seed_key=BINARY a.content_type
  LEFT JOIN knowledge_articles guide
    ON guide.id=a.related_guide_id AND guide.organization_id=a.organization_id
    AND guide.content_type<>'FAQ' AND guide.status='PUBLISHED' AND guide.archived_at IS NULL
    AND guide.visibility='PUBLIC'`;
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
    hasCover: Boolean(row.hasCover),
    featured: Boolean(row.featured), faqPinned: Boolean(row.faqPinned),
    contentTypeId: row.contentTypeId == null ? null : Number(row.contentTypeId),
    relatedGuideId: row.relatedGuideId == null ? null : Number(row.relatedGuideId),
    tags: row.tags ?? [],
    sourceArticleId: row.sourceArticleId == null ? null : Number(row.sourceArticleId),
    ...activity(row),
    canEdit: (isAdmin(account) && hasPermission(account, 'knowledge:contribute') || (contributor && (row.status === 'PUBLISHED'
      ? Number(row.authorId) === account.id || eligible.has(Number(row.categoryId))
      : row.status === 'DRAFT' && Number(row.authorId) === account.id))),
  }));
}

async function article(id, account, includeBody = true) {
  const [[row]] = await pool.execute(select + (includeBody ? ', a.body, a.images, a.cover_image AS coverImage' : '') + source +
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
  content_type_id: z.coerce.number().int().positive().safe().optional(),
  linked_guide_type: z.enum(['GUIDE','PROCEDURE','ANNOUNCEMENT','NONE']).optional(),
  category_id: z.coerce.number().int().positive().safe().optional(),
  visibility: z.enum(['PUBLIC', 'INTERNAL']).optional(),
  scope: z.enum(['published', 'mine', 'review']).optional(),
  sort_by: z.enum(['newest', 'most_viewed', 'most_helpful']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  page_size: z.coerce.number().int().min(1).max(100).optional(),
  batch_offset: z.coerce.number().int().min(0).max(99).optional(),
  categoryId: z.coerce.number().int().positive().safe().optional(),
  publicOnly: z.enum(['true']).optional(),
  publishedOnly: z.enum(['true']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  before: z.coerce.number().int().positive().safe().optional(),
}).refine(({ page, page_size, batch_offset, before }) => page_size === undefined
  ? batch_offset === undefined
  : page !== undefined && before === undefined && (batch_offset ?? 0) < page_size,
{ path: ['page_size'] }), 'query'), async (req, res) => {
  const { q, search, type, suggestion, categoryId, category_id, visibility, scope, sort_by, page, publicOnly,
    publishedOnly, limit, before, content_type_id: dynamicType, linked_guide_type: linkedType } = req.validated.query;
  const { page_size: pageSize = limit, batch_offset: batchOffset = 0 } = req.validated.query;
  const batchLimit = Math.min(limit, pageSize - batchOffset);
  const offset = ((page ?? 1) - 1) * pageSize + batchOffset;
  const account = req.account;
  const filters = ['a.archived_at IS NULL', 'a.organization_id = ?'];
  const params = [account.organizationId];
  if (publicOnly || suggestion || !staff(account)) filters.push("a.status = 'PUBLISHED' AND a.visibility = 'PUBLIC'");
  else if (!isAdmin(account)) { filters.push("(a.status = 'PUBLISHED' OR a.author_id = ?)"); params.push(account.id); }
  if (publishedOnly) filters.push("a.status = 'PUBLISHED'");
  if (type === 'BLOG') filters.push("a.content_type <> 'FAQ'");
  else if (type) { filters.push('a.content_type = ?'); params.push(type); }
  if (dynamicType) { filters.push('COALESCE(a.content_type_id, legacy.id) = ?'); params.push(dynamicType); }
  if (type === 'FAQ' && linkedType === 'NONE') filters.push('guide.id IS NULL');
  else if (type === 'FAQ' && linkedType) {
    filters.push('guide.content_type = ?');
    params.push(linkedType);
  }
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
  const term = search ?? q;
  const relevance = term || suggestion ? articleSearch(term) : null;
  if (relevance) {
    filters.push(relevance.where);
    params.push(...relevance.args);
  }
  const where = ' WHERE ' + filters.join(' AND ');
  const sorting = {
    newest: type && type !== 'FAQ' ? 'COALESCE(a.published_at,a.updated_at) DESC, a.id DESC' : 'a.updated_at DESC, a.id DESC',
    most_viewed: 'views DESC, a.updated_at DESC, a.id DESC',
    most_helpful: 'helpfulPercent DESC, helpfulCount DESC, a.updated_at DESC, a.id DESC',
  }[sort_by] ?? 'a.id DESC';
  const priority = suggestion || term ? '' :
    type === 'FAQ' && (!sort_by || sort_by === 'newest')
      ? "a.faq_pinned_at DESC, FIELD(a.priority,'URGENT','HIGH','MEDIUM','LOW'), a.faq_order ASC, "
      : type && type !== 'FAQ' ? 'a.featured DESC, ' : '';
  const [rows] = await pool.execute(select + ', a.body' + source + where +
    ' ORDER BY ' + (suggestion || publicOnly || !sort_by ? relevance?.rank ?? '' : '') + priority + sorting +
    ' LIMIT ? OFFSET ?', [...params, ...(suggestion || publicOnly || !sort_by ? relevance?.rankArgs ?? [] : []),
      batchLimit, offset]);
  const data = await adapt(rows.map(({ body, ...row }) => ({ ...row, excerpt: row.shortSummary || articleExcerpt(body),
    readMinutes: Math.max(1, Math.ceil((body?.trim().split(/\s+/u).length ?? 0) / 200)) })), account);
  if (page === undefined) return send(res, data);
  const [[{ total }]] = await pool.execute('SELECT COUNT(*) AS total' + source + where, params);
  res.json({ success: true, data, meta: {
    page, pageSize, totalItems: Number(total), totalPages: Math.max(1, Math.ceil(total / pageSize)),
  } });
});

knowledgeRoutes.get('/link-options', validate(z.object({
  q: z.string().trim().max(200).default(''),
  type: z.literal('BLOG').optional(),
}), 'query'), async (req, res) => {
  const { q, type } = req.validated.query;
  const like = '%' + q.replace(/[!_%]/g, value => '!' + value) + '%';
  const [rows] = await pool.execute(
    "SELECT id,title FROM knowledge_articles WHERE organization_id=? AND visibility='PUBLIC' " +
    "AND status='PUBLISHED' AND archived_at IS NULL AND (? IS NULL OR content_type<>'FAQ') " +
    "AND (title LIKE ? ESCAPE '!' OR error_code LIKE ? ESCAPE '!') " +
    "ORDER BY featured DESC, updated_at DESC, id DESC LIMIT 20",
    [req.account.organizationId, type ?? null, like, like],
  );
  send(res, rows.map(row => ({ id: Number(row.id), title: row.title })));
});

knowledgeRoutes.get('/public-topics', async (req, res) => {
  const [rows] = await pool.execute(`WITH RECURSIVE branch(root_id, id) AS (
    SELECT id, id FROM categories WHERE parent_id IS NULL AND is_active=1
    UNION ALL SELECT b.root_id, c.id FROM categories c JOIN branch b ON c.parent_id=b.id WHERE c.is_active=1
  ), subtrees AS (
    SELECT root_id, JSON_ARRAYAGG(id) AS categoryIds FROM branch GROUP BY root_id
  ), ranked AS (
    SELECT b.root_id, a.id, a.title, a.slug, a.error_code AS errorCode, COUNT(*) OVER(PARTITION BY b.root_id) AS count,
      ROW_NUMBER() OVER(PARTITION BY b.root_id ORDER BY a.faq_pinned_at DESC,
        FIELD(a.priority,'URGENT','HIGH','MEDIUM','LOW'),
        (SELECT COUNT(*) FROM knowledge_article_activity k WHERE k.article_id=a.id AND k.viewed=1) DESC,
        a.faq_order, a.id) AS position
    FROM branch b JOIN knowledge_articles a ON a.category_id=b.id AND a.organization_id=?
      AND a.content_type='FAQ' AND a.visibility='PUBLIC' AND a.status='PUBLISHED' AND a.archived_at IS NULL
  )
  SELECT root.id, root.name, root.code, r.id AS articleId, r.title, r.slug, r.errorCode, r.count, s.categoryIds
  FROM subtrees s JOIN categories root ON root.id=s.root_id
  LEFT JOIN ranked r ON r.root_id=root.id AND r.position<=4
  ORDER BY root.name, r.position`, [req.account.organizationId]);
  const topics = new Map();
  for (const row of rows) {
    if (!topics.has(row.id)) topics.set(row.id, {
      id: Number(row.id), name: row.name, code: row.code, count: Number(row.count ?? 0),
      categoryIds: row.categoryIds.map(Number), articles: [],
    });
    if (row.articleId) topics.get(row.id).articles.push({ id: Number(row.articleId), title: row.title, slug: row.slug, errorCode: row.errorCode, contentType: 'FAQ' });
  }
  send(res, [...topics.values()]);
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

knowledgeRoutes.get('/:id/cover', validate(idSchema, 'params'), async (req, res) => {
  const row = await article(req.validated.params.id, req.account);
  if (!row || !mayRead(row, req.account, false)) throw missing();
  const cover = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(row.coverImage ?? row.images?.[0]?.src ?? '');
  if (!cover) throw missing();
  res.set('X-Content-Type-Options', 'nosniff').type(cover[1]).send(Buffer.from(cover[2], 'base64'));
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

knowledgeRoutes.use(json({ limit: '5mb' }));
registerContentTypes(knowledgeRoutes);

knowledgeRoutes.get('/keywords', validate(z.object({q: z.string().trim().max(200)}), 'query'), (req, res) => {
  send(res, searchTerms(req.validated.query.q));
});

knowledgeRoutes.get('/incident', async (req, res) => {
  const [[row]] = await pool.execute(`SELECT id,title,short_summary AS excerpt,content_type AS contentType,incident_until AS incidentUntil
    FROM knowledge_articles WHERE organization_id=? AND content_type='ANNOUNCEMENT' AND visibility='PUBLIC'
      AND status='PUBLISHED' AND archived_at IS NULL AND incident_until>UTC_TIMESTAMP(3)
    ORDER BY updated_at DESC LIMIT 1`, [req.account.organizationId]);
  send(res, row ?? null);
});

knowledgeRoutes.patch('/:id/faq-pin', requireAdmin, requirePermission('knowledge:review'), validate(idSchema, 'params'),
  validate(z.object({ pinned: z.boolean() }).strict(), 'body'), async (req, res) => {
    const [result] = await pool.execute(`UPDATE knowledge_articles
      SET faq_pinned_at=IF(?, UTC_TIMESTAMP(3), NULL) WHERE id=? AND organization_id=? AND content_type='FAQ'
      AND archived_at IS NULL AND status='PUBLISHED'`, [req.validated.body.pinned, req.validated.params.id, req.account.organizationId]);
    if (!result.affectedRows) throw missing();
    res.status(204).end();
  });

knowledgeRoutes.get('/:id', validate(idSchema, 'params'),
  validate(z.object({ publicOnly: z.enum(['true']).optional() }), 'query'), async (req, res) => {
  const row = await article(req.validated.params.id, req.account);
  const publicOnly = req.validated.query.publicOnly;
  if (!row || !mayRead(row, req.account, publicOnly)) throw missing();
  send(res, (await adapt([row], req.account))[0]);
});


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
async function validateArticleFields(account, data, status, current = null, coverWasEdited = true) {
  const faq = data.contentType === 'FAQ';
  if (data.incidentUntil && (data.contentType !== 'ANNOUNCEMENT' || data.visibility !== 'PUBLIC'))
    throw new AppError(422, 'KNOWLEDGE_INVALID_INCIDENT');
  if (faq) data.contentTypeId = null;
  if (faq && data.body.length > 1200) throw new AppError(422, 'FAQ_ANSWER_LENGTH');
  if (coverWasEdited && !faq && status !== 'DRAFT' && data.coverImage === null &&
      (!current || current.status !== 'PUBLISHED' || current.coverImage)) {
    throw new AppError(422, 'KNOWLEDGE_COVER_REQUIRED');
  }
  if (faq && data.relatedGuideId) {
    const [[guide]] = await pool.execute(`SELECT id FROM knowledge_articles WHERE id=? AND organization_id=?
      AND status='PUBLISHED' AND visibility='PUBLIC' AND content_type<>'FAQ' AND archived_at IS NULL`,
    [data.relatedGuideId, account.organizationId]);
    if (!guide || current?.id === data.relatedGuideId) throw new AppError(422, 'SCENARIO_INVALID_ARTICLE');
  }
}

function fields(input) {
  return [input.title, input.body, input.visibility, input.categoryId, input.contentType ?? 'GUIDE',
    input.tags === undefined ? null : JSON.stringify([...new Set(input.tags)]),
    input.images === undefined ? null : JSON.stringify(input.images),
    input.contentType !== 'FAQ' ? input.coverImage ?? null : null,
    input.contentType !== 'FAQ' ? input.shortSummary ?? '' : '',
    input.contentType !== 'FAQ' && Boolean(input.featured),
    input.contentType === 'FAQ' ? input.relatedGuideId ?? null : null,
    input.contentType === 'FAQ' ? input.faqOrder ?? 0 : 0,
    input.contentTypeId ?? null, input.incidentUntil ? new Date(input.incidentUntil) : null, input.source || null];
}
async function create(account, input, status, revision = null) {
  const automaticOrder = input.contentType === 'FAQ' && input.faqOrder === undefined;
  const conn = automaticOrder ? await pool.getConnection() : pool;
  try {
    if (automaticOrder) {
      await conn.beginTransaction();
      await conn.execute('SELECT id FROM organizations WHERE id=? FOR UPDATE', [account.organizationId]);
      const [[row]] = await conn.execute("SELECT COALESCE(MAX(faq_order),0)+1 AS nextOrder FROM knowledge_articles WHERE organization_id=? AND content_type='FAQ'", [account.organizationId]);
      input.faqOrder = row.nextOrder;
    }
    const [result] = await conn.execute(`INSERT INTO knowledge_articles
    (title,body,visibility,category_id,content_type,tags,images,cover_image,short_summary,featured,related_guide_id,faq_order,content_type_id,incident_until,source,status,organization_id,author_id,source_article_id,source_updated_at,published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(?='PUBLISHED',UTC_TIMESTAMP(3),NULL))`,
    [...fields(input), status, account.organizationId, account.id, revision?.id ?? null, revision?.updatedAt ?? null, status]);
    if (automaticOrder) await conn.commit();
    return Number(result.insertId);
  } catch (error) {
    if (automaticOrder) await conn.rollback();
    throw error;
  } finally {
    if (automaticOrder) conn.release();
  }
}

knowledgeRoutes.post('/', requirePermission('knowledge:contribute'), validate(input, 'body'), async (req, res) => {
  const payload = req.validated.body;
  await resolveContentType(req.account, payload);
  const status = draftStatus(req.account, payload.status);
  if (payload.contentType && payload.contentType !== 'FAQ' && payload.coverImage === undefined) payload.coverImage = null;
  await checkCategory(payload.categoryId);
  await validateArticleFields(req.account, payload, status);
  send(res, { id: await create(req.account, payload, status) }, 201);
});

knowledgeRoutes.put('/:id', requirePermission('knowledge:contribute'), validate(idSchema, 'params'), validate(input, 'body'), async (req, res) => {
  const account = req.account, payload = req.validated.body;
  const status = draftStatus(account, payload.status);
  const id = req.validated.params.id;
  const current = await article(id, account);
  if (!current || !mayRead(current, account, false)) throw missing();
  const typeChanged = payload.contentType && payload.contentType !== current.contentType;
  payload.contentType ??= current.contentType;
  if (payload.contentTypeId === undefined) payload.contentTypeId = typeChanged ? null : current.contentTypeId;
  if (payload.incidentUntil === undefined) payload.incidentUntil = current.incidentUntil?.toISOString() ?? null;
  await resolveContentType(account, payload, current);
  payload.tags ??= current.tags ?? [];
  const coverWasEdited = payload.coverImage !== undefined || Boolean(current.coverImage);
  payload.coverImage = payload.coverImage === undefined ? current.coverImage : payload.coverImage;
  payload.shortSummary ??= current.shortSummary;
  payload.featured ??= Boolean(current.featured);
  if (payload.source === undefined) payload.source = current.source;
  payload.relatedGuideId = payload.relatedGuideId === undefined ? current.relatedGuideId : payload.relatedGuideId;
  payload.faqOrder ??= current.faqOrder;
  await validateArticleFields(account, payload, status, current, coverWasEdited);
  await checkCategory(payload.categoryId);
  if (!isAdmin(account) && current.status === 'PUBLISHED') {
    if (Number(current.authorId) !== account.id && (!current.categoryId || !await unitCanProcess(account, current.categoryId))) throw forbidden();
    if (payload.images === undefined) payload.images = current.images ?? [];
    return send(res, { id: await create(account, payload, status, current) });
  }
  if ((!isAdmin(account) && (current.status !== 'DRAFT' || Number(current.authorId) !== account.id)) ||
      (status === 'PUBLISHED' && current.sourceArticleId)) throw conflict();
  const [result] = await pool.execute(`UPDATE knowledge_articles SET title=?, body=?, visibility=?, category_id=?, content_type=?,
    tags=?, images=COALESCE(?,images), cover_image=?, short_summary=?, featured=?, related_guide_id=?, faq_order=?, content_type_id=?, incident_until=?, source=?, status=?, published_at=IF(?='PUBLISHED', COALESCE(published_at,UTC_TIMESTAMP(3)), published_at), updated_at=UTC_TIMESTAMP(3)
    WHERE id=? AND organization_id=? AND archived_at IS NULL AND status=? AND updated_at=?`,
  [...fields(payload), status, status, id, account.organizationId, current.status, current.updatedAt]);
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
          tags=?, images=?, cover_image=?, short_summary=?, featured=?, related_guide_id=?, faq_order=?, content_type_id=?, incident_until=?, source=?, updated_at=UTC_TIMESTAMP(3)
          WHERE id=? AND organization_id=? AND status='PUBLISHED' AND archived_at IS NULL AND updated_at=?`,
        [pending.title,pending.body,pending.visibility,pending.category_id,pending.content_type,
          pending.tags == null ? null : JSON.stringify(pending.tags),
          pending.images == null ? null : JSON.stringify(pending.images), pending.cover_image, pending.short_summary, pending.featured, pending.related_guide_id, pending.faq_order, pending.content_type_id, pending.incident_until, pending.source, pending.source_article_id,org,pending.source_updated_at]);
        if (!result.affectedRows) throw conflict();
        publishedId = Number(pending.source_article_id);
        await conn.execute('UPDATE knowledge_articles SET archived_at=UTC_TIMESTAMP(3) WHERE id=?', [id]);
      } else {
        await conn.execute("UPDATE knowledge_articles SET status='PUBLISHED', published_at=COALESCE(published_at,UTC_TIMESTAMP(3)), updated_at=UTC_TIMESTAMP(3) WHERE id=?", [id]);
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
