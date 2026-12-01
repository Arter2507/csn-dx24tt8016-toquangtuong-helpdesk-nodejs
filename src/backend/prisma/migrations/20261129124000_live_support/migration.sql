ALTER TABLE organization_members
  MODIFY role ENUM('OWNER', 'ADMIN', 'TECHNICIAN', 'USER', 'DISPATCHER') NOT NULL;

CREATE TABLE live_support_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id TINYINT UNSIGNED NOT NULL,
  requester_id BIGINT UNSIGNED NOT NULL,
  dispatcher_id BIGINT UNSIGNED NULL,
  ticket_id BIGINT UNSIGNED NULL,
  language ENUM('vi', 'en') NOT NULL,
  state ENUM('BOT', 'WAITING', 'HUMAN', 'CLOSED') NOT NULL,
  last_activity_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NULL,
  close_reason ENUM('IDLE', 'DISPATCHER', 'CONVERTED') NULL,
  rating TINYINT UNSIGNED NULL,
  UNIQUE KEY uq_live_support_ticket (ticket_id),
  KEY idx_live_support_expiry (state, last_activity_at),
  KEY idx_live_support_queue (organization_id, state, dispatcher_id, id),
  KEY idx_live_support_requester (requester_id, id),
  CONSTRAINT fk_live_support_org FOREIGN KEY (organization_id) REFERENCES organizations(id),
  CONSTRAINT fk_live_support_requester FOREIGN KEY (requester_id) REFERENCES users(id),
  CONSTRAINT fk_live_support_dispatcher FOREIGN KEY (dispatcher_id) REFERENCES users(id),
  CONSTRAINT fk_live_support_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL,
  CONSTRAINT chk_live_support_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE live_support_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NOT NULL,
  sender ENUM('REQUESTER', 'DISPATCHER', 'BOT', 'SYSTEM') NOT NULL,
  body VARCHAR(2000) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_live_support_message (session_id, id),
  CONSTRAINT fk_live_support_message_session
    FOREIGN KEY (session_id) REFERENCES live_support_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
