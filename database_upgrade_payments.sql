-- SmartLib payment-state migration
-- Backup the database first. Run once against an existing SmartLib database.
USE smartlib;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE payments
  MODIFY COLUMN status ENUM('tercatat','simulasi_berhasil','simulasi_gagal','dibatalkan') NOT NULL DEFAULT 'tercatat',
  ADD COLUMN idempotency_key VARCHAR(64) NULL UNIQUE AFTER reference_code;

INSERT IGNORE INTO schema_migrations (version) VALUES ('payment_idempotency_2026_12_10');
