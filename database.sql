-- SmartLib — skema MySQL 8.0
-- Impor berkas ini melalui phpMyAdmin. Seluruh waktu disimpan dalam zona waktu server.
CREATE DATABASE IF NOT EXISTS smartlib
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE smartlib;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS suggestion_votes;
DROP TABLE IF EXISTS community_suggestions;
DROP TABLE IF EXISTS event_rsvps;
DROP TABLE IF EXISTS library_events;
DROP TABLE IF EXISTS reading_logs;
DROP TABLE IF EXISTS favorites;
DROP TABLE IF EXISTS fines;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS spaces;
DROP TABLE IF EXISTS procurement_items;
DROP TABLE IF EXISTS procurement_requests;
DROP TABLE IF EXISTS loan_requests;
DROP TABLE IF EXISTS book_copies;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS schema_migrations;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role ENUM('anggota','pustakawan','manajemen') NOT NULL,
  member_number VARCHAR(24) NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  photo_url VARCHAR(500) NULL,
  status ENUM('aktif','ditangguhkan','nonaktif') NOT NULL DEFAULT 'aktif',
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB;

CREATE TABLE categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
) ENGINE=InnoDB;

CREATE TABLE books (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id INT UNSIGNED NULL,
  title VARCHAR(240) NOT NULL,
  author VARCHAR(180) NOT NULL,
  publisher VARCHAR(180) NULL,
  isbn VARCHAR(32) NULL UNIQUE,
  publication_year SMALLINT UNSIGNED NULL,
  pages SMALLINT UNSIGNED NULL,
  description TEXT NULL,
  cover_url VARCHAR(500) NULL,
  shelf_location VARCHAR(60) NULL,
  archived_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_books_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_books_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_books_title (title),
  INDEX idx_books_author (author)
) ENGINE=InnoDB;

CREATE TABLE book_copies (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  book_id BIGINT UNSIGNED NOT NULL,
  barcode VARCHAR(40) NOT NULL UNIQUE,
  status ENUM('tersedia','diajukan','dipinjam','hilang','rusak') NOT NULL DEFAULT 'tersedia',
  acquired_at DATE NULL,
  procurement_item_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_copies_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  INDEX idx_copies_book_status (book_id, status)
) ENGINE=InnoDB;

-- active_member_id unik memastikan seorang anggota tidak memiliki lebih dari
-- satu pengajuan/konfirmasi/pinjaman aktif, termasuk saat ada permintaan paralel.
CREATE TABLE loan_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  book_copy_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NULL,
  confirmed_by BIGINT UNSIGNED NULL,
  picked_up_by BIGINT UNSIGNED NULL,
  returned_by BIGINT UNSIGNED NULL,
  channel ENUM('online','walk_in') NOT NULL DEFAULT 'online',
  status ENUM('diajukan','dikonfirmasi','diambil','dikembalikan','ditolak','hangus') NOT NULL DEFAULT 'diajukan',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at DATETIME NULL,
  pickup_deadline_at DATETIME NULL,
  picked_up_at DATETIME NULL,
  due_at DATETIME NULL,
  returned_at DATETIME NULL,
  rejection_reason VARCHAR(500) NULL,
  active_member_id BIGINT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('diajukan','dikonfirmasi','diambil') THEN member_id ELSE NULL END
  ) STORED,
  active_copy_id BIGINT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('diajukan','dikonfirmasi','diambil') THEN book_copy_id ELSE NULL END
  ) STORED,
  CONSTRAINT fk_loans_member FOREIGN KEY (member_id) REFERENCES users(id),
  CONSTRAINT fk_loans_copy FOREIGN KEY (book_copy_id) REFERENCES book_copies(id),
  CONSTRAINT fk_loans_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_loans_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_loans_picked_up_by FOREIGN KEY (picked_up_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_loans_returned_by FOREIGN KEY (returned_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_one_active_loan_per_member (active_member_id),
  UNIQUE KEY uq_one_active_loan_per_copy (active_copy_id),
  INDEX idx_loans_status_requested (status, requested_at),
  INDEX idx_loans_due (status, due_at),
  INDEX idx_loans_pickup_deadline (status, pickup_deadline_at)
) ENGINE=InnoDB;

CREATE TABLE fines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  loan_id BIGINT UNSIGNED NOT NULL UNIQUE,
  days_late SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status ENUM('belum_lunas','lunas','dibebaskan') NOT NULL DEFAULT 'belum_lunas',
  calculated_at DATETIME NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fines_loan FOREIGN KEY (loan_id) REFERENCES loan_requests(id) ON DELETE CASCADE,
  INDEX idx_fines_status (status)
) ENGINE=InnoDB;

