ALTER TABLE knowledge_articles ADD published_at DATETIME(3) NULL;
UPDATE knowledge_articles SET published_at=updated_at WHERE status='PUBLISHED';

CREATE OR REPLACE VIEW guide_articles AS
SELECT a.*, a.body AS content, a.short_summary AS summary, a.featured AS is_pinned
FROM knowledge_articles a WHERE a.content_type<>'FAQ';
