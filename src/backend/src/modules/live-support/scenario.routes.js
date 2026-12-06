import { relevantArticle } from '../knowledge/search.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { validate } from '../../middlewares/validate.js';
import { idSchema } from '../categories/category.validator.js';
import { hasPermission, requirePermission } from '../organizations/permissions.js';
import { answerFor, checkScenarioLinks, ensureScenarios, fold, matchScenario, scenarioSelect } from './bot-scenarios.js';

const id = z.number().int().positive().safe();
const nullableId = id.nullable();
const reply = z.object({
  label: z.string().trim().min(1).max(100),
  action: z.enum(['REPLY','HANDOFF','RESOLVE']),
  body: z.string().trim().max(2000).default(''),
}).strict().refine(item => item.action !== 'REPLY' || item.body.length > 0);
const input = z.object({
  name: z.string().trim().min(1).max(120),
  categoryId: nullableId,
  keywords: z.array(z.string().trim().min(1).max(60)).min(1).max(20)
    .refine(terms => terms.every(term => fold(term).length >= 2)),
  response: z.string().trim().min(1).max(2000),
  responseEn: z.string().trim().max(2000).optional(),
  articleId: nullableId,
  quickReplies: z.array(reply).max(6),
}).strict();
const send = (res, data, status = 200) => res.status(status).json({ success: true, data, meta: null });
const missing = () => new AppError(404, 'NOT_FOUND');
const conflict = () => new AppError(409, 'CONFLICT');
const writeValues = data => [data.name, data.categoryId, JSON.stringify(data.keywords), data.response,
  data.responseEn || null, data.articleId, JSON.stringify(data.quickReplies)];
const fields = 'name=?, category_id=?, keywords=?, response=?, response_en=?, article_id=?, quick_replies=?';
const read = account => {
  const manager = hasPermission(account, 'scenario:manage');
  return pool.execute(scenarioSelect + ` WHERE s.organization_id=? AND s.state<>'ARCHIVED'
    AND (? OR s.state<>'PROPOSED' OR s.author_id=?) ORDER BY s.state='PROPOSED' DESC, s.id DESC`,
  [account.organizationId, manager, account.id]);
};

export const scenarioRoutes = Router();
scenarioRoutes.use(requirePermission('scenario:list'));
scenarioRoutes.get('/', async (req, res) => {
  await ensureScenarios(req.account.organizationId);
  const [rows] = await read(req.account);
  send(res, rows);
});

scenarioRoutes.post('/simulate', requirePermission('scenario:write', 'scenario:manage'),
  validate(z.object({ scenario: input, sample: z.string().trim().min(1).max(2000), language: z.enum(['vi','en']).default('vi') }).strict(), 'body'),
  async (req, res) => {
    const { scenario, sample, language } = req.validated.body;
    await ensureScenarios(req.account.organizationId);
    const [rows] = await read(req.account);
    const draft = { ...scenario, ...await checkScenarioLinks(pool, req.account.organizationId, scenario) };
    const result = matchScenario([draft], sample);
    const winner = matchScenario(rows.filter(row => row.state === 'ACTIVE'), sample);
    const answer = result ? {
      ...answerFor(result, language),
      articleId: await relevantArticle(pool, req.account.organizationId, sample, draft.articleId),
    } : null;
    send(res, { answer, activeMatch: winner?.name ?? null });
  });

scenarioRoutes.post('/', requirePermission('scenario:write'),
  validate(input.extend({ sourceId: nullableId.optional(), sourceVersion: id.optional() }), 'body'), async (req, res) => {
    const { organizationId, id: actor } = req.account;
    const { sourceId = null, sourceVersion: expectedVersion, ...data } = req.validated.body;
    await ensureScenarios(organizationId);
    await checkScenarioLinks(pool, organizationId, data);
    const manager = hasPermission(req.account, 'scenario:manage');
    let sourceVersion = null;
    if (sourceId) {
      const [[source]] = await pool.execute("SELECT version FROM bot_scenarios WHERE id=? AND organization_id=? AND state IN ('ACTIVE','DISABLED')", [sourceId, organizationId]);
      if (!source) throw missing();
      if (expectedVersion !== undefined && expectedVersion !== source.version) throw conflict();
      sourceVersion = source.version;
    }
    const [result] = await pool.execute(`INSERT INTO bot_scenarios
      (organization_id,author_id,source_id,source_version,state,name,category_id,keywords,response,response_en,article_id,quick_replies)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [organizationId, actor, sourceId, sourceVersion, manager && !sourceId ? 'DISABLED' : 'PROPOSED', ...writeValues(data)]);
    send(res, { id: Number(result.insertId) }, 201);
  });

scenarioRoutes.put('/:id', requirePermission('scenario:write'), validate(idSchema, 'params'),
  validate(input.extend({ version: id }), 'body'), async (req, res) => {
    const { organizationId, id: actor } = req.account;
    const data = req.validated.body;
    await checkScenarioLinks(pool, organizationId, data);
    const [result] = await pool.execute(`UPDATE bot_scenarios SET ${fields}, version=version+1
      WHERE id=? AND organization_id=? AND version=? AND state<>'ARCHIVED'
      AND (? OR (state='PROPOSED' AND author_id=?))`,
    [...writeValues(data), req.validated.params.id, organizationId, data.version, hasPermission(req.account, 'scenario:manage'), actor]);
    if (!result.affectedRows) throw conflict();
    res.status(204).end();
  });

scenarioRoutes.patch('/:id/state', requirePermission('scenario:manage'), validate(idSchema, 'params'),
  validate(z.object({ version: id, state: z.enum(['ACTIVE','DISABLED','ARCHIVED']) }).strict(), 'body'), async (req, res) => {
    const org = req.account.organizationId;
    const { version, state } = req.validated.body;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[row]] = await conn.execute(scenarioSelect + " WHERE s.id=? AND s.organization_id=? AND s.state<>'ARCHIVED' FOR UPDATE OF s", [req.validated.params.id, org]);
      if (!row) throw missing();
      if (row.version !== version || (row.state === 'PROPOSED' && state === 'DISABLED')) throw conflict();
      if (state === 'ACTIVE') await checkScenarioLinks(conn, org, row);
      if (row.state === 'PROPOSED' && row.sourceId && state === 'ACTIVE') {
        const [changed] = await conn.execute(`UPDATE bot_scenarios SET ${fields}, version=version+1
          WHERE id=? AND organization_id=? AND version=? AND state IN ('ACTIVE','DISABLED')`,
        [...writeValues(row), row.sourceId, org, row.sourceVersion]);
        if (!changed.affectedRows) throw conflict();
        await conn.execute("UPDATE bot_scenarios SET state='ARCHIVED', version=version+1 WHERE id=?", [row.id]);
      } else {
        await conn.execute('UPDATE bot_scenarios SET state=?, version=version+1 WHERE id=?', [state, row.id]);
      }
      await conn.commit();
      res.status(204).end();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  });