CREATE TABLE payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fine_id BIGINT UNSIGNED NOT NULL,
  recorded_by BIGINT UNSIGNED NULL,
  amount DECIMAL(12,2) NOT NULL,
  method ENUM('tunai','qris_sandbox','transfer_sandbox') NOT NULL,
  status ENUM('tercatat','simulasi_berhasil','simulasi_gagal','dibatalkan') NOT NULL DEFAULT 'tercatat',
  reference_code VARCHAR(60) NULL UNIQUE,
  idempotency_key VARCHAR(64) NULL UNIQUE,
  note VARCHAR(500) NULL,
  paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_fine FOREIGN KEY (fine_id) REFERENCES fines(id),
  CONSTRAINT fk_payments_staff FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_payments_paid_at (paid_at)
) ENGINE=InnoDB;

CREATE TABLE spaces (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  type ENUM('ruang_tertutup','tempat_duduk') NOT NULL,
  capacity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  location VARCHAR(120) NULL,
  description VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_space_name (name)
) ENGINE=InnoDB;

CREATE TABLE bookings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  space_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  people_count TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status ENUM('dikonfirmasi','check_in','selesai','dibatalkan','no_show') NOT NULL DEFAULT 'dikonfirmasi',
  checked_in_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bookings_space FOREIGN KEY (space_id) REFERENCES spaces(id),
  CONSTRAINT fk_bookings_member FOREIGN KEY (member_id) REFERENCES users(id),
  CONSTRAINT fk_bookings_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_bookings_space_time (space_id, start_at, end_at),
  INDEX idx_bookings_member_status (member_id, status),
  INDEX idx_bookings_no_show (status, start_at)
) ENGINE=InnoDB;

CREATE TABLE procurement_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  proposed_by BIGINT UNSIGNED NOT NULL,
  title VARCHAR(240) NOT NULL,
  author VARCHAR(180) NOT NULL,
  publisher VARCHAR(180) NULL,
  isbn VARCHAR(32) NULL,
  category_id INT UNSIGNED NULL,
  publication_year SMALLINT UNSIGNED NULL,
  shelf_location VARCHAR(60) NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  status ENUM('menunggu','disetujui','ditolak','sudah_diadakan') NOT NULL DEFAULT 'menunggu',
  decided_by BIGINT UNSIGNED NULL,
  decision_reason TEXT NULL,
  decided_at DATETIME NULL,
  acquired_by BIGINT UNSIGNED NULL,
  acquired_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_procurement_proposer FOREIGN KEY (proposed_by) REFERENCES users(id),
  CONSTRAINT fk_procurement_decider FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_procurement_acquirer FOREIGN KEY (acquired_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_procurement_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  INDEX idx_procurement_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE procurement_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  procurement_request_id BIGINT UNSIGNED NOT NULL,
  book_id BIGINT UNSIGNED NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_proc_items_request FOREIGN KEY (procurement_request_id) REFERENCES procurement_requests(id),
  CONSTRAINT fk_proc_items_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL
) ENGINE=InnoDB;

ALTER TABLE book_copies
  ADD CONSTRAINT fk_copies_proc_item FOREIGN KEY (procurement_item_id) REFERENCES procurement_items(id) ON DELETE SET NULL;

CREATE TABLE reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  book_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  review_text TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_review_per_member_book (book_id, member_id)
) ENGINE=InnoDB;

