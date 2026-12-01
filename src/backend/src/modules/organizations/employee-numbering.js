import { z } from 'zod';
import { AppError } from '../../shared/errors.js';

const defaultRule = { prefix: 'NV-', digits: 4, nextNumber: 1, departmentPrefix: false };

export const employeeNumberRule = z.object({
  prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{0,10}$/),
  digits: z.number().int().min(1).max(9),
  nextNumber: z.number().int().min(1).max(999999999),
  departmentPrefix: z.boolean(),
}).strict();

export async function readEmployeeRule(connection, organizationId) {
  const [[row]] = await connection.execute(
    'SELECT employee_number_rule AS rule FROM organizations WHERE id = ?', [organizationId],
  );
  return row?.rule ?? { ...defaultRule };
}

export function storeEmployeeRule(connection, organizationId, rule) {
  return connection.execute('UPDATE organizations SET employee_number_rule = ? WHERE id = ?',
    [JSON.stringify(rule), organizationId]);
}

// Called while the organization row is locked.
export async function allocateEmployeeCode(connection, organizationId, unitId) {
  const rule = await readEmployeeRule(connection, organizationId);
  let prefix = rule.prefix;
  if (rule.departmentPrefix && unitId !== null) {
    const [[unit]] = await connection.execute('SELECT code FROM organization_units WHERE id = ? AND organization_id = ?', [unitId, organizationId]);
    if (unit) prefix = unit.code + '-';
  }
  for (let next = rule.nextNumber; next <= 999999999; next++) {
    const code = prefix + String(next).padStart(rule.digits, '0');
    const [[existing]] = await connection.execute(
      'SELECT user_id FROM organization_members WHERE organization_id = ? AND employee_code = ?', [organizationId, code],
    );
    if (existing) continue;
    await storeEmployeeRule(connection, organizationId, { ...rule, nextNumber: next + 1 });
    return code;
  }
  throw new AppError(409, 'EMPLOYEE_NUMBER_EXHAUSTED');
}
