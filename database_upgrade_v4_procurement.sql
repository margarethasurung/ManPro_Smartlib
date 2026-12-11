-- SmartLib V4 procurement metadata migration.
-- Safe to rerun: each column and the foreign key are checked before being added.
USE smartlib;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

DROP PROCEDURE IF EXISTS smartlib_v4_procurement_migration;
DELIMITER //
CREATE PROCEDURE smartlib_v4_procurement_migration()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'procurement_requests' AND COLUMN_NAME = 'author'
  ) THEN
    ALTER TABLE procurement_requests ADD COLUMN author VARCHAR(180) NOT NULL DEFAULT '' AFTER title;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'procurement_requests' AND COLUMN_NAME = 'category_id'
  ) THEN
    ALTER TABLE procurement_requests ADD COLUMN category_id INT UNSIGNED NULL AFTER isbn;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'procurement_requests' AND COLUMN_NAME = 'publication_year'
  ) THEN
    ALTER TABLE procurement_requests ADD COLUMN publication_year SMALLINT UNSIGNED NULL AFTER category_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'procurement_requests' AND COLUMN_NAME = 'shelf_location'
  ) THEN
    ALTER TABLE procurement_requests ADD COLUMN shelf_location VARCHAR(60) NULL AFTER publication_year;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'books' AND COLUMN_NAME = 'archived_at'
  ) THEN
    ALTER TABLE books ADD COLUMN archived_at DATETIME NULL AFTER shelf_location;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'procurement_requests'
      AND CONSTRAINT_NAME = 'fk_procurement_category'
  ) THEN
    ALTER TABLE procurement_requests
      ADD CONSTRAINT fk_procurement_category
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;
  END IF;
  INSERT IGNORE INTO schema_migrations (version) VALUES ('v4_procurement_metadata');
END//
DELIMITER ;

CALL smartlib_v4_procurement_migration();
DROP PROCEDURE smartlib_v4_procurement_migration;
