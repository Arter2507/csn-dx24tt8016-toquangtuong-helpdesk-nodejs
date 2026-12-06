ALTER TABLE knowledge_articles ADD COLUMN tags JSON NULL;
ALTER TABLE team_messages ADD COLUMN attachments JSON NULL;
CREATE TABLE team_chat_reads (
  organization_id TINYINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('direct','unit') NOT NULL,
  target_id BIGINT UNSIGNED NOT NULL,
  message_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (organization_id, user_id, kind, target_id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
