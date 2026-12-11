-- SmartLib loan lifecycle migration
-- Backup the database first. Run once against an existing SmartLib database.
USE smartlib;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE loan_requests
  ADD COLUMN picked_up_by BIGINT UNSIGNED NULL AFTER confirmed_by,
  ADD COLUMN returned_by BIGINT UNSIGNED NULL AFTER picked_up_by,
  ADD COLUMN channel ENUM('online','walk_in') NOT NULL DEFAULT 'online' AFTER returned_by,
  ADD COLUMN pickup_deadline_at DATETIME NULL AFTER confirmed_at,
  ADD COLUMN active_copy_id BIGINT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('diajukan','dikonfirmasi','diambil') THEN book_copy_id ELSE NULL END
  ) STORED,
  ADD CONSTRAINT fk_loans_picked_up_by FOREIGN KEY (picked_up_by) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_loans_returned_by FOREIGN KEY (returned_by) REFERENCES users(id) ON DELETE SET NULL,
  ADD UNIQUE KEY uq_one_active_loan_per_copy (active_copy_id),
  ADD INDEX idx_loans_pickup_deadline (status, pickup_deadline_at);

UPDATE loan_requests
SET channel='walk_in'
WHERE requested_by IN (SELECT id FROM users WHERE role='pustakawan');

INSERT IGNORE INTO schema_migrations (version) VALUES ('loan_lifecycle_2026_12_10');
