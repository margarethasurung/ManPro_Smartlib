# SmartLib — Ruang Tumbuh Bersama

Prototipe interaktif sistem perpustakaan untuk Anggota, Pustakawan, dan Manajemen. Antarmuka menggunakan HTML, CSS, JavaScript, dan entry point PHP; skema MySQL beserta data awal tersedia dalam `database.sql`.

## Menjalankan aplikasi

1. Letakkan folder proyek di `htdocs` XAMPP.
2. Jalankan Apache, lalu buka `http://localhost/nama-folder/`.
3. Jalankan MySQL dan impor `database.sql` melalui phpMyAdmin.
4. Masuk dengan akun seed di bawah, atau daftar sebagai anggota.

Atau buka terminal di folder proyek ini, jalankan `php -S 127.0.0.1:8002`, lalu buka `http://127.0.0.1:8002`. Pastikan alamat browser menunjuk ke server dari folder SmartLib ini, bukan halaman pratinjau lama atau server proyek lain.

Konfigurasi default database adalah `smartlib` pada `127.0.0.1`, user `root`, tanpa kata sandi (umum pada XAMPP). Ganti melalui environment variables `SMARTLIB_DB_HOST`, `SMARTLIB_DB_NAME`, `SMARTLIB_DB_USER`, dan `SMARTLIB_DB_PASSWORD` untuk lingkungan lain.

## Database

