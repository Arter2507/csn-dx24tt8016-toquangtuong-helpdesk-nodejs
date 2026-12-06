const stop = new Set(('a and the can lam gi khi bi duoc khong vao cach toi ban mot nhung cac cho tren cua la ve voi ' +
  'loi hong huong dan van de mo bao error sua khac phuc kiem tra help fix gap su co mat how to may').split(' '));
const entities = ['dang nhap', 'mat khau', 'may tinh xach tay', 'may tinh de ban', 'may in', 'may quet', 'may chieu', 'dien thoai', 'thiet bi', 'ket noi',
  'phan mem', 'phan cung', 'tai khoan', 'he thong', 'bao tri'];
const context = new Set(['ket noi', 'phan mem', 'phan cung', 'he thong', 'bao tri', 'thiet bi']);
const concrete = new Set(['wifi', 'email', 'internet', 'office', 'laptop', 'may in', 'may quet',
  'may chieu', 'may tinh xach tay', 'may tinh de ban', 'dien thoai']);

export function fold(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('\u0111', 'd')
    .replace(/\bwi[\s-]*fi\b/g, 'wifi').replace(/\be[\s-]*mail\b/g, 'email')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function searchTerms(query) {
  let text = ' ' + fold(query) + ' ';
  const phrases = [];
  for (const entity of entities) {
    if (!text.includes(' ' + entity + ' ')) continue;
    phrases.push(entity);
    text = text.replaceAll(' ' + entity + ' ', ' ');
  }
  return [...new Set([...phrases, ...text.trim().split(' ').filter(word => word.length > 1 && !stop.has(word))])].slice(0, 8);
}

const termsIn = column => "CONCAT(' ', REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(" +
  "REPLACE(LOWER(COALESCE(" + column + ", '')), '\u0111', 'd'), 'wi[[:space:]-]*fi', 'wifi'), " +
  "'e[[:space:]-]*mail', 'email'), '[^[:alnum:]]+', ' '), ' ') COLLATE utf8mb4_0900_ai_ci";
const title = termsIn('a.title');
const tags = termsIn('CAST(a.tags AS CHAR CHARACTER SET utf8mb4)');
const category = termsIn('c.name');
const body = termsIn('a.body');
const signal = '(' + title + ' LIKE ? OR ' + tags + ' LIKE ?)';
const major = '(' + signal + ' OR ' + category + ' LIKE ?)';
const pattern = term => '% ' + term + ' %';

export function articleSearch(query) {
  const errorCode = query.match(/\bERR_[A-Z0-9_]+\b/i)?.[0];
  if (errorCode) {
    return { where: 'a.error_code = ?', args: [errorCode], score: '100', rank: '', rankArgs: [] };
  }
  const tokens = searchTerms(query);
  if (!tokens.length) return { where: 'FALSE', args: [], score: '0', rank: '', rankArgs: [] };
  const specific = tokens.filter(token => !context.has(token));
  const named = specific.filter(token => concrete.has(token));
  const required = named.length ? named : specific.length ? specific : tokens;
  const score = tokens.map(() => '(10 * ' + signal + ' + 5 * (' + category +
    ' LIKE ?) + 2 * (' + body + ' LIKE ?))').join(' + ');
  return {
    where: '(' + required.map(() => major).join(' OR ') + ')',
    args: required.flatMap(token => Array(3).fill(pattern(token))),
    score, rank: '(' + score + ') DESC, ',
    rankArgs: tokens.flatMap(token => Array(4).fill(pattern(token))),
  };
}

export async function relevantArticle(db, org, query, preferredId, { importedFaqOnly = false } = {}) {
  const search = articleSearch(query);
  if (!search.args.length) return null;
  const imported = importedFaqOnly ? "AND a.content_type='FAQ' AND a.external_id IS NOT NULL " : '';
  const [rows] = await db.execute(
    'SELECT a.id, (' + search.score + ') AS points FROM knowledge_articles a ' +
    'LEFT JOIN categories c ON c.id=a.category_id WHERE a.organization_id=? AND a.archived_at IS NULL ' +
    "AND a.status='PUBLISHED' AND a.visibility='PUBLIC' " + imported + "AND " + search.where +
    ' ORDER BY (a.id = ?) DESC, points DESC LIMIT 2',
    [...search.rankArgs, org, ...search.args, preferredId ?? 0],
  );
  const [first, second] = rows;
  return first && (!importedFaqOnly || first.points >= 10) && (first.id === preferredId || !second || first.points > second.points)
    ? Number(first.id) : null;
}
