ALTER TABLE knowledge_articles
  MODIFY title VARCHAR(255) NOT NULL,
  MODIFY body LONGTEXT NOT NULL,
  ADD external_id VARCHAR(100) NULL,
  ADD slug VARCHAR(160) NULL,
  ADD error_code VARCHAR(50) NULL,
  ADD priority ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
  ADD image_ref VARCHAR(500) NULL,
  ADD author_name VARCHAR(255) NULL,
  ADD source VARCHAR(255) NULL,
  ADD UNIQUE KEY uq_kb_external (organization_id, external_id),
  ADD KEY idx_kb_error (organization_id, error_code);

CREATE VIEW faq_articles AS
SELECT id, organization_id, external_id, slug, error_code, title, category_id, tags, priority,
       body AS content, image_ref, author_id, author_name, source, status, visibility, archived_at
FROM knowledge_articles WHERE content_type='FAQ';

CREATE VIEW guide_articles AS
SELECT * FROM knowledge_articles WHERE content_type<>'FAQ';
