ALTER TABLE users
  ADD COLUMN activation_password_hash VARCHAR(255) NULL AFTER activation_token_hash,
  ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE AFTER password_hash,
  ADD COLUMN temp_password_expires_at DATETIME(3) NULL AFTER must_change_password,
  ADD COLUMN temp_password_reason ENUM('ACTIVATION', 'RECOVERY') NULL AFTER temp_password_expires_at;
