ALTER TABLE organizations ADD COLUMN employee_number_rule JSON NULL;
ALTER TABLE organization_members MODIFY customer_tier ENUM('STANDARD','VIP','PRIORITY') NOT NULL DEFAULT 'STANDARD';
UPDATE organization_members SET customer_tier = 'PRIORITY' WHERE customer_tier = 'VIP';
ALTER TABLE organization_members MODIFY customer_tier ENUM('STANDARD','PRIORITY') NOT NULL DEFAULT 'STANDARD';
UPDATE sla_settings SET policy = JSON_REMOVE(
  JSON_SET(policy, '$.rules.PRIORITY', JSON_EXTRACT(policy, '$.rules.VIP')), '$.rules.VIP'
) WHERE JSON_CONTAINS_PATH(policy, 'one', '$.rules.VIP');
