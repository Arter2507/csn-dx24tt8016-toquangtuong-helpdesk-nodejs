CREATE TABLE content_types (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  base_type ENUM('GUIDE','PROCEDURE','ANNOUNCEMENT') NOT NULL,
  seed_key VARCHAR(20) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_content_type_name (organization_id, name),
  UNIQUE KEY uq_content_type_seed (organization_id, seed_key),
  CONSTRAINT fk_content_type_org FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

ALTER TABLE knowledge_articles
  ADD COLUMN content_type_id BIGINT UNSIGNED NULL,
  MODIFY COLUMN faq_order INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN faq_pinned_at DATETIME(3) NULL,
  ADD COLUMN incident_until DATETIME(3) NULL,
  ADD CONSTRAINT fk_kb_dynamic_type FOREIGN KEY (content_type_id) REFERENCES content_types(id);

