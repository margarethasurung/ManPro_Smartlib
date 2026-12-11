-- Tambahkan 31 judul katalog ke database SmartLib yang sudah ada tanpa menghapus data.
-- Aman dijalankan ulang: ISBN yang sudah ada diperbarui dan eksemplar tidak diduplikasi.
USE smartlib;

INSERT INTO books
  (category_id,title,author,publisher,isbn,publication_year,pages,description,shelf_location)
VALUES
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
(2,'The 5 A.M. Club','Robin Sharma','HarperCollins','9781443456623',2018,336,'Buku pengembangan diri tentang rutinitas pagi dan pengelolaan waktu.','A-17')
ON DUPLICATE KEY UPDATE
  category_id = VALUES(category_id),
  title = VALUES(title),
  author = VALUES(author),
  publisher = VALUES(publisher),
  publication_year = VALUES(publication_year),
  pages = VALUES(pages),
  description = VALUES(description),
  shelf_location = VALUES(shelf_location);

UPDATE books
SET cover_url = CONCAT('https://covers.openlibrary.org/b/isbn/', REPLACE(isbn, '-', ''), '-M.jpg?default=false')
WHERE isbn IS NOT NULL AND isbn <> '' AND (cover_url IS NULL OR cover_url = '');

INSERT INTO book_copies (book_id, barcode, status)
SELECT b.id, CONCAT('SL-COPY-', LPAD(b.id + 100, 4, '0')), 'tersedia'
FROM books b
WHERE b.isbn IN (
  '9781451673319','9780060850524','9780441172719','9780553593716','9780439023528',
  '9780525478812','9780307474278','9780385490818','9780307387899','9780756404741',
  '9780060555665','9781612680194','9780307719218','9781250107817','9780143125082',
  '9780767908184','9780198788607','9781476733500','9780062363602','9781476728759',
  '9780262046305','9780136681557','9780201633610','9780134757599','9780134685991',
  '9781718502703','9781593279509','9780345472328','9780804137386','9781590302255',
  '9781443456623'
)
AND NOT EXISTS (
  SELECT 1 FROM book_copies bc WHERE bc.book_id = b.id
);
