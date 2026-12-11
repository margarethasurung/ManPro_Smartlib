# SmartLib — UAS Revision 3

## Untuk laptop yang sudah menjalankan SmartLib
Gunakan patch Revision 3 (installer) pada folder workspace lama agar database, akun, dan config.php tetap sama. Jangan import SQL ulang. Simpan backup database di tempat privat. Setelah patch, refresh browser dan jalankan `python3 tools/smoke_local.py` di terminal zsh. Lihat FINAL_QA.md.

## Untuk anggota kelompok yang baru memasang
1. Extract ZIP workspace lengkap, buka folder di VS Code. Pastikan PHP CLI, PDO MySQL, dan MySQL server tersedia (`php -v`, `php -r 'print_r(PDO::getAvailableDrivers());'`, `mysql --version`). Homebrew macOS: jika sudah terpasang, `brew services start mysql`.
2. Hanya jika database smartlib_uas_test BELUM ada, import `mysql -u root -p < database_local_demo.sql`. Jangan jalankan database.sql terhadap DB lama. Jika DB sudah ada gunakan yang ada atau buat schema uji terpisah; jangan overwrite.
3. Di terminal zsh, dari folder workspace:
   ```sh
   export SMARTLIB_DB_HOST=127.0.0.1
   export SMARTLIB_DB_NAME=smartlib_uas_test
   export SMARTLIB_DB_USER=root
   read -s 'SMARTLIB_DB_PASSWORD?Password MySQL: '
   echo
   export SMARTLIB_DB_PASSWORD
   php -S 127.0.0.1:8002
   ```
   Untuk shell lain sesuaikan perintah read; gunakan user database lokal sesuai konfigurasi. Jangan masukkan password pribadi ke kode.
4. Buka http://127.0.0.1:8002/. Akun seed demo (bukan password MySQL): nadia.putri@smartlib.local, dimas.putra@smartlib.local, alya.pramesti@smartlib.local (anggota); raka.kurnia@smartlib.local (pustakawan); dewi.maharani@smartlib.local (manajemen). Password seed yang sama: SmartLibDemo2026! . Akun dan password yang dibuat/diubah di laptop lain tidak ikut dalam ZIP.
5. Terminal kedua: `python3 tools/smoke_local.py`. Untuk cek unit frontend jika Node terpasang: `node tools/test_frontend.cjs`. Baca FINAL_QA.md untuk batas hasil pengujian dan UAT mutasi.
6. Pembayaran daring adalah sandbox lokal, bukan transaksi uang sebenarnya. Jalankan maintenance.php sesuai README untuk rekonsiliasi terjadwal jika dibutuhkan. Server lokal bukan deployment publik.
