import { readFileSync } from 'node:fs';
import { pool } from '../../database/pool.js';
import { AppError } from '../../shared/errors.js';
import { fold, relevantArticle } from '../knowledge/search.js';
export { fold };

export const scripts = JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'));

const names = ['Tài khoản và email', 'Mạng và Wi-Fi', 'Gửi yêu cầu hỗ trợ', 'Máy in và thiết bị ngoại vi', 'Phần mềm', 'Laptop và phần cứng'];
const keys = ['account', 'network', 'ticket', 'printer', 'software', 'hardware'];
export async function ensureScenarios(org, db = pool) {
  const [[ready]] = await db.execute("SELECT id FROM bot_scenarios WHERE organization_id=? AND seed_key='account'", [org]);
  if (ready) return;
  const [categories] = await db.execute('SELECT id, code FROM categories');
  const [accountArticleId, networkArticleId] = await Promise.all([
    relevantArticle(db, org, 'email dang nhap', null),
    relevantArticle(db, org, 'may tinh mat ket noi wifi', null),
  ]);
  await db.query(`INSERT IGNORE INTO bot_scenarios
    (organization_id, seed_key, category_id, name, keywords, response, response_en, article_id, quick_replies, state)
    VALUES ?`, [scripts.scenarios.map((row, index) => [
      org, keys[index], categories.find(item => item.code === row.category)?.id ?? null, names[index],
      JSON.stringify(row.patterns), row.responses.vi, row.responses.en,
      [accountArticleId, networkArticleId][index] ?? null,
      JSON.stringify([]), 'ACTIVE',
    ])]);
}

export const scenarioSelect = `SELECT s.id, s.name, s.category_id AS categoryId, c.name AS category,
  s.keywords, s.response, s.response_en AS responseEn, s.article_id AS articleId,
  a.title AS articleTitle, a.content_type AS articleType, a.tags AS articleKeywords, s.quick_replies AS quickReplies, s.hits, s.state,
  s.author_id AS authorId, s.source_id AS sourceId, s.source_version AS sourceVersion, s.version
  FROM bot_scenarios s LEFT JOIN categories c ON c.id=s.category_id
  LEFT JOIN knowledge_articles a ON a.id=s.article_id AND a.organization_id=s.organization_id
    AND a.visibility='PUBLIC' AND a.status='PUBLISHED' AND a.archived_at IS NULL`;

export function matchScenario(scenarios, text) {
  const normalized = ' ' + fold(text) + ' ';
  let match = null;
  let highest = 0;
  let ambiguous = false;
  for (const scenario of scenarios) {
    const terms = [...new Set(scenario.keywords.map(fold).filter(Boolean))]
      .filter(term => normalized.includes(' ' + term + ' '));
    const strength = Math.max(0, ...terms.map(term => term.split(' ').length)) * 100 + terms.length;
    if (strength > highest) {
      highest = strength;
      match = scenario;
      ambiguous = false;
    } else if (strength && strength === highest) ambiguous = true;
  }
  if (highest) return ambiguous ? null : match;
  const exactFaqMatches = scenarios.filter(scenario =>
    scenario.articleType === 'FAQ' && scenario.articleKeywords?.some(keyword => ' ' + fold(keyword) + ' ' === normalized));
  return exactFaqMatches.length === 1 ? exactFaqMatches[0] : null;
}

export function answerFor(scenario, language) {
  return {
    text: (language === 'en' ? scenario.responseEn : null) || scenario.response,
    articleId: scenario.articleTitle ? scenario.articleId : null,
    quickReplies: scenario.quickReplies,
  };
}

export async function scenarioAnswer(conn, row, body) {
  if (!fold(body)) return null;
  const [rows] = await conn.execute(scenarioSelect + " WHERE s.organization_id=? AND s.state='ACTIVE'", [row.organizationId]);
  const scenario = matchScenario(rows, body);
  if (!scenario) {
    const articleId = await relevantArticle(conn, row.organizationId, body, null, { importedFaqOnly: true });
    if (!articleId) return null;
    return {
      articleId,
      text: scripts.faqSuggestion[row.language] ?? scripts.faqSuggestion.vi,
    };
  }
  const [updated] = await conn.execute("UPDATE bot_scenarios SET hits=hits+1 WHERE id=? AND version=? AND state='ACTIVE'",
    [scenario.id, scenario.version]);
  if (!updated.affectedRows) return null;
  return {
    ...answerFor(scenario, row.language),
    articleId: await relevantArticle(conn, row.organizationId, body, scenario.articleTitle ? scenario.articleId : null),
  };
}

export async function checkScenarioLinks(db, org, input) {
  if (input.categoryId != null) {
    const [[category]] = await db.execute('SELECT id FROM categories WHERE id=? AND is_active=1', [input.categoryId]);
    if (!category) throw new AppError(422, 'INVALID_CATEGORY');
  }
  if (input.articleId != null) {
    const [[article]] = await db.execute(`SELECT title AS articleTitle, content_type AS articleType, tags AS articleKeywords FROM knowledge_articles
      WHERE id=? AND organization_id=? AND visibility='PUBLIC' AND status='PUBLISHED' AND archived_at IS NULL`,
    [input.articleId, org]);
    if (!article) throw new AppError(422, 'SCENARIO_INVALID_ARTICLE');
    return article;
  }
  return null;
}
