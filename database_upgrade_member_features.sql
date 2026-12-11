-- Tambahkan fitur anggota pada database SmartLib yang sudah ada tanpa reset data.
USE smartlib;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS favorites (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  book_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_favorites_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  UNIQUE KEY uq_favorite_member_book (member_id, book_id),
  INDEX idx_favorites_member_created (member_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reading_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  book_id BIGINT UNSIGNED NULL,
  title_snapshot VARCHAR(240) NOT NULL,
  reading_date DATE NOT NULL,
  pages_read SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  reflection VARCHAR(1000) NULL,
  status ENUM('sedang_dibaca','selesai','dijeda') NOT NULL DEFAULT 'sedang_dibaca',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reading_logs_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reading_logs_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL,
  INDEX idx_reading_logs_member_date (member_id, reading_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS library_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  type ENUM('acara','pengumuman','diskusi') NOT NULL DEFAULT 'acara',
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  starts_at DATETIME NULL,
  location VARCHAR(160) NULL,
  capacity SMALLINT UNSIGNED NULL,
  status ENUM('aktif','dibatalkan','selesai') NOT NULL DEFAULT 'aktif',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_library_events_type_start (type, starts_at, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_rsvps (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  status ENUM('terdaftar','dibatalkan') NOT NULL DEFAULT 'terdaftar',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_rsvps_event FOREIGN KEY (event_id) REFERENCES library_events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_rsvps_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_event_rsvp_member (event_id, member_id),
  INDEX idx_event_rsvps_member (member_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS community_suggestions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  author VARCHAR(160) NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  status ENUM('baru','dipertimbangkan','diterima','ditolak') NOT NULL DEFAULT 'baru',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_suggestions_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_suggestions_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS suggestion_votes (
  suggestion_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (suggestion_id, member_id),
  CONSTRAINT fk_suggestion_votes_suggestion FOREIGN KEY (suggestion_id) REFERENCES community_suggestions(id) ON DELETE CASCADE,
  CONSTRAINT fk_suggestion_votes_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO library_events (slug,type,title,description,starts_at,location,capacity,status) VALUES
('diskusi-bumi-manusia-2026','diskusi','Diskusi buku: Bumi Manusia','Berbincang tentang tokoh, sejarah, dan gagasan dalam novel Bumi Manusia.','2026-12-15 15:00:00','Ruang Diskusi 02 · Lantai 2',20,'aktif'),
('kelas-literasi-digital-2026','acara','Kelas literasi digital untuk semua','Belajar memeriksa sumber informasi, mengenali misinformasi, dan mencari referensi tepercaya.','2026-12-18 10:00:00','Ruang Serbaguna · Lantai 1',30,'aktif'),
('klub-baca-desember-2026','diskusi','Klub baca: cerita perjalanan','Sesi berbagi bacaan dan rekomendasi buku bertema perjalanan.','2026-12-22 14:00:00','Area Baca · Lantai 1',18,'aktif'),
('jam-layanan-akhir-tahun-2026','pengumuman','Informasi jam layanan akhir tahun','Perpustakaan tutup pada 25 Desember dan 1 Januari. Pastikan pengembalian buku mengikuti tanggal jatuh tempo.','2026-12-09 08:00:00','Lobi SmartLib',NULL,'aktif'),
('donasi-buku-sekolah-2026','pengumuman','Pengumpulan buku untuk taman baca','Buku anak dan bacaan umum layak baca dapat diserahkan di meja layanan hingga 20 Desember.','2026-12-09 08:00:00','Meja layanan · Lantai 1',NULL,'aktif');

INSERT INTO favorites (member_id,book_id)
SELECT u.id,b.id FROM users u JOIN books b ON b.isbn IN ('978-979-97312-3-4','978-602-412-518-9','9780857197689','978-0735211292')
WHERE u.email='nadia.putri@smartlib.local'
ON DUPLICATE KEY UPDATE created_at=created_at;

INSERT INTO reading_logs (member_id,book_id,title_snapshot,reading_date,pages_read,reflection,status)
SELECT u.id,b.id,b.title,'2026-12-01',86,'Tokoh dan latar sejarahnya membuat saya ingin membaca lebih lanjut.','sedang_dibaca'
FROM users u JOIN books b ON b.isbn='978-979-97312-3-4'
WHERE u.email='nadia.putri@smartlib.local'
AND NOT EXISTS (SELECT 1 FROM reading_logs r WHERE r.member_id=u.id AND r.book_id=b.id AND r.reading_date='2026-12-01');

INSERT IGNORE INTO event_rsvps (event_id,member_id,status)
SELECT e.id,u.id,'terdaftar' FROM library_events e JOIN users u ON u.email='nadia.putri@smartlib.local'
WHERE e.slug='diskusi-bumi-manusia-2026';

INSERT IGNORE INTO schema_migrations (version) VALUES ('member_features_2026_12_09');
