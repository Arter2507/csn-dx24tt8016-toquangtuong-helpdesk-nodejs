CREATE TABLE task_ticket_links (
  task_id BIGINT UNSIGNED NOT NULL,
  ticket_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (task_id, ticket_id),
  KEY idx_task_ticket_ticket (ticket_id),
  CONSTRAINT fk_task_ticket_task FOREIGN KEY (task_id) REFERENCES task_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_task_ticket_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);
