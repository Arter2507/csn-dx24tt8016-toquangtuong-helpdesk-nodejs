import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { config } from '../../configs/env.js';
import { AppError } from '../../shared/errors.js';

const maxNumber = 999999999;
const defaultRule = {
  prefix: 'NV-', prefixType: 'FIXED', digits: 4, nextNumber: 1,
  numberType: 'SEQUENTIAL', departmentSuffix: false,
};

export const employeeNumberRule = z.object({
  prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{0,10}$/),
  prefixType: z.enum(['FIXED', 'INITIALS']),
  digits: z.number().int().min(1).max(9),
  nextNumber: z.number().int().min(1).max(maxNumber + 1),
  numberType: z.enum(['SEQUENTIAL', 'RANDOM']),
  departmentSuffix: z.boolean(),
}).strict();

export async function readEmployeeRule(connection, organizationId) {
  const [[row]] = await connection.execute(
    'SELECT employee_number_rule AS rule FROM organizations WHERE id = ?', [organizationId],
  );
  const { departmentPrefix, ...saved } = row?.rule ?? {};
  return {
    ...defaultRule,
    ...saved,
    departmentSuffix: saved.departmentSuffix ?? departmentPrefix ?? false,
  };
}

export function storeEmployeeRule(connection, organizationId, rule) {
  return connection.execute('UPDATE organizations SET employee_number_rule = ? WHERE id = ?',
    [JSON.stringify(rule), organizationId]);
}

function initials(fullName) {
  const words = fullName.normalize('NFKD').toUpperCase().replaceAll('Đ', 'D').replace(/\p{M}/gu, '').match(/[A-Z0-9]+/g);
  return words?.map(word => word[0]).slice(0, 20).join('') || 'NV';
}

async function availableCode(connection, organizationId, fullName, unitId) {
  const rule = await readEmployeeRule(connection, organizationId);
  const prefix = rule.prefixType === 'INITIALS' ? initials(fullName) + '-' : rule.prefix;
  let suffix = '';
  if (rule.departmentSuffix && unitId != null) {
    const [[unit]] = await connection.execute(
      'SELECT code FROM organization_units WHERE id = ? AND organization_id = ? AND is_active = 1 AND deleted_at IS NULL',
      [unitId, organizationId],
    );
    if (unit) suffix = '-' + unit.code;
  }
  const random = rule.numberType === 'RANDOM';
  const range = 10 ** rule.digits;
  // A keyed start makes random previews stable for the same inputs without reserving a code.
  const start = random
    ? createHmac('sha256', config.auth.secret)
      .update(JSON.stringify([organizationId, fullName.trim(), unitId])).digest().readUIntBE(0, 6) % range
    : rule.nextNumber;
  const end = random ? start + range - 1 : maxNumber;
  for (let index = start; index <= end; index++) {
    const number = random ? index % range : index;
    const code = prefix + String(number).padStart(rule.digits, '0') + suffix;
    const [[existing]] = await connection.execute(
      'SELECT user_id FROM organization_members WHERE organization_id = ? AND employee_code = ?', [organizationId, code],
    );
    if (!existing) return { code, rule, number };
  }
  throw new AppError(409, 'EMPLOYEE_NUMBER_EXHAUSTED');
}

export async function previewEmployeeCode(connection, organizationId, fullName, unitId) {
  return (await availableCode(connection, organizationId, fullName, unitId)).code;
}

// The member creation transaction locks the organization before claiming a code.
export async function allocateEmployeeCode(connection, organizationId, fullName, unitId) {
  const { code, rule, number } = await availableCode(connection, organizationId, fullName, unitId);
  if (rule.numberType === 'SEQUENTIAL') {
    await storeEmployeeRule(connection, organizationId, { ...rule, nextNumber: number + 1 });
  }
  return code;
}
