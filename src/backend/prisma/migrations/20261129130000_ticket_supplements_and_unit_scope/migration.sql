ALTER TABLE tickets ADD COLUMN assignment_warning_at DATETIME(3) NULL;
ALTER TABLE ticket_comments ADD COLUMN is_system BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ticket_attachments ADD COLUMN comment_id BIGINT UNSIGNED NULL,
  ADD INDEX idx_ticket_attachment_comment (comment_id),
  ADD CONSTRAINT fk_ticket_attachment_comment FOREIGN KEY (comment_id) REFERENCES ticket_comments(id) ON DELETE RESTRICT;
ALTER TABLE organization_units ADD COLUMN work_location VARCHAR(200) NOT NULL DEFAULT '',
  ADD COLUMN can_process_tickets BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN scope_categories JSON NULL;
