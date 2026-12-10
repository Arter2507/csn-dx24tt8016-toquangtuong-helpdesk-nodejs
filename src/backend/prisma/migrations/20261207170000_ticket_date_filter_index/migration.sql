CREATE INDEX idx_tickets_live_created ON tickets (archived_at, created_at, id);