Untuk database baru, impor `database.sql` sekali di phpMyAdmin/MySQL 8.0. Skema mencakup akun dan peran, 81 judul buku beserta tautan sampul ISBN, transaksi, peminjaman, denda, booking, pengadaan, notifikasi, ulasan, dan pengaturan. Seed katalog memakai judul nyata dengan ISBN yang dapat dicari di [Open Library](https://openlibrary.org); sampul diambil berdasarkan ISBN dan memerlukan koneksi internet. Jika Open Library tidak memiliki sampul untuk ISBN tertentu atau koneksi gagal, aplikasi menampilkan fallback judul buku. Kode rak/nomor posisi merupakan penempatan contoh SmartLib dan dapat disesuaikan dengan tata letak perpustakaan. Data seed memakai tanggal relatif untuk pinjaman/booking demo, dan menyediakan anggota demo dengan pinjaman aktif serta anggota terpisah dengan denda.

Jika database SmartLib sudah pernah diisi dan ingin mempertahankan data anggota/transaksi, impor `database_upgrade_catalog.sql` untuk menambahkan 31 judul serta eksemplarnya dan mengisi tautan sampul ISBN yang masih kosong. File migrasi ini tidak menghapus data lama atau menimpa tautan sampul yang sudah diisi.

Untuk menambahkan fitur anggota berupa buku favorit, jurnal membaca, RSVP acara, usulan buku komunitas, dan pemungutan suara, impor `database_upgrade_member_features.sql` setelah migrasi katalog. Migrasi ini menambah tabel yang diperlukan tanpa menghapus akun atau transaksi yang sudah ada.

Pustakawan memiliki menu **Komunitas & Acara** untuk membuat atau membatalkan acara/pengumuman dan meninjau status usulan buku anggota. Akses API pengelolaan ini dibatasi ke peran Pustakawan; jurnal membaca dan favorit tetap privat untuk setiap anggota.

Untuk database lama, setelah migrasi katalog dan fitur anggota, buat cadangan lalu jalankan sekali `database_upgrade_loan_lifecycle.sql`, kemudian `database_upgrade_payments.sql`, lalu `database_upgrade_v4_procurement.sql`. Migrasi menambah deadline/aktor, penguncian eksemplar pinjaman, idempotency pembayaran, dan metadata pengadaan yang diperlukan. Periksa duplikasi pinjaman aktif sebelum migrasi lifecycle; migrasi sengaja tidak menghapus atau menggabungkan transaksi lama secara otomatis. Migrasi V4 mengecek kolom dan foreign key sebelum menambahkannya, sehingga aman dijalankan ulang. Pastikan migrasi lain yang hanya ditujukan sekali tidak dijalankan ulang.

Gunakan salinan database untuk upgrade, bukan database produksi. Buat backup sebelum migrasi; simpan file hasil ekspor di luar repositori. Untuk menjalankan PHP built-in server, atur `SMARTLIB_DB_HOST`, `SMARTLIB_DB_NAME`, `SMARTLIB_DB_USER`, dan `SMARTLIB_DB_PASSWORD` pada lingkungan proses sebelum `php -S 127.0.0.1:8002`. `.env.example` hanya contoh nama konfigurasi; PHP native tidak membaca `.env` secara otomatis. Pada XAMPP, aktifkan extension `pdo_mysql` di `php.ini` yang dipakai Apache dan PHP CLI, lalu restart Apache. Verifikasi dengan `php -m` dan `php -r "print_r(PDO::getAvailableDrivers());"` sebelum UAT database.

Setelah migrasi selesai, jalankan `php -l` pada file PHP dan siapkan Windows Task Scheduler untuk menjalankan `php.exe C:\path\ke\proyek\maintenance.php` setiap menit. Pemeliharaan menandai pinjaman konfirmasi yang melewati batas pengambilan sebagai hangus dan melepaskan eksemplarnya, menerapkan no-show setelah batas check-in, serta menutup booking yang sudah selesai. Status juga direkonsiliasi saat data anggota/pustakawan dimuat.

**Penting:** `database.sql` adalah skrip setup ulang yang menghapus tabel lama sebelum membuat ulang. Jangan impor ulang ke database yang sudah berisi pendaftaran/transaksi, karena data tersebut akan terhapus; buat cadangan sebelum melakukan reset.

| Peran | Email seed |
|---|---|
| Anggota | `nadia.putri@smartlib.local` |
| Pustakawan | `raka.kurnia@smartlib.local` |
| Manajemen | `dewi.maharani@smartlib.local` |
| Anggota demo denda | `dimas.putra@smartlib.local` |

Seluruh akun seed pada instalasi baru menggunakan kata sandi demo `SmartLibDemo2026!` dan hash yang sama di `database.sql`. Kredensial ini hanya untuk data demo lokal, bukan untuk penggunaan publik/produksi. Perubahan kredensial pada database yang sudah ada tidak dilakukan oleh migrasi.

Semua peran masuk melalui halaman **Masuk** yang sama: pilih Anggota, Pustakawan, atau Manajemen, lalu isi email dan kata sandi. Server tetap memvalidasi peran dari akun di database; pilihan di formulir tidak dapat memberikan hak akses tambahan. Setelah pendaftaran anggota berhasil, akun otomatis masuk dan tetap bisa digunakan lagi dengan email serta kata sandi yang sama.

Login dan pendaftaran mandiri anggota disimpan ke MySQL. Pustakawan dapat mendaftarkan anggota yang datang langsung, melihat data anggota di menu Data Anggota, dan mencatat peminjaman/booking walk-in; semuanya langsung disimpan ke MySQL. Transaksi walk-in muncul pada Riwayat transaksi walk-in. Pengajuan pinjaman walk-in tetap berstatus menunggu konfirmasi, memakai stok eksemplar, dan mematuhi batas satu pinjaman aktif serta larangan meminjam saat ada denda. API membatasi data menurut sesi dan peran.

Dashboard Pustakawan dan Manajemen menampilkan aktivitas layanan yang dilakukan anggota dan memperbaruinya otomatis setiap 10 detik selama dashboard terbuka. Jurnal membaca dan buku favorit tidak dibagikan.

## Batas simulasi

- Pembayaran QRIS/transfer **sandbox** hanya simulasi UI; tidak ada payment gateway dan tidak ada uang yang diproses.
- Pengajuan, konfirmasi, pengambilan dan pengembalian pinjaman, denda, booking, check-in, pembatalan, serta no-show menggunakan endpoint MySQL. Pengujian end-to-end tetap memerlukan layanan MySQL aktif dan migrasi yang sesuai.
- Ekspor CSV bekerja di sisi browser; PDF/Excel belum disediakan.
- Sampul dimuat dari Open Library berdasarkan ISBN; ketersediaan sampul memerlukan koneksi internet.
- UI berisi data seed, bukan data anggota nyata.

Aturan utama yang dicakup skema dan backend: satu pinjaman aktif per anggota (indeks unik berbasis kolom terhitung), alur status peminjaman, denda Rp1.000 per hari kalender, metode pembayaran sandbox, kapasitas dan bentrok booking, check-in/no-show, persetujuan pengadaan, dan parameter jam operasional.
