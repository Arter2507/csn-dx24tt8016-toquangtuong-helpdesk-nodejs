ALTER TABLE knowledge_articles
  ADD organization_id TINYINT UNSIGNED NULL,
  ADD author_id BIGINT UNSIGNED NULL,
  ADD status ENUM('DRAFT','PENDING_REVIEW','PUBLISHED') NOT NULL DEFAULT 'PUBLISHED',
  ADD source_article_id BIGINT UNSIGNED NULL,
  ADD source_updated_at DATETIME(3) NULL,
  ADD KEY idx_kb_org_workflow (organization_id, status, author_id),
  ADD CONSTRAINT fk_kb_author FOREIGN KEY (author_id) REFERENCES users(id);
UPDATE knowledge_articles SET organization_id = (SELECT MIN(id) FROM organizations);
ALTER TABLE knowledge_articles
  MODIFY organization_id TINYINT UNSIGNED NOT NULL,
  ADD CONSTRAINT fk_kb_org FOREIGN KEY (organization_id) REFERENCES organizations(id);

CREATE TABLE knowledge_article_activity (
  article_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  viewed BOOLEAN NOT NULL DEFAULT FALSE,
  helpful BOOLEAN NULL,
  PRIMARY KEY (article_id, user_id),
  CONSTRAINT fk_kb_activity_article FOREIGN KEY (article_id) REFERENCES knowledge_articles(id) ON DELETE CASCADE,
  CONSTRAINT fk_kb_activity_user FOREIGN KEY (user_id) REFERENCES users(id)
);

