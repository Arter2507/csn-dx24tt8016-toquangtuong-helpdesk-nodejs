import { AppError } from '../../shared/errors.js';

const quote = name => '\x60' + name.replaceAll('\x60', '\x60\x60') + '\x60';
const tuple = values => JSON.stringify(values.map(value => String(value)));

export async function assertRestoreForeignKeys(conn, data, included) {
  const [columns] = await conn.query(
    'SELECT k.TABLE_NAME AS source, k.CONSTRAINT_NAME AS name, k.COLUMN_NAME AS sourceColumn, '
    + 'k.REFERENCED_TABLE_NAME AS target, k.REFERENCED_COLUMN_NAME AS targetColumn, r.DELETE_RULE AS deleteRule '
    + 'FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r '
    + 'ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME '
    + 'AND r.TABLE_NAME = k.TABLE_NAME WHERE k.TABLE_SCHEMA = DATABASE() '
    + 'AND k.REFERENCED_TABLE_SCHEMA = DATABASE() ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION',
  );
  const keys = new Map();
  for (const column of columns) {
    const id = column.source + '.' + column.name;
    if (!keys.has(id)) keys.set(id, []);
    keys.get(id).push(column);
  }
  for (const [id, parts] of keys) {
    const [{ source, target, deleteRule }] = parts;
    const sourceColumns = parts.map(part => part.sourceColumn);
    const targetColumns = parts.map(part => part.targetColumn);
    const fail = () => new AppError(422, 'RESTORE_FOREIGN_KEY', 'Bản sao vi phạm khóa ngoại ' + id);
    if (included.includes(source)) {
      const targets = included.includes(target) ? data[target] : (await conn.query(
        'SELECT ' + targetColumns.map(quote).join(',') + ' FROM ' + quote(target) + ' FOR SHARE',
      ))[0];
      const present = new Set(targets.map(row => tuple(targetColumns.map(column => row[column]))));
      if (data[source].some(row => {
        const values = sourceColumns.map(column => row[column]);
        return values.every(value => value != null) && !present.has(tuple(values));
      })) throw fail();
    } else if (included.includes(target) && ['RESTRICT', 'NO ACTION'].includes(deleteRule)) {
      const [references] = await conn.query(
        'SELECT 1 FROM ' + quote(source) + ' WHERE '
        + sourceColumns.map(column => quote(column) + ' IS NOT NULL').join(' AND ') + ' LIMIT 1 FOR SHARE',
      );
      if (references.length) throw fail();
    }
  }
}