CREATE TABLE favorites (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  book_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_favorites_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  UNIQUE KEY uq_favorite_member_book (member_id, book_id),
  INDEX idx_favorites_member_created (member_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE reading_logs (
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

CREATE TABLE library_events (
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

CREATE TABLE event_rsvps (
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

CREATE TABLE community_suggestions (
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

CREATE TABLE suggestion_votes (
  suggestion_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (suggestion_id, member_id),
  CONSTRAINT fk_suggestion_votes_suggestion FOREIGN KEY (suggestion_id) REFERENCES community_suggestions(id) ON DELETE CASCADE,
  CONSTRAINT fk_suggestion_votes_member FOREIGN KEY (member_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(800) NOT NULL,
  type ENUM('info','pengingat','denda','booking','peminjaman') NOT NULL DEFAULT 'info',
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user_read (user_id, read_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE activity_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NULL,
  entity_id BIGINT UNSIGNED NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_activity_user_created (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  description VARCHAR(255) NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE schema_migrations (
  version VARCHAR(120) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Kata sandi seluruh akun dummy: SmartLibDemo2026!
INSERT INTO users (role, member_number, name, email, password_hash, registered_at) VALUES
('anggota','SL-2024-003184','Nadia Putri','nadia.putri@smartlib.local','$2y$10$THXiACrmjZ8L2ayvEW9Ho.r6XDyL7tfPkxpzdvXqlkTmIGR26Ffdq','2024-01-12 09:00:00'),
('pustakawan',NULL,'Raka Kurnia','raka.kurnia@smartlib.local','$2y$10$THXiACrmjZ8L2ayvEW9Ho.r6XDyL7tfPkxpzdvXqlkTmIGR26Ffdq','2024-01-12 09:00:00'),
('manajemen',NULL,'Dewi Maharani','dewi.maharani@smartlib.local','$2y$10$THXiACrmjZ8L2ayvEW9Ho.r6XDyL7tfPkxpzdvXqlkTmIGR26Ffdq','2024-01-12 09:00:00'),
('anggota','SL-2024-003185','Alya Pramesti','alya.pramesti@smartlib.local','$2y$10$THXiACrmjZ8L2ayvEW9Ho.r6XDyL7tfPkxpzdvXqlkTmIGR26Ffdq','2024-06-05 09:00:00'),
('anggota','SL-2024-003186','Dimas Putra','dimas.putra@smartlib.local','$2y$10$THXiACrmjZ8L2ayvEW9Ho.r6XDyL7tfPkxpzdvXqlkTmIGR26Ffdq','2024-07-14 09:00:00');
INSERT INTO categories (name, description) VALUES
('Fiksi','Novel, cerita pendek, dan prosa fiksi'),
('Pengembangan Diri','Kebiasaan, produktivitas, dan pengembangan personal'),
('Sastra','Karya sastra Indonesia dan dunia'),
('Sejarah','Sejarah Indonesia dan dunia'),
('Psikologi','Psikologi populer dan akademis'),
('Bisnis','Bisnis, keuangan, dan kewirausahaan'),
('Teknologi','Teknologi dan rekayasa perangkat lunak'),
('Sains','Sains populer dan ilmu pengetahuan'),
('Biografi','Memoar dan biografi');
INSERT INTO books (category_id,title,author,publisher,isbn,publication_year,pages,description,shelf_location) VALUES
(2,'Filosofi Teras','Henry Manampiring','Kompas','978-602-412-518-9',2018,320,'Pengantar filsafat Stoa untuk menjalani hidup dengan lebih tenang.','A-03'),
(1,'Laut Bercerita','Leila S. Chudori','KPG','978-602-424-694-5',2017,379,'Kisah tentang kehilangan, persahabatan, dan perjuangan lintas generasi.','B-11'),
(2,'Atomic Habits','James Clear','Avery','978-0735211292',2018,320,'Panduan praktis membangun kebiasaan baik melalui perubahan kecil.','A-07'),
(3,'Bumi Manusia','Pramoedya Ananta Toer','Lentera Dipantara','978-979-97312-3-4',1980,535,'Roman tentang pencarian jati diri dan keadilan di tengah perubahan zaman.','B-04'),
(4,'Sapiens','Yuval Noah Harari','Harper','978-0062316097',2011,443,'Sejarah manusia dari masa purba hingga dunia modern.','C-02'),
(1,'Pulang','Tere Liye','Republika','978-602-082-234-2',2015,400,'Petualangan tentang keluarga, kesetiaan, dan menemukan rumah.','B-09'),
(3,'Laskar Pelangi','Andrea Hirata','Bentang Pustaka','978-979-3062-79-2',2005,529,'Semangat belajar sepuluh anak di Belitung.','B-01'),
(5,'Thinking, Fast and Slow','Daniel Kahneman','Farrar, Straus and Giroux','978-0374533557',2011,499,'Dua sistem berpikir manusia dan pengaruhnya terhadap keputusan.','C-08');
INSERT INTO books (category_id,title,author,publisher,isbn,publication_year,pages,description,shelf_location) VALUES
(1,'1984','George Orwell','Signet Classics','9780451524935',1949,328,'Novel distopia tentang pengawasan negara, bahasa, dan kebebasan berpikir.','F-01'),
(1,'Animal Farm','George Orwell','Signet Classics','9780451526342',1945,144,'Fabel politik mengenai revolusi dan perubahan kekuasaan di sebuah peternakan.','F-02'),
(1,'The Great Gatsby','F. Scott Fitzgerald','Scribner','9780743273565',1925,180,'Kisah Jay Gatsby dan impian Amerika pada era jazz.','F-03'),
(1,'To Kill a Mockingbird','Harper Lee','Harper Perennial','9780061120084',1960,336,'Novel tentang keadilan, empati, dan masa kecil di kota kecil Amerika.','F-04'),
(3,'Pride and Prejudice','Jane Austen','Penguin Classics','9780141439518',1813,432,'Kisah Elizabeth Bennet, keluarga, kelas sosial, dan prasangka.','S-01'),
(3,'Jane Eyre','Charlotte Brontë','Penguin Classics','9780141441146',1847,624,'Perjalanan hidup Jane Eyre tentang kemandirian, cinta, dan martabat.','S-02'),
(1,'The Catcher in the Rye','J. D. Salinger','Little, Brown and Company','9780316769488',1951,277,'Perjalanan Holden Caulfield menghadapi perubahan menuju kedewasaan.','F-05'),
(1,'The Hobbit','J. R. R. Tolkien','Mariner Books','9780547928227',1937,300,'Petualangan Bilbo Baggins bersama para kurcaci menuju Gunung Sunyi.','F-06'),
(1,'The Lord of the Rings','J. R. R. Tolkien','Mariner Books','9780544003415',1954,1216,'Kisah perjalanan Frodo untuk menghancurkan Cincin Utama.','F-07'),
(1,'Harry Potter and the Sorcerer''s Stone','J. K. Rowling','Scholastic','9780590353427',1997,320,'Harry Potter mengetahui bahwa dirinya penyihir dan memulai tahun pertamanya di Hogwarts.','F-08'),
(1,'The Alchemist','Paulo Coelho','HarperOne','9780061122415',1988,208,'Santiago menempuh perjalanan untuk mencari harta dan memahami panggilan hidupnya.','F-09'),
(1,'The Book Thief','Markus Zusak','Knopf Books for Young Readers','9780375842207',2005,552,'Kisah Liesel Meminger dan kekuatan kata-kata di Jerman masa perang.','F-10'),
(1,'The Kite Runner','Khaled Hosseini','Riverhead Books','9781594631931',2003,400,'Persahabatan, penyesalan, dan penebusan yang terbentang dari Kabul.','F-11'),
(1,'The Little Prince','Antoine de Saint-Exupéry','Mariner Books','9780156012195',1943,96,'Dongeng filosofis tentang seorang pangeran kecil dan perjalanannya antarbintang.','F-12'),
(1,'The Midnight Library','Matt Haig','Viking','9780525559474',2020,304,'Nora Seed menjelajahi berbagai kemungkinan hidup di antara hidup dan mati.','F-13'),
(9,'Educated','Tara Westover','Random House','9780399590504',2018,352,'Memoar perjalanan Tara Westover dari masa kecil terisolasi menuju pendidikan tinggi.','B-12'),
(4,'Homo Deus','Yuval Noah Harari','Harper','9780062464316',2015,464,'Telaah tentang masa depan manusia, teknologi, dan ambisi modern.','H-01'),
(2,'Deep Work','Cal Newport','Grand Central Publishing','9781455586691',2016,304,'Strategi membangun fokus mendalam di tengah gangguan digital.','A-08'),
(9,'Man''s Search for Meaning','Viktor E. Frankl','Beacon Press','9780807014295',1946,184,'Memoar dan refleksi psikologis mengenai pencarian makna dalam penderitaan.','B-13'),
(2,'The Power of Habit','Charles Duhigg','Random House','9780812981605',2012,400,'Penjelasan tentang kebiasaan dan cara pola pemicu, rutinitas, dan ganjaran bekerja.','A-09'),
(6,'The Psychology of Money','Morgan Housel','Harriman House','9780857197689',2020,256,'Cerita tentang perilaku manusia dan keputusan dalam mengelola uang.','D-01'),
(9,'Becoming','Michelle Obama','Crown','9781524763138',2018,448,'Memoar Michelle Obama tentang perjalanan hidup, keluarga, dan pengabdian publik.','B-14'),
(5,'The Body Keeps the Score','Bessel van der Kolk','Penguin Books','9780143127741',2014,464,'Tinjauan tentang trauma dan pendekatan pemulihan tubuh serta pikiran.','P-02'),
(2,'Grit','Angela Duckworth','Scribner','9781501111105',2016,352,'Kajian tentang ketekunan dan minat jangka panjang dalam mencapai tujuan.','A-10'),
(2,'The 7 Habits of Highly Effective People','Stephen R. Covey','Simon & Schuster','9781982137274',1989,432,'Kerangka kebiasaan untuk efektivitas pribadi dan hubungan yang produktif.','A-11'),
(2,'The Subtle Art of Not Giving a F*ck','Mark Manson','HarperOne','9780062457714',2016,224,'Panduan populer untuk memilih hal-hal yang benar-benar penting dalam hidup.','A-12'),
(2,'The Four Agreements','Don Miguel Ruiz','Amber-Allen Publishing','9781878424310',1997,160,'Empat prinsip refleksi diri yang berakar pada tradisi Toltek.','A-13'),
(6,'The Lean Startup','Eric Ries','Crown Business','9780307887894',2011,336,'Metode membangun usaha melalui eksperimen, pembelajaran, dan iterasi cepat.','D-02'),
(7,'Clean Code','Robert C. Martin','Prentice Hall','9780132350884',2008,464,'Prinsip dan contoh untuk menulis kode sumber yang mudah dibaca dan dirawat.','T-01'),
(7,'The Design of Everyday Things','Don Norman','Basic Books','9780465050659',2013,368,'Pengantar desain berpusat pada manusia dan kegunaan benda sehari-hari.','T-02'),
(7,'The Pragmatic Programmer','David Thomas, Andrew Hunt','Addison-Wesley','9780135957059',1999,352,'Praktik dan prinsip untuk pengembangan perangkat lunak yang tangguh.','T-03'),
(6,'Start with Why','Simon Sinek','Portfolio','9781591846444',2009,256,'Gagasan tentang peran tujuan dalam kepemimpinan dan organisasi.','D-03'),
(9,'Steve Jobs','Walter Isaacson','Simon & Schuster','9781451648539',2011,656,'Biografi Steve Jobs berdasarkan wawancara dan kisah para koleganya.','B-15'),
(8,'A Brief History of Time','Stephen Hawking','Bantam','9780553380163',1988,212,'Pengantar kosmologi, waktu, lubang hitam, dan asal-usul alam semesta.','I-01'),
(8,'Brief Answers to the Big Questions','Stephen Hawking','Bantam','9781473695986',2018,256,'Jawaban Stephen Hawking atas pertanyaan besar tentang alam semesta dan manusia.','I-02'),
(8,'Cosmos','Carl Sagan','Ballantine Books','9780345539434',1980,396,'Perjalanan populer melintasi sejarah astronomi dan luasnya alam semesta.','I-03'),
(4,'Guns, Germs, and Steel','Jared Diamond','W. W. Norton','9780393354324',1997,528,'Penjelasan geografis dan historis mengenai perkembangan masyarakat dunia.','H-02'),
(9,'The Diary of a Young Girl','Anne Frank','Bantam Books','9780553296983',1947,283,'Catatan harian Anne Frank saat bersembunyi selama pendudukan Nazi.','B-16'),
(9,'The Immortal Life of Henrietta Lacks','Rebecca Skloot','Broadway Books','9781400052189',2010,381,'Kisah Henrietta Lacks dan dampak sel HeLa pada sains serta keluarganya.','B-17'),
(5,'Quiet','Susan Cain','Crown','9780307352156',2012,368,'Kajian tentang kekuatan dan pengalaman orang introver di dunia yang ramai.','P-03'),
(2,'Outliers','Malcolm Gladwell','Little, Brown and Company','9780316017930',2008,336,'Penyelidikan tentang faktor yang membentuk pencapaian dan keahlian.','A-14'),
(6,'Freakonomics','Steven D. Levitt, Stephen J. Dubner','William Morrow','9780060731335',2005,336,'Penerapan cara berpikir ekonomi untuk memahami perilaku dan fenomena sehari-hari.','D-04');
-- Tambahan judul nyata; ISBN digunakan untuk pencarian metadata dan sampul Open Library.
INSERT INTO books (category_id,title,author,publisher,isbn,publication_year,pages,description,shelf_location) VALUES
(1,'Fahrenheit 451','Ray Bradbury','Simon & Schuster','9781451673319',1953,256,'Novel distopia tentang masyarakat yang melarang buku dan pekerjaan seorang pembakar buku.','F-14'),
(1,'Brave New World','Aldous Huxley','Harper Perennial','9780060850524',1932,288,'Novel distopia tentang masyarakat masa depan yang diatur oleh teknologi dan kontrol sosial.','F-15'),
(1,'Dune','Frank Herbert','Ace Books','9780441172719',1965,688,'Novel fiksi ilmiah tentang Paul Atreides, planet Arrakis, dan perebutan sumber daya langka.','F-16'),
(1,'A Game of Thrones','George R. R. Martin','Bantam Books','9780553593716',1996,694,'Fantasi epik tentang keluarga-keluarga yang memperebutkan takhta di Westeros.','F-17'),
(1,'The Hunger Games','Suzanne Collins','Scholastic Press','9780439023528',2008,374,'Katniss Everdeen berjuang bertahan dalam kompetisi yang disiarkan ke seluruh negeri.','F-18'),
(1,'The Fault in Our Stars','John Green','Dutton Books','9780525478812',2012,313,'Novel tentang Hazel dan Augustus yang bertemu dalam kelompok dukungan pasien kanker.','F-19'),
(1,'The Da Vinci Code','Dan Brown','Doubleday','9780307474278',2003,489,'Robert Langdon memecahkan rangkaian teka-teki sejarah dalam sebuah investigasi.','F-20'),
(1,'The Handmaid''s Tale','Margaret Atwood','Anchor Books','9780385490818',1985,311,'Novel distopia tentang kehidupan perempuan di bawah rezim totaliter Gilead.','F-21'),
(1,'The Road','Cormac McCarthy','Vintage','9780307387899',2006,287,'Perjalanan seorang ayah dan anak melewati lanskap pasca-apokaliptik.','F-22'),
(1,'The Name of the Wind','Patrick Rothfuss','DAW Books','9780756404741',2007,662,'Kisah Kvothe yang menceritakan perjalanan hidupnya sebagai musisi dan penyihir.','F-23'),
(6,'The Intelligent Investor','Benjamin Graham','HarperBusiness','9780060555665',1949,640,'Prinsip investasi nilai dan pengelolaan risiko untuk investor jangka panjang.','D-05'),
(6,'Rich Dad, Poor Dad','Robert T. Kiyosaki','Plata Publishing','9781612680194',1997,336,'Buku keuangan pribadi tentang kebiasaan, aset, dan literasi finansial.','D-06'),
(4,'Why Nations Fail','Daron Acemoglu, James A. Robinson','Crown Business','9780307719218',2012,544,'Kajian tentang bagaimana institusi politik dan ekonomi membentuk kemakmuran negara.','H-03'),
(8,'Factfulness','Hans Rosling, Ola Rosling, Anna Rosling Rönnlund','Flatiron Books','9781250107817',2018,352,'Panduan membaca data global dan menghindari kesalahpahaman tentang dunia.','I-04'),
(6,'The Signal and the Noise','Nate Silver','Penguin Press','9780143125082',2012,544,'Pembahasan tentang prediksi, probabilitas, dan cara memisahkan sinyal dari kebisingan.','D-07'),
(8,'A Short History of Nearly Everything','Bill Bryson','Broadway Books','9780767908184',2003,544,'Pengantar populer tentang sejarah ilmu pengetahuan dan penemuan alam semesta.','I-05'),
(8,'The Selfish Gene','Richard Dawkins','Oxford University Press','9780198788607',1976,544,'Buku biologi evolusioner yang menjelaskan seleksi alam dari sudut pandang gen.','I-06'),
(8,'The Gene: An Intimate History','Siddhartha Mukherjee','Scribner','9781476733500',2016,608,'Sejarah genetika dan pengaruhnya terhadap ilmu pengetahuan serta kehidupan manusia.','I-07'),
(9,'Hidden Figures','Margot Lee Shetterly','William Morrow','9780062363602',2016,368,'Kisah matematikawan perempuan kulit hitam yang bekerja di NASA pada era perlombaan antariksa.','B-18'),
(9,'The Wright Brothers','David McCullough','Simon & Schuster','9781476728759',2015,336,'Biografi Wilbur dan Orville Wright serta perjalanan mereka mengembangkan penerbangan bermesin.','B-19'),
(7,'Introduction to Algorithms','Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest, Clifford Stein','MIT Press','9780262046305',2022,1312,'Buku teks algoritma yang membahas analisis, struktur data, dan algoritma komputasi.','T-04'),
(7,'Computer Networking: A Top-Down Approach','James F. Kurose, Keith W. Ross','Pearson','9780136681557',2021,912,'Buku teks jaringan komputer yang memperkenalkan konsep dari lapisan aplikasi ke bawah.','T-05'),
(7,'Design Patterns','Erich Gamma, Richard Helm, Ralph Johnson, John Vlissides','Addison-Wesley','9780201633610',1994,395,'Kumpulan pola desain berorientasi objek untuk masalah rekayasa perangkat lunak yang umum.','T-06'),
(7,'Refactoring: Improving the Design of Existing Code','Martin Fowler','Addison-Wesley','9780134757599',2018,448,'Teknik refactoring bertahap untuk memperbaiki desain kode yang sudah ada.','T-07'),
(7,'Effective Java','Joshua Bloch','Addison-Wesley','9780134685991',2018,416,'Praktik pemrograman Java yang aman, efektif, dan mudah dipelihara.','T-08'),
(7,'Python Crash Course','Eric Matthes','No Starch Press','9781718502703',2023,552,'Pengantar Python berbasis proyek untuk pemula dan pembelajar mandiri.','T-09'),
(7,'Eloquent JavaScript','Marijn Haverbeke','No Starch Press','9781593279509',2018,472,'Pengantar JavaScript, pemrograman fungsional, browser, dan Node.js.','T-10'),
(2,'Mindset: The New Psychology of Success','Carol S. Dweck','Ballantine Books','9780345472328',2006,320,'Pembahasan tentang pola pikir berkembang dan pengaruhnya terhadap proses belajar.','A-15'),
(2,'Essentialism: The Disciplined Pursuit of Less','Greg McKeown','Crown Business','9780804137386',2014,288,'Panduan menentukan prioritas dan memusatkan energi pada hal yang paling penting.','A-16'),
(4,'The Art of War','Sun Tzu','Shambhala','9781590302255',2005,96,'Karya klasik strategi militer yang membahas perencanaan, kepemimpinan, dan konflik.','H-04'),
(2,'The 5 A.M. Club','Robin Sharma','HarperCollins','9781443456623',2018,336,'Buku pengembangan diri tentang rutinitas pagi dan pengelolaan waktu.','A-17');
UPDATE books
SET cover_url = CONCAT('https://covers.openlibrary.org/b/isbn/', REPLACE(isbn, '-', ''), '-M.jpg?default=false')
WHERE isbn IS NOT NULL AND isbn <> '' AND (cover_url IS NULL OR cover_url = '');
INSERT INTO favorites (member_id,book_id) VALUES (1,1),(1,4),(1,21),(1,31),(1,44),(1,59);
INSERT INTO reading_logs (member_id,book_id,title_snapshot,reading_date,pages_read,reflection,status) VALUES
(1,4,'Bumi Manusia','2026-12-01',86,'Tokoh dan latar sejarahnya membuat saya ingin membaca lebih lanjut.','sedang_dibaca'),
(1,1,'Filosofi Teras','2026-11-28',120,'Beberapa latihan refleksinya mudah diterapkan sehari-hari.','selesai'),
(1,3,'Atomic Habits','2026-11-20',210,'Catatan kecil membantu memahami perubahan kebiasaan.','selesai');
INSERT INTO reading_logs (member_id,book_id,title_snapshot,reading_date,pages_read,reflection,status)
SELECT 1,id,title,'2026-11-12',96,'Cerita pendeknya membuat konsep keuangan terasa dekat.','sedang_dibaca'
FROM books WHERE isbn='9780857197689';
INSERT INTO book_copies (book_id,barcode,status) VALUES
(1,'SL-COPY-0001','dipinjam'),(1,'SL-COPY-0002','tersedia'),(1,'SL-COPY-0003','tersedia'),(1,'SL-COPY-0004','tersedia'),
(2,'SL-COPY-0005','tersedia'),(2,'SL-COPY-0006','tersedia'),(2,'SL-COPY-0007','tersedia'),
(3,'SL-COPY-0008','tersedia'),(3,'SL-COPY-0009','tersedia'),(3,'SL-COPY-0010','tersedia'),
(4,'SL-COPY-0011','tersedia'),(4,'SL-COPY-0012','tersedia'),(4,'SL-COPY-0013','tersedia'),
(5,'SL-COPY-0014','tersedia'),(5,'SL-COPY-0015','tersedia'),
(6,'SL-COPY-0016','tersedia'),(6,'SL-COPY-0017','tersedia'),(6,'SL-COPY-0018','tersedia'),(6,'SL-COPY-0019','tersedia'),(6,'SL-COPY-0020','tersedia'),
(7,'SL-COPY-0021','tersedia'),(7,'SL-COPY-0022','tersedia'),(7,'SL-COPY-0023','tersedia'),
(8,'SL-COPY-0024','tersedia'),(8,'SL-COPY-0025','tersedia');
INSERT INTO book_copies (book_id,barcode,status)
SELECT id, CONCAT('SL-COPY-', LPAD(id + 100, 4, '0')), 'tersedia'
FROM books WHERE id > 8;
INSERT INTO loan_requests
(member_id,book_copy_id,requested_by,confirmed_by,picked_up_by,returned_by,channel,status,requested_at,confirmed_at,pickup_deadline_at,picked_up_at,due_at,returned_at) VALUES
(1,1,1,2,2,NULL,'online','diambil',NOW(),NOW(),NULL,NOW(),DATE_ADD(NOW(),INTERVAL 7 DAY),NULL),
(5,14,5,2,2,2,'online','dikembalikan',DATE_SUB(NOW(),INTERVAL 15 DAY),DATE_SUB(NOW(),INTERVAL 15 DAY),NULL,DATE_SUB(NOW(),INTERVAL 14 DAY),DATE_SUB(NOW(),INTERVAL 7 DAY),DATE_SUB(NOW(),INTERVAL 4 DAY));
INSERT INTO fines (loan_id,days_late,amount,status,calculated_at) VALUES (2,3,3000,'belum_lunas',NOW());
INSERT INTO reviews (book_id,member_id,rating,review_text,created_at) VALUES
(1,1,5,'Buku yang membuka cara pandang baru dan mudah diikuti.','2026-11-18 10:00:00'),
(2,1,5,'Penceritaannya kuat dan terus teringat setelah selesai membaca.','2026-11-20 11:30:00'),
(4,1,5,'Kisah dan tokohnya sangat berkesan.','2026-11-22 14:15:00'),
(5,1,4,'Menarik untuk memahami sejarah manusia dengan sudut pandang luas.','2026-11-26 13:00:00');
INSERT INTO spaces (name,type,capacity,location,description) VALUES
('Ruang Diskusi 01','ruang_tertutup',4,'Lantai 2','Ruang diskusi kelompok kecil'),
('Ruang Diskusi 02','ruang_tertutup',6,'Lantai 2','Ruang diskusi dengan papan tulis'),
('Ruang Kolaborasi','ruang_tertutup',8,'Lantai 3','Ruang kerja kelompok'),
('Area baca jendela','tempat_duduk',12,'Lantai 1','Area baca dekat jendela'),
('Meja tenang 04','tempat_duduk',1,'Lantai 2','Meja belajar individual'),
('Meja komunal 02','tempat_duduk',4,'Lantai 1','Meja komunal bersama');
INSERT INTO library_events (slug,type,title,description,starts_at,location,capacity,status) VALUES
('diskusi-bumi-manusia-2026','diskusi','Diskusi buku: Bumi Manusia','Berbincang tentang tokoh, sejarah, dan gagasan dalam novel Bumi Manusia.','2026-12-15 15:00:00','Ruang Diskusi 02 · Lantai 2',20,'aktif'),
('kelas-literasi-digital-2026','acara','Kelas literasi digital untuk semua','Belajar memeriksa sumber informasi, mengenali misinformasi, dan mencari referensi tepercaya.','2026-12-18 10:00:00','Ruang Serbaguna · Lantai 1',30,'aktif'),
('klub-baca-desember-2026','diskusi','Klub baca: cerita perjalanan','Sesi berbagi bacaan dan rekomendasi buku bertema perjalanan.','2026-12-22 14:00:00','Area Baca · Lantai 1',18,'aktif'),
('jam-layanan-akhir-tahun-2026','pengumuman','Informasi jam layanan akhir tahun','Perpustakaan tutup pada 25 Desember dan 1 Januari. Pastikan pengembalian buku mengikuti tanggal jatuh tempo.','2026-12-09 08:00:00','Lobi SmartLib',NULL,'aktif'),
('donasi-buku-sekolah-2026','pengumuman','Pengumpulan buku untuk taman baca','Buku anak dan bacaan umum layak baca dapat diserahkan di meja layanan hingga 20 Desember.','2026-12-09 08:00:00','Meja layanan · Lantai 1',NULL,'aktif');
INSERT INTO event_rsvps (event_id,member_id,status)
SELECT id,1,'terdaftar' FROM library_events WHERE slug='diskusi-bumi-manusia-2026';
INSERT INTO community_suggestions (member_id,title,author,reason,status) VALUES
(1,'Perempuan yang Menangis kepada Bulan Hitam','Dian Purnomo','Banyak dibicarakan di komunitas baca dan mengangkat isu sosial yang penting.','dipertimbangkan'),
(1,'The Midnight Library','Matt Haig','Cerita fantasi filosofis ini cocok untuk klub baca bulan depan.','baru');
INSERT INTO suggestion_votes (suggestion_id,member_id)
SELECT id,1 FROM community_suggestions WHERE title='The Midnight Library' AND member_id=1;
INSERT INTO bookings (booking_code,space_id,member_id,created_by,start_at,end_at,people_count,status) VALUES
('SL-SEED-BOOKING-01',2,1,1,TIMESTAMP(DATE_ADD(CURDATE(),INTERVAL 1 DAY),'14:00:00'),TIMESTAMP(DATE_ADD(CURDATE(),INTERVAL 1 DAY),'16:00:00'),2,'dikonfirmasi');
INSERT INTO procurement_requests (proposed_by,title,author,publisher,isbn,category_id,quantity,unit_price,reason,status) VALUES
(2,'Perempuan yang Menangis kepada Bulan Hitam','Dian Purnomo','Gramedia Pustaka Utama','978-602-06-4470-2',1,3,99000,'Permintaan anggota cukup tinggi','menunggu'),
(2,'The Psychology of Money','Morgan Housel','Harriman House','978-0857197689',6,2,145000,'Melengkapi koleksi literasi finansial','menunggu');
INSERT INTO notifications (user_id,title,message,type,created_at) VALUES
(1,'Pengingat jatuh tempo','Filosofi Teras perlu dikembalikan tujuh hari setelah tanggal pengambilan.','pengingat',NOW()),
(1,'Pemesanan dikonfirmasi','Ruang Diskusi 02 berhasil dipesan untuk besok pukul 14.00–16.00.','booking',NOW()),
(5,'Denda belum lunas','Terdapat denda Rp3.000. Lunasi agar dapat mengajukan pinjaman baru.','denda',NOW());
INSERT INTO settings (setting_key,setting_value,description) VALUES
('weekday_open','08:00','Jam buka hari kerja'),
('weekday_close','20:00','Jam tutup hari kerja'),
('weekend_open','09:00','Jam buka akhir pekan'),
('weekend_close','16:00','Jam tutup akhir pekan'),
('pickup_cutoff_minutes','10','Batas pengambilan sebelum jam tutup'),
('booking_no_show_minutes','15','Batas check-in sebelum booking no-show'),
('loan_days','7','Lama pinjam buku'),
('fine_per_day','1000','Denda keterlambatan per hari');
INSERT INTO schema_migrations (version) VALUES ('baseline_2026_12_10');
