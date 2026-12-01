export async function backfillOrganizationUnits(connection) {
  // Prefer an exact unit code. Use legacy names only when they match a single active unit.
  await connection.query(`
    UPDATE organization_members m
    JOIN (
      SELECT user_id, unit_id FROM (
        SELECT original.user_id, unit.id AS unit_id,
          DENSE_RANK() OVER (PARTITION BY original.user_id
            ORDER BY (unit.code = TRIM(original.department)) DESC) AS preference,
          COUNT(*) OVER (PARTITION BY original.user_id, unit.code = TRIM(original.department)) AS matches
        FROM organization_members original JOIN organization_units unit ON unit.organization_id = original.organization_id
          AND unit.is_active = 1 AND unit.deleted_at IS NULL
          AND (unit.code = TRIM(original.department) OR unit.name = TRIM(original.department))
        WHERE original.unit_id IS NULL AND TRIM(original.department) <> ''
      ) candidates WHERE preference = 1 AND matches = 1
    ) matched ON matched.user_id = m.user_id
    SET m.unit_id = matched.unit_id WHERE m.unit_id IS NULL`);
}
