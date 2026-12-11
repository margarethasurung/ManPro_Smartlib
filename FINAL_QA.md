# SmartLib — UAS Revision 3

## Status verifikasi
- Basis: SmartLib_Final_Workspace.zip + SmartLib_UAS_Revision2.zip. Tidak mengubah konfigurasi MySQL, data lokal pengguna, file SQL, atau logo.
- PHP lint: api.php, config.php, index.php, maintenance.php lulus. JavaScript: node --check app.js lulus. Python scripts: py_compile lulus.
- Node VM: 14/14 lulus (lihat QA_FRONTEND.json). Fungsi frontend asli diuji dengan DOM/API stub, bukan transaksi server nyata.
- Browser penuh: belum lulus verifikasi; Chromium tersedia tetapi navigasi/injeksi stylesheet diblokir lingkungan pengujian. MySQL server dan PDO MySQL tidak tersedia di lingkungan pembuat patch; percobaan mengambil paket juga tidak berhasil. Jangan menyatakan 100% E2E lulus.
- Bukti sebelumnya dari laptop: 25 smoke checks lulus pada versi sebelumnya; hasil itu bukan hasil Revision 3. Screenshot sebelumnya memperlihatkan registrasi/profil tersimpan di SQL, peminjaman/pengembalian, status hilang, pembayaran tunai, booking bentrok, keputusan pengadaan, laporan. Pengembalian rusak berkompensasi dan pembayaran daring belum dibuktikan dengan MySQL aktual.

## Perubahan Revision 3
- Asisten rule-based: bobot judul, penulis, kategori, deskripsi dan alias terbatas; toleransi typo; jawaban tanpa hasil jika tidak cocok; stok ditampilkan per judul. Alias Laut Bercerita menangani 1998/19988. Bukan AI eksternal.
- Pembayaran: refresh tagihan dari API sebelum membuka modal, jangan menawarkan tagihan lunas, cegah beberapa tombol diklik saat request berlangsung, utamakan tagihan belum lunas pada query. Notifikasi gagal/batal ditambahkan; riwayat asli dipertahankan dan saldo saat ini ditampilkan terpisah.
- Pengembalian: backend Revision 2 dipertahankan (barcode kecuali hilang, catatan wajib rusak/hilang, nominal kompensasi disepakati, stok rusak/hilang tidak dapat dipinjam). Script UAT tambahan menguji kasus rusak + pembayaran + blokir secara terpisah pada database disposable.
- UI: jurnal, kartu anggota dan salin nomor, chat, tinggi select, modal dengan footer tetap, statistik favorit, status badge. Light/dark dan logo dari Revision 2 dipertahankan.
- Ekspor CSV delimiter titik koma + petunjuk sep=; alternatif TSV untuk import Excel. Tidak mengklaim file XLSX asli atau kompatibilitas universal semua regional Excel.
- Pengadaan: validasi panjang/checksum ISBN dan rupiah bulat dari Revision 2 dipertahankan, panduan input ditambahkan. Checksum bukan bukti judul/penulis sesuai ISBN; verifikasi bibliografi tetap manual.

## Jalankan setelah pemasangan
1. Pada terminal zsh di workspace, jalankan `python3 tools/smoke_local.py` dengan PHP server tetap aktif port 8002. Target 25 PASS / 0 FAIL, bukan seluruh UAT.
2. Refresh Safari (Command+Option+R bila tersedia), login, uji light/dark, kartu, jurnal, detail buku, asisten dengan kata kunci 19988, dan ekspor TSV/CSV.
3. Jika ingin uji mutasi otomatis, jalankan `python3 tools/uat_damage_payment.py --fresh-demo` HANYA ketika server port 8002 terhubung ke database demo baru yang boleh diubah (bukan database presentasi). Script mengubah pinjaman seed Nadia, stok, tagihan, pembayaran, notifikasi; tidak menghapus/reset database. Hasil UAT_DAMAGE_PAYMENT_RESULTS.json. Script berhenti jika pinjaman seed tidak sesuai. Untuk database yang sudah dipakai, lakukan skenario manual pada anggota bebas pinjaman/denda.
4. Untuk pembuktian SQL pada DB presentasi: `SELECT id,loan_id,days_late,amount,status FROM fines ORDER BY id DESC LIMIT 10;` dan `SELECT fine_id,amount,method,status,reference_code FROM payments ORDER BY id DESC LIMIT 10;` serta `SELECT barcode,status FROM book_copies WHERE status IN ('rusak','hilang');`.
5. Verifikasi kasus booking, pengadaan, filter dan CSV secara manual pada dataset presentasi. Jangan mengunggah .env, password pribadi, atau dump data pribadi ke GitHub.
