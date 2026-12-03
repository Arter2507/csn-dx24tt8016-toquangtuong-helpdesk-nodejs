ALTER TABLE categories ADD COLUMN require_resolution_image BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ticket_comments ADD COLUMN kind ENUM('COMMENT','WORKLOG','RESOLUTION') NOT NULL DEFAULT 'COMMENT';
ALTER TABLE knowledge_articles ADD COLUMN content_type ENUM('FAQ','GUIDE','PROCEDURE','ANNOUNCEMENT') NOT NULL DEFAULT 'GUIDE';
UPDATE knowledge_articles SET content_type='FAQ' WHERE title IN (
  'Kiểm tra khi máy tính mất kết nối Wi-Fi',
  'Cần làm gì khi không đăng nhập được email?',
  'Thông tin cần thu thập khi máy in kẹt giấy'
);
CREATE TABLE knowledge_article_feedback (
  article_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(20) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (article_id, user_id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE team_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id TINYINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  recipient_id BIGINT UNSIGNED NULL,
  unit_id BIGINT UNSIGNED NULL,
  body VARCHAR(2000) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  INDEX idx_team_unit (organization_id, unit_id, id),
  INDEX idx_team_dm (organization_id, sender_id, recipient_id, id),
  CONSTRAINT chk_team_target CHECK ((recipient_id IS NULL) <> (unit_id IS NULL))
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
