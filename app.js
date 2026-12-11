const books = [];
const menus = {
  anggota: [
    ['overview', 'LayoutDashboard', 'Dashboard'], ['catalog', 'BookOpen', 'Katalog Buku'], ['loans', 'BookMarked', 'Peminjaman Saya'],
    ['booking', 'CalendarDays', 'Ruang Perpustakaan'], ['favorites', 'Heart', 'Buku Favorit'], ['journal', 'NotebookPen', 'Jurnal Membaca'],
    ['community', 'UsersRound', 'Komunitas & Acara'], ['membercard', 'ContactRound', 'Kartu Anggota Digital'], ['assistant', 'Sparkles', 'Asisten Rekomendasi'],
    ['notifications', 'Bell', 'Notifikasi'], ['profile', 'UserRound', 'Profil']
  ],
  pustakawan: [
    ['overview', 'LayoutDashboard', 'Dashboard'], ['catalog', 'BookOpen', 'Katalog & Inventaris'], ['requests', 'ClipboardCheck', 'Konfirmasi Peminjaman'],
    ['returns', 'BookCheck', 'Pengembalian'], ['walkin', 'Footprints', 'Walk-in'], ['fines', 'BadgeDollarSign', 'Denda'],
    ['booking', 'CalendarDays', 'Pemesanan Tempat'], ['members', 'UsersRound', 'Data Anggota'], ['procurement', 'PackagePlus', 'Pengadaan Buku'],
    ['community', 'CalendarHeart', 'Komunitas & Acara'], ['reports', 'ChartNoAxesCombined', 'Laporan Operasional'], ['settings', 'Settings2', 'Pengaturan']
  ],
  manajemen: [
    ['overview', 'LayoutDashboard', 'Dashboard'], ['approvals', 'BadgeCheck', 'Persetujuan Pengadaan'], ['reports', 'ChartNoAxesCombined', 'Laporan & Analitik']
  ]
};
const roles = { anggota: 'Anggota', pustakawan: 'Pustakawan', manajemen: 'Manajemen' };
const bootstrap = window.SMARTLIB_BOOTSTRAP || {};
let smartlibTheme = 'light';
try { if(localStorage.getItem('smartlib-theme')==='dark') smartlibTheme='dark'; } catch (_) {}
function applyTheme(){ document.body.classList.toggle('member-theme',smartlibTheme==='dark'); }
function themeToggle(){return `<button type="button" class="icon-button theme-toggle" data-action="toggle-theme" aria-label="${smartlibTheme==='dark'?'Mode terang':'Mode gelap'}" title="${smartlibTheme==='dark'?'Mode terang':'Mode gelap'}">${icon(smartlibTheme==='dark'?'sun':'moon')}</button>`;}
function brandMarkup(){return `<span class="brand-mark"><img src="assets/brand/smartlib_icon_only.png" alt="" width="36" height="36"></span><span>SmartLib</span>`;}

const state = {
  role: bootstrap.user?.role || null,
  user: bootstrap.user || null,
  loginRole: 'anggota',
  csrfToken: bootstrap.csrfToken || '',
  roleData: null,
  notifications: [],
  memberActivity: [],
  memberActivityUpdatedAt: '',
  memberActivityError: '',
  memberActivityRefreshing: false,
  staffStats: null,
  staffMembers: [],
  walkinLoans: [],
  walkinBookings: [],
  staffBookings: [],
  staffLoans: [],
  spaces: [],
  favoriteIds: new Set(),
  readingLogs: [],
  communityEvents: [],
  communitySuggestions: [],
  staffCommunityEvents: [],
  staffCommunitySuggestions: [],
  categories: [],
  settings: {},
  managementStats: null,
  monthlyTrend: [],
  popularCategories: [],
  categoryStock: [],
  report: null,
  reportStartDate: '',
  reportEndDate: '',
  dataError: '',
  page: 'overview',
  loansTab: 'Aktif',
  bookingType: 'Ruang tertutup',
  catalogSearch: '',
  category: 'Semua kategori',
  availability: 'Semua ketersediaan',
  catalogSort: 'Terpopuler',
  showRackDirectory: false,
  chat: [],
  notificationsRead: false,
  catalogPage: 1,
  unpaidFine: 0,
  memberLoans: [],
  memberFines: [],
  memberPayments: [],
  staffFines: [],
  bookings: [],
  proposals: []
};
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = (name, cls = 'icon') => `<i data-lucide="${name}" class="${cls}" aria-hidden="true"></i>`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]));
const money = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
const newIdempotencyKey = () => `sl-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
const today = new Date();
const dateISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function refreshIcons() { if (window.lucide) window.lucide.createIcons(); }
function toast(message, kind = 'success') {
  const el = $('#toast');
  el.textContent = message;
  el.dataset.kind = kind;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), kind==='success'?3800:6000);
}
async function apiRequest(action, { method = 'GET', body = null, params = {} } = {}) {
  const query = new URLSearchParams({ action, ...params });
  const headers = { 'Accept': 'application/json' };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = state.csrfToken;
  }
  const response = await fetch(`api.php?${query}`, {
    method, cache:'no-store',
    headers,
    body: body === null ? undefined : JSON.stringify(body),
    credentials: 'same-origin'
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Permintaan gagal (${response.status}).`);
  return result;
}
async function signOut() {
  try {
    await apiRequest('logout', { method: 'POST', body: {} });
    window.location.reload();
  } catch (error) {
    toast(error.message,'error');
  }
}
function bookCover(book, compact = false) {
  const title = escapeHTML(book.title);
  const author = escapeHTML(book.author);
  const image = book.cover_url ? `<img class="book-cover-image" src="${escapeHTML(book.cover_url)}" alt="Sampul ${title}" loading="lazy" onload="this.parentNode.classList.add('has-image')" onerror="this.parentNode.classList.remove('has-image');this.remove()">` : '';
  return `<div class="${compact ? 'mini-cover' : 'cover'}" style="background:${book.color || '#426a55'}">${image}<strong>${title}</strong>${compact ? '' : `<span>${author}</span>`}</div>`;
}
function badge(status) {
  let cls = 'badge-gray';
  if (/Dipinjam|Dikonfirmasi|Disetujui|Tersedia|Lunas|Selesai|Sudah diadakan|Anggota aktif|Simulasi berhasil|Tercatat/i.test(status)) cls = 'badge-green';
  if (/Menunggu|Diajukan|Menunggu/i.test(status)) cls = 'badge-amber';
  if (/Terlambat|Ditolak|Belum lunas|Hangus|No-show|Rusak|Hilang|Simulasi gagal/i.test(status)) cls = 'badge-red';
  if (/Diambil/i.test(status)) cls = 'badge-blue';
  return `<span class="badge ${cls}">${escapeHTML(status)}</span>`;
}
function rackLabel(location) {
  const match = String(location || '').match(/^([A-Z]+)-(.+)$/);
  return match ? `Rak ${match[1]} · nomor ${match[2]}` : (location ? `Rak ${location}` : 'Belum ditempatkan');
}
function heading(title, description, action = '') {
  return `<div class="page-heading"><div><div class="eyebrow">${roles[state.role]} · SmartLib</div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}
function landing() {
  const popular = books.slice(0,4);
  const hours=state.settings||{};
  const spaces=state.spaces||[];
  return `<main class="landing">
    ${state.dataError?`<div class="alert" role="alert">${escapeHTML(state.dataError)} <button class="btn btn-sm" data-action="retry-data">Coba lagi</button></div>`:''}
    <header class="public-nav"><a class="brand" href="#" data-action="home">${brandMarkup()}</a>
      <nav class="public-links"><a href="#beranda">Beranda</a><a href="#katalog">Katalog</a><a href="#fasilitas">Fasilitas</a><a href="#tentang">Tentang</a></nav>
      <div class="nav-actions">${themeToggle()}<button class="btn btn-light" data-action="login">Masuk</button><button class="btn btn-primary" data-action="register">Daftar anggota ${icon('arrow-up-right')}</button></div>
    </header>
    <section class="hero" id="beranda"><div class="hero-copy"><div class="eyebrow">Perpustakaan, dengan cara yang lebih dekat</div><h1>Temukan ruang untuk <em>tumbuh.</em></h1>
      <p>Jelajahi bacaan baru, pinjam buku favorit, dan temukan tempat nyaman untuk belajar. Semua dalam satu ruang.</p>
      <div class="search-box">${icon('search')}<input id="landing-search" placeholder="Cari judul, penulis, atau topik..." aria-label="Cari buku"><button class="btn btn-primary" data-action="search-books">Cari buku</button></div>
    </div><div class="hero-art" aria-hidden="true"><div class="book-stack"><div class="book book-a"><small>SEBUAH NOVEL</small><b>Laut<br>Bercerita</b><small>LEILA S. CHUDORI</small></div><div class="book book-b"><small>FILSAFAT</small><b>Filosofi<br>Teras</b><small>HENRY MANAMPIRING</small></div><div class="book book-c"><small>NONFIKSI</small><b>Atomic<br>Habits</b><small>JAMES CLEAR</small></div></div><div class="floating-note">Ruang baca hari ini<span>Tenang, nyaman, dan siap untukmu.</span></div></div></section>
    <section class="section" id="tentang"><div class="stats-strip"><div class="stat-item"><strong>${books.length.toLocaleString('id-ID')}</strong><span>Judul di katalog</span></div><div class="stat-item"><strong>${spaces.length.toLocaleString('id-ID')}</strong><span>Fasilitas aktif</span></div></div></section>
    <section class="section" id="katalog"><div class="section-title"><div><div class="eyebrow">Pilihan dari katalog</div><h2>Cerita yang sedang dicari</h2></div><button class="btn btn-quiet" data-action="open-catalog">Lihat semua ${icon('arrow-right')}</button></div><div class="book-grid">${popular.map(b => `<article class="public-book" data-action="public-book" data-book-id="${Number(b.id)}">${bookCover(b)}<h3>${escapeHTML(b.title)}</h3><p>${escapeHTML(b.author)}</p></article>`).join('')||'<div class="empty-state">Katalog belum memiliki buku.</div>'}</div></section>
    <section class="section"><div class="section-title"><div><div class="eyebrow">Temukan bacaanmu</div><h2>Jelajahi berdasarkan minat</h2></div></div><div class="category-grid">${[...new Set(books.map(book=>book.category).filter(Boolean))].slice(0,4).map((name,index)=>{const count=books.filter(book=>book.category===name).length;const icons=['BookOpen','Lightbulb','Landmark','Brain'];return `<div class="category-card" data-action="category-search" data-category="${escapeHTML(name)}"><span class="icon-wrap">${icon(icons[index%icons.length])}</span><h3>${escapeHTML(name)}</h3><p>${count} judul di katalog</p></div>`}).join('')}</div></section>
    <section class="section" id="fasilitas"><div class="section-title"><div><div class="eyebrow">Bukan hanya soal buku</div><h2>Ruang untuk ide-ide baik</h2></div><button class="btn btn-quiet" data-action="book-space">Pesan tempat ${icon('arrow-right')}</button></div><div class="facility-grid">${spaces.map(space=>`<article class="facility-card">${icon(space.type==='ruang_tertutup'?'door-open':'armchair')}<h3>${escapeHTML(space.name)}</h3><p>${escapeHTML(space.description||`${space.type==='ruang_tertutup'?'Ruang tertutup':'Tempat duduk'} · kapasitas ${Number(space.capacity)} orang`)} · ${escapeHTML(space.location||'')}</p></article>`).join('')||'<div class="empty-state">Informasi fasilitas belum tersedia.</div>'}</div></section>
    <footer class="public-footer"><div class="footer-inner"><div><a class="brand" href="#">${brandMarkup()}</a><p>Ruang Tumbuh Bersama.</p></div><div><strong>Jam operasional</strong><p>Hari kerja, ${escapeHTML(hours.weekday_open||'08:00')}–${escapeHTML(hours.weekday_close||'20:00')} WIB<br>Akhir pekan, ${escapeHTML(hours.weekend_open||'09:00')}–${escapeHTML(hours.weekend_close||'16:00')} WIB</p></div><div><strong>Perpustakaan yang selalu dekat</strong><p>© 2026 SmartLib</p></div></div></footer>
  </main>`;
}
function loginScreen(register = false, selectedRole = 'anggota') {
  const activeRole = Object.prototype.hasOwnProperty.call(roles, selectedRole) ? selectedRole : 'anggota';
  const roleOptions = [
    ['anggota', 'BookOpen', 'Katalog & pinjaman'],
    ['pustakawan', 'ClipboardCheck', 'Operasional perpustakaan'],
    ['manajemen', 'ChartNoAxesCombined', 'Persetujuan & laporan'],
  ];
  return `<main class="login-screen"><section class="login-art"><a class="brand" href="#" data-action="home">${brandMarkup()}</a><div><div class="eyebrow" style="color:var(--lime)">Ruang Tumbuh Bersama</div><h1>${register ? 'Mulai perjalanan membaca yang baru.' : 'Selamat datang kembali di ruang tumbuhmu.'}</h1><p>Temukan koleksi, kelola peminjaman, dan pesan ruang favoritmu dalam satu tempat.</p></div><small style="color:#a9c2b2">© 2026 SmartLib · Ruang Tumbuh Bersama</small></section>
    <section class="login-form-wrap"><form class="login-form" id="${register ? 'register-form' : 'login-form'}"><button type="button" class="btn btn-quiet btn-sm" data-action="home" style="margin-bottom:28px">${icon('arrow-left')} Kembali ke beranda</button><div class="login-theme">${themeToggle()}</div><div class="login-mobile-brand">${brandMarkup()}</div><h2>${register ? 'Buat akun anggota' : `Masuk sebagai ${roles[activeRole]}`}</h2><p>${register ? 'Registrasi mandiri tersedia untuk anggota.' : 'Pilih peran akun, lalu masukkan email dan kata sandi.'}</p>
      ${register ? `<label class="form-field">Nama lengkap<input class="field" required name="name" placeholder="Contoh: Nadia Putri"></label>` : ''}
      ${register ? '' : `<div class="login-role-heading">Pilih jenis akun</div><div class="login-role-grid">${roleOptions.map(([role,iconName,description])=>`<button type="button" class="login-role-card ${activeRole===role?'active':''}" data-action="select-login-role" data-role="${role}" aria-pressed="${activeRole===role}"><span class="login-role-icon">${icon(iconName)}</span><strong>${roles[role]}</strong><small>${description}</small></button>`).join('')}</div><input type="hidden" name="role" value="${activeRole}">`}
      <label class="form-field">Alamat email<input class="field" type="email" name="email" required placeholder="${register ? 'nama@email.com' : 'nama@smartlib.local'}"></label>
      <label class="form-field">Kata sandi<span class="password-wrap"><input class="field" type="password" name="password" required minlength="8" placeholder="Minimal 8 karakter"><button type="button" class="icon-button" data-action="toggle-password" aria-label="Tampilkan kata sandi">${icon('eye')}</button></span></label>
      ${register ? `<label class="form-field">Konfirmasi kata sandi<input class="field" type="password" name="confirm_password" required minlength="8" placeholder="Ulangi kata sandi"></label><label class="login-options" style="justify-content:flex-start;gap:8px"><input type="checkbox" required> Saya menyetujui syarat dan ketentuan anggota</label>` : ''}
      <button class="btn btn-primary" type="submit">${register ? 'Daftar sebagai anggota' : 'Masuk'}</button>
      <div class="demo-roles"><strong>Akses berbasis akun</strong><br>${register ? 'Anggota hanya dapat mendaftar sebagai anggota. Akun Pustakawan dan Manajemen dibuat oleh tim.' : 'Pilih peran akun di atas. Hak akses tetap ditentukan oleh peran yang tersimpan di database.'}</div>
      ${(register || activeRole === 'anggota') ? `<p style="text-align:center;margin-top:18px">${register ? 'Sudah punya akun?' : 'Belum menjadi anggota?'} <a href="#" data-action="${register ? 'login' : 'register'}" style="color:var(--forest);font-weight:800">${register ? 'Masuk' : 'Daftar anggota'}</a></p>` : `<p style="text-align:center;margin-top:18px;color:var(--muted);font-size:10px">Akun ${roles[activeRole]} disediakan oleh tim. Masukkan email dan kata sandi akun di atas.</p>`}
    </form></section></main>`;
}
function statCard(label, value, iconName, note = '') {
  return `<div class="stat-card"><div class="stat-top"><span class="label">${label}</span><span class="stat-icon">${icon(iconName)}</span></div><strong>${value}</strong><span class="label">${note || '&nbsp;'}</span></div>`;
}
function memberOverview() {
  const memberName = escapeHTML(state.user?.name || 'Anggota');
  const activeLoans = state.memberLoans.filter(loan => !['Dikembalikan','Ditolak','Hangus'].includes(loan.status));
  const activeBookings = state.bookings.filter(booking => ['Dikonfirmasi','Check-in'].includes(booking.status));
  const recommendations=personalRecommendations(3);
  const recentActivity=[
    ...state.memberLoans.map(loan=>({label:`Peminjaman ${loan.title}`,at:loan.requested_at})),
    ...state.bookings.map(booking=>({label:`Booking ${booking.room}`,at:booking.start_at})),
  ].filter(item=>item.at).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,3);
  return `${heading(`Selamat datang kembali, ${memberName}`, 'Ini ringkasan aktivitas perpustakaanmu hari ini.', '<button class="btn btn-primary" data-action="open-catalog">'+icon('search')+' Cari & pinjam buku</button>')}
    <div class="welcome-banner"><div><div class="eyebrow">SmartLib · Anggota</div><h1>Ruang Tumbuh Bersama</h1><p>Berikut aktivitas yang terhubung dengan akunmu.</p></div>${icon('book-open-check','welcome-art')}</div>
    <div class="stats-grid">${statCard('Pinjaman aktif',String(activeLoans.length),'BookMarked','Maksimal 1 buku aktif')}${statCard('Total riwayat',String(state.memberLoans.length),'History','Pada akun ini')}${statCard('Denda belum lunas',money(state.unpaidFine),'BadgeAlert',state.unpaidFine?'Selesaikan agar bisa meminjam':'Tidak ada denda')}${statCard('Booking aktif',String(activeBookings.length),'CalendarCheck','Milik akun ini')}</div>
    ${state.unpaidFine?`<div class="alert">${icon('triangle-alert')}<div><strong>Denda belum lunas ${money(state.unpaidFine)}.</strong> Pinjaman baru tidak dapat diajukan sebelum denda diselesaikan. <button class="btn btn-sm btn-quiet" data-page="loans">Lihat & bayar</button></div></div>`:`<div class="alert success">${icon('circle-check')}<div>Tidak ada denda yang belum lunas. Kamu dapat mengajukan peminjaman sesuai aturan.</div></div>`}
    <div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Buku yang sedang dipinjam</h2><p>Jangan lupa kembalikan tepat waktu, ya.</p></div><button class="btn btn-quiet btn-sm" data-page="loans">Lihat semua</button></div>
      ${activeLoans.length ? activeLoans.map(l=>`<div class="loan-row">${bookCover(books.find(b=>b.title===l.title)||{title:l.title,author:l.author,color:'#426a55'},true)}<div class="loan-info"><strong>${escapeHTML(l.title)}</strong><span>${escapeHTML(l.author)} · ${l.status==='Dipinjam'?'diambil':l.status==='Dikonfirmasi'?'siap diambil':'diajukan'} ${escapeHTML(l.borrowed)}</span>${badge(l.status)}${l.status==='Dikonfirmasi'?`<small>Ambil paling lambat ${escapeHTML(l.pickupDeadline)}</small>`:''}</div><div class="due"><strong>${l.status==='Dipinjam'?(l.late?`Terlambat ${l.late} hari`:'Jatuh tempo'):'Tahap pinjaman'}</strong>${l.status==='Dipinjam'?escapeHTML(l.due):l.status==='Dikonfirmasi'?escapeHTML(l.pickupDeadline):'Menunggu pustakawan'}</div></div>`).join('') : `<div class="empty-state">${icon('book-x')}<h3>Belum ada pinjaman aktif</h3><p>Daftar pinjaman hanya menampilkan data akunmu.</p></div>`}
    </section><section class="card card-pad"><div class="card-title"><div><h2>Rekomendasi katalog</h2><p>Judul aktual dari koleksi SmartLib.</p></div><button class="icon-button" data-page="assistant">${icon('arrow-right')}</button></div><div class="recommend-row">${recommendations.length?recommendations.map(b=>`<div class="recommend-item">${bookCover(b,true)}<strong>${escapeHTML(b.title)}</strong><small>${escapeHTML(b.category||'')}</small></div>`).join(''):'<p class="muted">Belum ada buku dalam katalog.</p>'}</div></section></div>
    <div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Notifikasi terbaru</h2><p>Informasi penting untukmu.</p></div><button class="btn btn-quiet btn-sm" data-page="notifications">Lihat semua</button></div><div class="activity">${state.notifications.slice(0,2).map(item=>`<div class="activity-item"><span class="activity-dot"></span><div><strong>${escapeHTML(item.title)}</strong> — ${escapeHTML(item.message)}<small>${escapeHTML(formatDateTime(item.created_at))}</small></div></div>`).join('')||'<p class="muted">Belum ada notifikasi.</p>'}</div></section><section class="card card-pad"><div class="card-title"><div><h2>Aktivitas terakhir</h2><p>Transaksi pada akunmu.</p></div></div><div class="activity">${recentActivity.map(item=>`<div class="activity-item"><span class="activity-dot"></span><div>${escapeHTML(item.label)}<small>${escapeHTML(formatDateTime(item.at))}</small></div></div>`).join('')||'<p class="muted">Belum ada transaksi.</p>'}</div></section></div>`;
}
function favoriteButton(bookId, saved) {
  if (state.role !== 'anggota') return '';
  return `<button class="favorite-toggle ${saved?'is-saved':''}" data-action="toggle-favorite" data-book-id="${Number(bookId)}" aria-label="${saved?'Hapus dari favorit':'Simpan ke favorit'}">${icon('heart')} ${saved?'Tersimpan':'Favorit'}</button>`;
}
function favoritesPage() {
  const savedBooks = books.filter(book=>state.favoriteIds.has(Number(book.id)));
  const available = savedBooks.filter(book=>Number(book.stock)>0).length;
  const unavailable = savedBooks.length-available;
  return `${heading('Buku favorit','Simpan judul yang ingin kamu baca nanti.') }
    <div class="stats-grid">${statCard('Judul favorit',String(savedBooks.length),'Heart','Khusus akunmu')}${statCard('Stok tersedia',String(available),'BookOpenCheck','Ada eksemplar siap dipinjam')}${statCard('Stok habis',String(unavailable),'Bookmark','Periksa kembali nanti')}</div>
    ${savedBooks.length?`<div class="catalog-grid favorite-grid">${savedBooks.map(book=>`<article class="catalog-card card">${bookCover(book)}<h3>${escapeHTML(book.title)}</h3><p>${escapeHTML(book.author)}</p><div class="catalog-meta"><span>${escapeHTML(book.category)}</span>${badge(Number(book.stock)>0?`Tersedia ${book.stock}`:'Habis')}</div><div class="favorite-actions">${favoriteButton(book.id,true)}<button class="btn btn-primary btn-sm" data-action="book-detail" data-book-id="${Number(book.id)}">Lihat buku</button></div></article>`).join('')}</div>`:`<section class="empty-state card">${icon('heart')}<h3>Belum ada buku favorit</h3><p>Simpan buku dari katalog dengan tombol hati untuk menemukannya lagi di sini.</p><button class="btn btn-primary" data-page="catalog">Jelajahi katalog</button></section>`}`;
}
function readingJournalPage() {
  const logs = state.readingLogs;
  const year = new Date().getFullYear();
  const currentYear = logs.filter(log=>String(log.reading_date).startsWith(String(year)));
  const pages = currentYear.reduce((sum,log)=>sum+Number(log.pages_read||0),0);
  const goal = 24;
  const finished = new Set(currentYear.filter(log=>log.status==='selesai').map(log=>log.book_id||log.title_snapshot)).size;
  const readingDates = [...new Set(logs.map(log=>String(log.reading_date).slice(0,10)))].sort().reverse();
  let streak = 0;
  const day = new Date();
  day.setHours(0,0,0,0);
  for (const date of readingDates) {
    const expected = new Date(day);
    expected.setDate(expected.getDate()-streak);
    if (date !== dateISOFor(expected)) break;
    streak++;
  }
  const progress = Math.min(100,Math.round(finished/goal*100));
  return `${heading('Jurnal membaca','Catat progres bacaan, halaman, dan suasana hatimu.','<button class="btn btn-primary" data-action="new-reading-log">'+icon('plus')+' Tulis catatan</button>')}
    <div class="stats-grid">${statCard('Catatan',String(logs.length),'NotebookPen',`Sejak bergabung`)}${statCard('Halaman tercatat',pages.toLocaleString('id-ID'),'BookOpen',`Tahun ${year}`)}${statCard('Target tahunan',`${finished}/${goal}`,'Goal',`${progress}% tercapai`)}${statCard('Streak membaca',`${streak} hari`,'Flame','Hari berturut-turut')}</div>
    <section class="card card-pad journal-progress"><div class="card-title"><div><h2>Progres target tahunan</h2><p>${finished} buku selesai dari target ${goal} buku tahun ini.</p></div><strong>${progress}%</strong></div><div class="progress-track"><span style="width:${progress}%"></span></div></section>
    <div class="journal-list">${logs.length?logs.map(log=>`<article class="card journal-entry"><div><div class="journal-entry-head"><h3>${escapeHTML(log.title_snapshot)}</h3>${badge(log.status==='selesai'?'Selesai':log.status==='dijeda'?'Dijeda':'Sedang dibaca')}</div><p>${escapeHTML(log.reflection||'Belum ada catatan refleksi.')}</p><small>${escapeHTML(formatDate(log.reading_date))} · ${Number(log.pages_read)} halaman dibaca</small></div><button class="icon-button" data-action="delete-reading-log" data-log-id="${Number(log.id)}" aria-label="Hapus catatan">${icon('trash-2')}</button></article>`).join(''):`<section class="empty-state card"><h3>Jurnalmu dimulai dari sini</h3><p>Simpan bacaan pertama dan progres halamanmu.</p></section>`}</div>`;
}
function dateISOFor(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function communityPage() {
  const events = state.communityEvents.filter(item=>item.type!=='pengumuman');
  const announcements = state.communityEvents.filter(item=>item.type==='pengumuman');
  const joined = events.filter(item=>item.my_rsvp==='terdaftar').length;
  const suggestions = state.communitySuggestions;
  return `${heading('Komunitas dan acara','Ikuti kegiatan, diskusi buku, dan usulkan bacaan untuk koleksi.') }
    <div class="stats-grid">${statCard('Agenda komunitas',String(events.length),'CalendarDays','Acara dan diskusi')}${statCard('Acara diikuti',String(joined),'UsersRound','Pada akunmu')}${statCard('Usulan buku',String(suggestions.length),'BookPlus','Dari komunitas')}${statCard('Bacaan populer',String(new Set(suggestions.map(item=>item.title)).size),'Sparkles','Usulan anggota')}</div>
    <div class="community-layout"><section class="community-events"><div class="card-title"><div><h2>Agenda mendatang</h2><p>Daftar dan simpan tempatmu.</p></div></div>${events.length?events.map(event=>`<article class="card event-card"><div class="event-date">${event.starts_at?escapeHTML(new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short'}).format(new Date(String(event.starts_at).replace(' ','T')))):'Agenda'}</div><div class="event-info"><div class="eyebrow">${event.type==='diskusi'?'Diskusi buku':'Kegiatan SmartLib'}</div><h3>${escapeHTML(event.title)}</h3><p>${escapeHTML(event.description)}</p><small>${event.starts_at?escapeHTML(formatDate(event.starts_at)):'Tanggal menyusul'} · ${event.starts_at?escapeHTML(new Date(String(event.starts_at).replace(' ','T')).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})):'Waktu menyusul'} · ${escapeHTML(event.location||'')}</small><div class="event-foot"><span>${Number(event.rsvp_count)}${event.capacity?` / ${Number(event.capacity)}`:''} peserta</span><button class="btn ${event.my_rsvp==='terdaftar'?'btn-light':'btn-lime'} btn-sm" data-action="event-rsvp" data-event-id="${Number(event.id)}" data-registered="${event.my_rsvp==='terdaftar'?'false':'true'}">${event.my_rsvp==='terdaftar'?'Batalkan keikutsertaan':'Ikut acara'}</button></div></div></article>`).join(''):`<div class="empty-state card"><h3>Belum ada acara mendatang</h3></div>`}</section>
    <aside class="community-side"><section class="card card-pad"><div class="card-title"><div><h2>Pengumuman perpustakaan</h2></div></div>${announcements.map(item=>`<article class="announcement"><div class="eyebrow">Informasi SmartLib</div><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p><small>${escapeHTML(formatDate(item.starts_at))}</small></article>`).join('')||'<p class="muted">Belum ada pengumuman.</p>'}</section>
    <section class="card card-pad"><div class="card-title"><div><h2>Usulkan buku</h2><p>Beri tahu pustakawan judul yang ingin kamu baca.</p></div></div><form id="community-suggestion-form" class="form-grid"><label class="form-field full">Judul buku<input class="field" name="title" required maxlength="200"></label><label class="form-field full">Penulis<input class="field" name="author" required maxlength="160"></label><label class="form-field full">Alasan<textarea class="textarea" name="reason" required maxlength="1000"></textarea></label><button class="btn btn-primary form-field full">Kirim usulan</button></form></section>
    <section class="card card-pad"><div class="card-title"><div><h2>Usulan komunitas</h2><p>Dukung judul pilihan anggota lain.</p></div></div>${suggestions.map(item=>`<article class="suggestion-row"><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.author)} · ${escapeHTML(item.member_name)}</small><p>${escapeHTML(item.reason)}</p><div>${badge(item.status==='baru'?'Baru':item.status==='diterima'?'Disetujui':item.status==='ditolak'?'Ditolak':'Dipertimbangkan')}<button class="btn btn-quiet btn-sm" data-action="suggestion-vote" data-suggestion-id="${Number(item.id)}" data-voted="${Number(item.voted)?'false':'true'}">${Number(item.voted)?'♥ Didukung':'♡ Dukung'} · ${Number(item.vote_count)}</button></div></article>`).join('')||'<p class="muted">Jadilah yang pertama mengusulkan buku.</p>'}</section></aside></div>`;
}
function staffCommunityPage() {
  const events = state.staffCommunityEvents;
  const suggestions = state.staffCommunitySuggestions;
  const activeEvents = events.filter(event=>event.status==='aktif').length;
  const pendingSuggestions = suggestions.filter(item=>['baru','dipertimbangkan'].includes(item.status)).length;
  const eventStatus = status => ({ aktif:'Aktif',dibatalkan:'Dibatalkan',selesai:'Selesai' })[status] || status;
  const suggestionStatus = status => ({ baru:'Baru',dipertimbangkan:'Dipertimbangkan',diterima:'Disetujui',ditolak:'Ditolak' })[status] || status;
  return `${heading('Komunitas & acara','Kelola agenda publik dan tindak lanjuti usulan bacaan anggota.','<button class="btn btn-primary" data-action="new-staff-event">'+icon('plus')+' Buat agenda</button>')}
    <div class="stats-grid">${statCard('Agenda aktif',String(activeEvents),'CalendarCheck','Acara dan pengumuman')}${statCard('Usulan menunggu',String(pendingSuggestions),'BookPlus','Perlu ditinjau')}${statCard('Usulan buku',String(suggestions.length),'BookOpen','Dari komunitas')}${statCard('Pendaftar acara',events.filter(event=>event.status==='aktif').reduce((sum,event)=>sum+Number(event.rsvp_count||0),0).toLocaleString('id-ID'),'UsersRound','Total RSVP aktif')}</div>
    <div class="community-layout"><section class="community-events"><div class="card-title"><div><h2>Agenda perpustakaan</h2><p>Buat, perbarui status, atau batalkan acara untuk anggota.</p></div></div>${events.length?events.map(event=>`<article class="card event-card"><div class="event-date">${event.starts_at?escapeHTML(new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short'}).format(new Date(String(event.starts_at).replace(' ','T')))):'Info'}</div><div class="event-info"><div class="eyebrow">${event.type==='diskusi'?'Diskusi buku':event.type==='pengumuman'?'Pengumuman':'Kegiatan SmartLib'}</div><h3>${escapeHTML(event.title)}</h3><p>${escapeHTML(event.description)}</p><small>${event.starts_at?escapeHTML(formatDate(event.starts_at)):'Tanpa jadwal'}${event.starts_at?` · ${escapeHTML(new Date(String(event.starts_at).replace(' ','T')).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}))}`:''} · ${escapeHTML(event.location||'Lokasi belum ditentukan')} · ${Number(event.rsvp_count||0)} peserta</small><div class="event-foot">${badge(eventStatus(event.status))}<div class="event-admin-actions">${event.status==='aktif'?`<button class="btn btn-light btn-sm" data-action="staff-event-status" data-event-id="${Number(event.id)}" data-status="selesai">Tandai selesai</button><button class="btn btn-danger btn-sm" data-action="staff-event-status" data-event-id="${Number(event.id)}" data-status="dibatalkan">Batalkan</button>`:event.status==='dibatalkan'?`<button class="btn btn-light btn-sm" data-action="staff-event-status" data-event-id="${Number(event.id)}" data-status="aktif">Aktifkan kembali</button>`:''}</div></div></div></article>`).join(''):`<div class="empty-state card"><h3>Belum ada agenda</h3><p>Buat acara, diskusi buku, atau pengumuman pertama.</p></div>`}</section>
    <aside class="community-side"><section class="card card-pad"><div class="card-title"><div><h2>Usulan buku anggota</h2><p>Tinjau minat baca dan perbarui status usulan.</p></div></div>${suggestions.length?suggestions.map(item=>`<article class="suggestion-row"><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.author)} · ${escapeHTML(item.member_name)} · ${Number(item.vote_count||0)} dukungan</small><p>${escapeHTML(item.reason)}</p><div class="suggestion-admin-actions">${badge(suggestionStatus(item.status))}${item.status==='baru'?`<button class="btn btn-light btn-sm" data-action="staff-suggestion-status" data-suggestion-id="${Number(item.id)}" data-status="dipertimbangkan">Tinjau</button>`:''}${item.status!=='diterima'?`<button class="btn btn-primary btn-sm" data-action="staff-suggestion-status" data-suggestion-id="${Number(item.id)}" data-status="diterima">Setujui</button>`:''}${item.status!=='ditolak'?`<button class="btn btn-danger btn-sm" data-action="staff-suggestion-status" data-suggestion-id="${Number(item.id)}" data-status="ditolak">Tolak</button>`:''}</div></article>`).join(''):`<div class="empty-state"><h3>Belum ada usulan</h3><p>Usulan anggota akan muncul di sini untuk ditinjau.</p></div>`}</section>
    <section class="card card-pad"><div class="eyebrow">Privasi anggota</div><p class="muted">Jurnal membaca dan buku favorit tetap bersifat pribadi. Halaman ini hanya menampilkan agenda publik dan usulan komunitas.</p></section></aside></div>`;
}
function staffOverview() {
  const management = state.role === 'manajemen';
  const stats = management ? (state.managementStats || {}) : (state.staffStats || {});
  const pendingRequests = state.pendingRequests || [];
  const proposalStatus = status => ({ menunggu:'Menunggu',disetujui:'Disetujui',ditolak:'Ditolak',sudah_diadakan:'Sudah diadakan' })[status] || status;
  return `${heading(management ? 'Ikhtisar perpustakaan' : `Selamat pagi, ${escapeHTML(state.user?.name||'Pustakawan')}`, management ? 'Pantau kinerja perpustakaan dan keputusan penting.' : 'Ringkasan operasional perpustakaan hari ini.', management ? '' : `<button class="btn btn-primary" data-action="walkin">${icon('plus')} Transaksi walk-in</button>`)}
    <div class="welcome-banner"><div><div class="eyebrow">${management ? 'Ringkasan manajemen' : `Operasional · ${new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric'}).format(new Date())}`}</div><h1>${management ? 'Satu ruang, banyak kemungkinan.' : 'Perpustakaan berjalan baik hari ini.'}</h1><p>${management ? 'Berikut perkembangan SmartLib selama periode berjalan.' : `${pendingRequests.filter(request=>request.status==='diajukan').length} pengajuan menunggu keputusan pustakawan.`}</p></div>${icon(management ? 'chart-no-axes-combined' : 'library','welcome-art')}</div>
    <div class="stats-grid">${statCard(management?'Total eksemplar':'Total eksemplar',Number(stats.total_copies||0).toLocaleString('id-ID'),'BookOpen','Koleksi dalam database')}${statCard(management?'Anggota aktif':'Tersedia',Number(management?stats.active_members:stats.available_copies||0).toLocaleString('id-ID'),'UsersRound','Data sesuai akses peran')}${statCard(management?'Peminjaman bulan ini':'Sedang dipinjam',Number(management?stats.monthly_loans:stats.borrowed_copies||0).toLocaleString('id-ID'),'BookMarked','Dihitung dari database')}${statCard(management?'Usulan menunggu':'Permintaan menunggu',Number(management?stats.pending_proposals:stats.pending_loans||0).toLocaleString('id-ID'),'ClipboardList','Perlu ditinjau')}</div>
    ${management ? `<div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Peminjaman bulanan</h2><p>12 bulan terakhir, berdasarkan waktu pengambilan.</p></div></div>${chart(state.monthlyTrend)}</section><section class="card card-pad"><div class="card-title"><div><h2>Kategori terpopuler</h2><p>Jumlah transaksi pinjam aktual.</p></div></div>${categoryBars(state.popularCategories)}</section></div>
      <div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Status transaksi</h2><p>Ringkasan peminjaman bulan ini.</p></div></div><div class="activity"><div class="activity-item"><span class="activity-dot"></span><div>Total judul buku <strong>${Number(stats.total_titles||0).toLocaleString('id-ID')}</strong></div></div><div class="activity-item"><span class="activity-dot" style="background:#d7ac58"></span><div>Denda terbayar <strong>${money(Number(stats.paid_fines||0))}</strong></div></div><div class="activity-item"><span class="activity-dot" style="background:#cf8076"></span><div>Denda belum lunas <strong>${money(Number(stats.unpaid_fines||0))}</strong></div></div></div></section><section class="card card-pad"><div class="card-title"><div><h2>Keputusan menunggu</h2><p>Usulan pengadaan buku.</p></div><button class="btn btn-quiet btn-sm" data-page="approvals">Tinjau</button></div>${state.proposals.filter(p=>p.status==='Menunggu').map(p=>`<div class="loan-row"><div class="stat-icon">${icon('package')}</div><div class="loan-info"><strong>${escapeHTML(p.title)}</strong><span>${p.quantity} eksemplar · ${money(p.price)}</span></div>${badge(p.status)}</div>`).join('') || '<p class="muted">Tidak ada usulan yang menunggu.</p>'}</section></div>` :
    `<div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Antrean konfirmasi</h2><p>Permintaan peminjaman dari anggota.</p></div><button class="btn btn-quiet btn-sm" data-page="requests">Lihat antrean</button></div>${pendingRequests.length ? pendingRequests.slice(0,3).map(request=>`<div class="loan-row"><div class="avatar">${escapeHTML(request.member_name.split(' ').map(x=>x[0]).slice(0,2).join(''))}</div><div class="loan-info"><strong>${escapeHTML(request.member_name)}</strong><span>${escapeHTML(request.book_title)} · ${escapeHTML(formatDate(request.requested_at))}</span></div>${badge('Menunggu')}</div>`).join('') : '<div class="empty-state"><h3>Tidak ada pengajuan menunggu</h3></div>'}</section><section class="card card-pad"><div class="card-title"><div><h2>Stok tersedia per kategori</h2><p>Jumlah eksemplar yang siap dipinjam.</p></div><button class="btn btn-quiet btn-sm" data-page="catalog">Inventaris</button></div>${categoryBars(state.categoryStock)}</section></div>
      <div class="dashboard-grid"><section class="card card-pad"><div class="card-title"><div><h2>Ringkasan hari ini</h2><p>Angka dari transaksi database.</p></div></div><div class="activity"><div class="activity-item"><span class="activity-dot"></span><div>Pengembalian hari ini <strong>${Number(stats.returns_today||0)} buku</strong></div></div><div class="activity-item"><span class="activity-dot"></span><div>Denda belum lunas <strong>${money(Number(stats.unpaid_fines||0))}</strong></div></div><div class="activity-item"><span class="activity-dot"></span><div>Booking tempat hari ini <strong>${Number(stats.bookings_today||0)} pesanan</strong></div></div></div></section><section class="card card-pad"><div class="card-title"><div><h2>Pengingat operasional</h2></div></div><div class="alert info">${icon('clock-3')} <div>Jam layanan diatur sesuai parameter perpustakaan. Pengajuan disetujui tidak dapat diambil setelah batas cutoff.</div></div><button class="btn btn-quiet btn-sm" data-page="settings">Atur jam operasional</button></section></div>`}`;
}
function chart(rows) {
  const data=Array.isArray(rows)?rows:[];
  if(!data.length)return '<div class="empty-state"><p>Belum ada transaksi pada periode grafik.</p></div>';
  const max=Math.max(1,...data.map(row=>Number(row.value||0)));
  return `<div class="chart">${data.map(row=>{const [year,month]=String(row.period).split('-');const label=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(Number(year),Number(month)-1,1)));const height=Number(row.value)?Math.max(4,Number(row.value)/max*100):0;return `<div class="chart-col"><div class="chart-bar" style="height:${height}%"></div><small>${label} ${year}</small><small>${Number(row.value)}</small></div>`}).join('')}</div><div class="legend" style="margin-top:14px"><span>Peminjaman aktual · berdasarkan tanggal diambil</span></div>`;
}
function categoryBars(rows) {
  const data=Array.isArray(rows)?rows:[];
  if(!data.length)return '<div class="empty-state"><p>Belum ada data kategori untuk ditampilkan.</p></div>';
  const max=Math.max(1,...data.map(row=>Number(row.value||row.loans||0)));
  return data.map(row=>{const count=Number(row.value||row.loans||0);const label=escapeHTML(row.label||row.category||'Tanpa kategori');return `<div class="category-bar"><span>${label}</span><div class="bar-track"><div class="bar-fill" style="width:${count/max*100}%"></div></div><strong>${count.toLocaleString('id-ID')}</strong></div>`}).join('');
}
function catalogPage() {
  const list = books.filter(b => (state.catalogSearch === '' || `${b.title} ${b.author} ${b.category} ${b.isbn||''}`.toLowerCase().includes(state.catalogSearch.toLowerCase())) && (state.category === 'Semua kategori' || b.category === state.category) && (state.availability === 'Semua ketersediaan' || (state.availability === 'Tersedia' ? b.stock > 0 : b.stock === 0)));
  if(state.catalogSort==='Judul A–Z')list.sort((a,b)=>a.title.localeCompare(b.title,'id'));
  if(state.catalogSort==='Tahun terbaru')list.sort((a,b)=>b.year-a.year);
  const pageSize=6, pageCount=Math.max(1,Math.ceil(list.length/pageSize));
  state.catalogPage=Math.min(state.catalogPage,pageCount);
  const visible=list.slice((state.catalogPage-1)*pageSize,state.catalogPage*pageSize);
  const admin = state.role !== 'anggota';
  const addButton = admin ? `<button class="btn btn-primary" data-action="add-book">${icon('plus')} Tambah buku</button>` : '';
  const rackButton = `<button class="btn btn-light" data-action="toggle-rack-directory">${icon('map-pin')} ${state.showRackDirectory?'Tutup daftar rak':'Lihat daftar rak'}</button>`;
  const rackGroups = [...new Set(list.map(book=>book.rack).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'));
  return `${heading(admin?'Katalog & inventaris':'Jelajahi katalog',admin?'Kelola koleksi dan pantau ketersediaan eksemplar.':'Temukan bacaan berikutnya dari koleksi SmartLib.',addButton)}
    <div class="card card-pad"><div class="toolbar"><input class="field" id="catalog-search" placeholder="Cari judul, penulis, atau ISBN..." value="${state.catalogSearch}"><select class="select" id="category-filter"><option>Semua kategori</option>${[...new Set(books.map(b=>b.category))].map(x=>`<option ${state.category===x?'selected':''}>${x}</option>`).join('')}</select><select class="select" id="availability-filter">${['Semua ketersediaan','Tersedia','Habis'].map(x=>`<option ${state.availability===x?'selected':''}>${x}</option>`).join('')}</select><select class="select" id="catalog-sort">${['Terpopuler','Judul A–Z','Tahun terbaru'].map(x=>`<option ${state.catalogSort===x?'selected':''}>${x}</option>`).join('')}</select>${rackButton}</div>
      ${state.showRackDirectory ? `<section class="rack-directory"><div class="card-title"><div><h2>Daftar lokasi rak</h2><p>Kode rak dan nomor posisi buku di koleksi.</p></div></div><div class="table-wrap"><table><thead><tr><th>Lokasi</th><th>Buku</th><th>Eksemplar tersedia</th></tr></thead><tbody>${rackGroups.map(rack=>`<tr><td><strong>${escapeHTML(rackLabel(rack))}</strong></td><td>${list.filter(book=>book.rack===rack).map(book=>escapeHTML(book.title)).join(', ')}</td><td>${list.filter(book=>book.rack===rack).reduce((sum,book)=>sum+Number(book.stock||0),0)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${list.length ? `<div class="catalog-grid">${visible.map(b=>`<article class="catalog-card card" data-action="book-detail" data-book-id="${Number(b.id)}">${bookCover(b)}<div class="catalog-card-heading"><h3>${escapeHTML(b.title)}</h3>${favoriteButton(b.id,state.favoriteIds.has(Number(b.id)))}</div><p>${escapeHTML(b.author)}</p><div class="catalog-meta"><span>${escapeHTML(b.category)}</span>${badge(b.stock ? `Tersedia ${b.stock}` : 'Habis')}</div><div class="catalog-location">${icon('map-pin')} ${escapeHTML(rackLabel(b.rack))}</div><button class="btn ${admin?'btn-light':'btn-primary'} btn-sm" style="width:100%;margin-top:11px" data-action="${admin?'edit-book':'book-detail'}" data-book-id="${Number(b.id)}">${admin?'Kelola inventaris':'Lihat detail'}</button></article>`).join('')}</div><div class="pagination"><span>Menampilkan ${(state.catalogPage-1)*pageSize+1}–${Math.min(state.catalogPage*pageSize,list.length)} dari ${list.length} buku</span><span><button data-action="catalog-page" data-page-number="${Math.max(1,state.catalogPage-1)}" ${state.catalogPage===1?'disabled':''} aria-label="Halaman sebelumnya">‹</button> <button aria-label="Halaman saat ini">${state.catalogPage} / ${pageCount}</button> <button data-page-number="${Math.min(pageCount,state.catalogPage+1)}" data-action="catalog-page" ${state.catalogPage===pageCount?'disabled':''} aria-label="Halaman berikutnya">›</button></span></div>` : `<div class="empty-state">${icon('book-x')}<h3>Buku tidak ditemukan</h3><p>Coba ubah kata kunci atau filter pencarianmu.</p></div>`}
    </div>`;
}
function loansPage() {
  const active = state.loansTab === 'Aktif';
  const activeItems = state.memberLoans.filter(l=>!['Dikembalikan','Ditolak','Hangus'].includes(l.status));
  const historyItems = state.memberLoans.filter(l=>['Dikembalikan','Ditolak','Hangus'].includes(l.status));
  const items = active ? activeItems : historyItems;
  const fineTotal = state.memberLoans.reduce((sum,loan)=>sum+Number(loan.fine_amount||0),0);
  const paidTotal = state.memberLoans.filter(loan=>loan.status==='Dikembalikan').reduce((sum,loan)=>sum+Number(loan.fine_amount||0),0);
  const current = activeItems[0];
  return `${heading('Peminjaman saya','Pantau status pinjaman, tanggal kembali, dan denda pada akunmu.')}
    <div class="stats-grid">${statCard('Buku aktif',`${activeItems.length} dari 1`,'BookMarked','Batas pinjaman aktif')}${statCard('Total transaksi',String(state.memberLoans.length),'History','Pada akun ini')}${statCard('Denda tertunda',money(state.unpaidFine),'BadgeAlert','Belum dibayar')}${statCard('Denda tercatat',money(paidTotal),'BadgeCheck','Dari riwayat pengembalian')}</div>
    ${state.unpaidFine?`<div class="alert">${icon('triangle-alert')}<div><strong>Denda belum lunas ${money(state.unpaidFine)}.</strong> Pinjaman baru diblokir sampai denda diselesaikan. Pembayaran hanya simulasi sandbox dan tercatat di riwayat.</div></div><section class="card card-pad"><div class="card-title"><div><h2>Denda yang dapat dibayar</h2><p>Pembayaran simulasi tersedia setelah buku dikembalikan.</p></div></div>${state.memberFines.filter(fine=>fine.status==='belum_lunas').map(fine=>`<div class="loan-row"><div class="loan-info"><strong>${escapeHTML(fine.book_title)}</strong><span>${Number(fine.days_late)} hari terlambat · tagihan #${Number(fine.fine_id)}${Number(fine.damage_amount)>0?` · kompensasi ${money(Number(fine.damage_amount))}`:''}</span></div><strong>${money(Number(fine.amount))}</strong><button class="btn btn-primary btn-sm" data-action="pay-fine" data-fine-id="${Number(fine.fine_id)}" data-amount="${Number(fine.amount)}">Bayar simulasi</button></div>`).join('')||'<p class="muted">Denda jatuh tempo yang sedang berjalan akan difinalisasi setelah buku dikembalikan.</p>'}</section>`:''}
    ${current?`<section class="card loan-detail-card"><div class="loan-detail-cover">${bookCover(books.find(book=>book.title===current.title)||{title:current.title,author:current.author,color:'#426a55'})}</div><div class="loan-detail-main"><div class="card-title"><div><div class="eyebrow">${current.status==='Diajukan'?'Menunggu konfirmasi':current.status==='Dikonfirmasi'?'Siap diambil':'Sedang dipinjam'}</div><h2>${escapeHTML(current.title)}</h2><p>${escapeHTML(current.author)}</p></div>${badge(current.status)}</div><div class="loan-detail-meta"><div><small>${current.status==='Dipinjam'?'Tanggal diambil':'Tanggal pengajuan'}</small><strong>${escapeHTML(current.borrowed)}</strong></div><div><small>${current.status==='Dikonfirmasi'?'Batas pengambilan':'Jatuh tempo'}</small><strong>${current.status==='Dikonfirmasi'?escapeHTML(current.pickupDeadline):current.status==='Dipinjam'?escapeHTML(current.due):'Mulai 7 hari saat diambil'}</strong></div><div><small>Lokasi rak</small><strong>${escapeHTML(rackLabel(current.rack))}</strong></div><div><small>Kode eksemplar</small><strong>${escapeHTML(current.barcode||'—')}</strong></div></div>${current.status==='Dipinjam'?`<div class="loan-progress"><span style="width:${loanProgress(current)}%"></span></div><div class="loan-detail-foot"><span>${current.late?`Terlambat ${current.late} hari · denda berjalan ${money(current.fine)}`:'Masa pinjam 7 hari · tanpa perpanjangan'}</span>${current.late?'<span class="muted">Denda difinalisasi saat pengembalian.</span>':''}</div>`:''}</div></section>`:`<section class="empty-state card"><h3>Tidak ada pinjaman aktif</h3><p>Ajukan buku dari katalog untuk mulai membaca.</p><button class="btn btn-primary" data-page="catalog">Jelajahi katalog</button></section>`}
    <section class="card card-pad" style="margin-top:16px"><div class="card-title"><div><h2>Riwayat peminjaman</h2><p>Semua pengajuan dan pengembalian pada akunmu.</p></div><div class="segmented"><button class="${active?'active':''}" data-tab="Aktif">Aktif (${activeItems.length})</button><button class="${!active?'active':''}" data-tab="Riwayat">Riwayat (${historyItems.length})</button></div></div>
    ${items.length?`<div class="table-wrap"><table><thead><tr><th>Buku</th><th>Tanggal pinjam</th><th>Jatuh tempo</th><th>Status</th><th>Keterlambatan</th><th>Denda</th><th>Eksemplar</th></tr></thead><tbody>${items.map(loan=>`<tr><td><strong>${escapeHTML(loan.title)}</strong><br><span class="muted">${escapeHTML(loan.author)}</span></td><td>${escapeHTML(loan.borrowed)}</td><td>${escapeHTML(loan.due)}</td><td>${badge(loan.status)}</td><td>${loan.late?`${loan.late} hari`:'—'}</td><td>${Number(loan.fine_amount)?money(Number(loan.fine_amount)):'—'}</td><td>${escapeHTML(loan.barcode||'—')}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>${active?'Belum ada peminjaman aktif':'Belum ada riwayat peminjaman'}</h3><p>Transaksi yang tercatat untuk akunmu muncul di sini.</p></div>`}</section>
    ${state.memberPayments.length?`<section class="card card-pad" style="margin-top:16px"><div class="card-title"><div><h2>Riwayat pembayaran</h2><p>Transaksi denda tersimpan pada akunmu.</p></div></div><div class="table-wrap"><table><thead><tr><th>Referensi</th><th>Metode</th><th>Nominal</th><th>Status</th><th>Waktu</th></tr></thead><tbody>${state.memberPayments.map(payment=>`<tr><td>${escapeHTML(payment.reference_code||'—')}</td><td>${payment.method==='tunai'?'Tunai':payment.method==='qris_sandbox'?'QRIS sandbox':'Transfer sandbox'}</td><td>${money(Number(payment.amount))}</td><td>${badge(payment.status==='simulasi_berhasil'?'Simulasi berhasil':payment.status==='simulasi_gagal'?'Simulasi gagal':payment.status==='dibatalkan'?'Dibatalkan':'Tercatat')}</td><td>${escapeHTML(formatDate(payment.paid_at))}</td></tr>`).join('')}</tbody></table></div></section>`:''}
    <p class="muted" style="font-size:9px;margin:12px 2px">Denda keterlambatan Rp1.000 per hari kalender. Total denda tercatat ${money(fineTotal)}.</p>`;
}
function bookingActions(b, staff=false){
 const status=b.status, id=Number(b.id), start=b.start_at, end=b.end_at;
 const now=Date.now(), st=Date.parse(String(start).replace(' ','T')+'+07:00'), en=Date.parse(String(end).replace(' ','T')+'+07:00');
 const confirmed=['Dikonfirmasi','dikonfirmasi'].includes(status), checked=['Check-in','check_in'].includes(status);
 const button=(action,label,cls='btn-light',extra='')=>`<button class="btn ${cls} btn-sm" data-action="${action}" data-booking-id="${id}" ${extra}>${label}</button>`;
 let out=[];
 if(confirmed && now>=st && now<=st+15*60000 && now<en)out.push(button(staff?'staff-checkin':'checkin','Check-in'));
 if(confirmed && now<st)out.push(button('reschedule-booking','Ubah jadwal','btn-light',`data-end="${escapeHTML(end)}"`));
 if(confirmed && now<st)out.push(button('cancel-booking','Batalkan','btn-danger',`data-code="${escapeHTML(b.code||b.booking_code)}"`));
 if((confirmed && now<st || checked && now<en) && en-st<3*3600000)out.push(button('extend-booking','Tambah 1 jam','btn-primary',`data-end="${escapeHTML(end)}"`));
 if(checked && now<en)out.push(button('checkout-booking','Selesai lebih awal'));
 return out.length?`<div class="booking-actions">${out.join('')}</div>`:'—';
}
function bookingPage() {
  const spaces = state.spaces.filter(space=>state.bookingType==='Ruang tertutup'?space.type==='ruang_tertutup':space.type==='tempat_duduk');
  const active = state.bookings.filter(booking=>['Dikonfirmasi','Check-in'].includes(booking.status));
  return `${heading('Pesan tempat','Pilih ruang tertutup atau tempat duduk untuk kunjunganmu.')}
    <div class="stats-grid">${statCard('Booking aktif',String(active.length),'CalendarDays','Pada akunmu')}${statCard('Fasilitas aktif',String(spaces.length),'Armchair',state.bookingType)}${statCard('Batas check-in','15 menit','Clock3','Setelah waktu mulai')}${statCard('Jenis tempat','2 kategori','DoorOpen','Ruang dan tempat duduk')}</div>
    <div class="segmented" style="width:max-content;margin-bottom:15px"><button data-booking-type="Ruang tertutup" class="${state.bookingType==='Ruang tertutup'?'active':''}">Ruang tertutup</button><button data-booking-type="Tempat duduk biasa" class="${state.bookingType==='Tempat duduk biasa'?'active':''}">Tempat duduk biasa</button></div>
    <section class="card card-pad"><div class="card-title"><div><h2>Pilih tempat</h2><p>Kapasitas dan lokasi mengikuti data perpustakaan; ketersediaan slot diperiksa saat booking.</p></div></div><div class="room-grid">${spaces.map(space=>`<article class="card room-card"><span class="room-icon">${icon(space.type==='ruang_tertutup'?'door-open':'armchair')}</span><h3>${escapeHTML(space.name)}</h3><p>Kapasitas ${Number(space.capacity)} orang · ${escapeHTML(space.location||'')}</p><div class="toolbar"><span class="muted">Cek slot saat memilih jadwal</span><button class="btn btn-primary btn-sm" data-action="book-room" data-space-id="${Number(space.id)}">Pilih tempat</button></div></article>`).join('')||`<div class="empty-state"><h3>Tempat tidak tersedia</h3><p>Data ruangan belum dimuat dari database.</p></div>`}</div></section>
    <section class="card card-pad" style="margin-top:17px"><div class="card-title"><div><h2>Pemesanan saya</h2><p>Check-in maksimal 15 menit setelah waktu mulai; no-show melepas pesanan.</p></div></div>
    ${state.bookings.length?`<div class="table-wrap"><table><thead><tr><th>Kode booking</th><th>Tempat</th><th>Tanggal & waktu</th><th>Jumlah</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${state.bookings.map(b=>`<tr><td><strong>${escapeHTML(b.code)}</strong></td><td>${escapeHTML(b.room)}<br><span class="muted">${escapeHTML(b.type)}</span></td><td>${escapeHTML(b.date)}<br>${escapeHTML(b.time)}</td><td>${b.people} orang</td><td>${badge(b.status)}</td><td>${bookingActions(b)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state">${icon('calendar-x')}<h3>Belum ada pemesanan</h3><p>Riwayat pemesanan tempat akunmu akan tampil di sini.</p></div>`}</section>
    <p class="muted" style="font-size:9px;margin-top:12px">Slot yang bentrok tidak dapat dipesan. Batalkan pesanan sebelum waktu mulai jika rencana berubah.</p>`;
}
function memberCardPage() {
  return `${heading('Kartu anggota digital','Tunjukkan kartu ini saat meminjam buku atau menggunakan fasilitas.')}
    <div class="member-card"><div class="member-head"><a class="brand" href="#">${brandMarkup()}</a>${badge(state.user?.status==='aktif'?'Anggota aktif':state.user?.status||'Tidak diketahui')}</div><h2>${escapeHTML(state.user?.name || 'Anggota')}</h2><div class="member-number">${escapeHTML(state.user?.member_number || 'Nomor anggota belum tersedia')}</div><div class="member-foot"><div><small style="color:#bdcfc2">TERDAFTAR SEJAK</small><div style="font-size:11px;margin-top:5px">${escapeHTML(state.user?.registered_at ? formatDate(state.user.registered_at) : 'Tanggal terdaftar')}</div></div><button class="member-copy" data-action="copy-member-number">${icon('copy')} Salin nomor</button></div></div>
    <div class="alert info" style="max-width:540px;margin-top:14px">${icon('shield-check')} <div>Tunjukkan nomor anggota di atas kepada pustakawan untuk verifikasi pada database. QR belum tersedia untuk dipindai.</div></div>`;
}
function normalizeSearch(value){return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function editDistance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}return row[b.length];}
const recommendationAliases={'laut bercerita':'1998 19988 reformasi orde baru aktivis penculikan penghilangan paksa biru laut sejarah indonesia leila chudori','1984':'distopia pengawasan totalitarian orwell big brother','the psychology of money':'keuangan finansial uang investasi psikologi morgan housel','filosofi teras':'stoik stoikisme stoicism filsafat emosi henry manampiring'};
function relevance(book,query){
  const q=normalizeSearch(query);if(!q)return 0;
  const title=normalizeSearch(book.title),author=normalizeSearch(book.author),cat=normalizeSearch(book.category),desc=normalizeSearch(book.description),alias=recommendationAliases[title]||'';
  const stop=new Set('aku saya mau ingin buku yang tentang menceritakan masa itu apa ya lupa namanya dong cari rekomendasi bacaan dengan untuk dan dari di ke pada sebuah judul punya ada carikan kasih'.split(' '));
  const tokens=[...new Set(q.split(' ').filter(w=>w.length>=3&&!stop.has(w)))];
  let score=0;if(title.length>=4&&q.includes(title))score+=100;if(author.length>=5&&q.includes(author))score+=65;
  const words=(v)=>v.split(' ').filter(Boolean);
  const near=(t,v)=>words(v).some(w=>t===w||(t.length>=4&&w.length>=4&&Math.abs(t.length-w.length)<=1&&editDistance(t,w)<=1));
  for(const t of tokens){if(near(t,title))score+=22;else if(near(t,author))score+=16;else if(near(t,alias))score+=20;else if(near(t,cat))score+=12;else if(near(t,desc))score+=6;}
  return score;
}
function personalRecommendations(limit=3, query='') {
  const cats=new Map(); const add=b=>{if(b?.category)cats.set(b.category,(cats.get(b.category)||0)+1);};
  books.filter(b=>state.favoriteIds.has(Number(b.id))).forEach(add);
  state.memberLoans.forEach(l=>add(books.find(b=>b.title===l.title)));
  const ranked=books.map(b=>({b,match:relevance(b,query),personal:(Number(b.stock)>0?4:0)+(cats.get(b.category)||0)*3}));
  return ranked.filter(x=>!query.trim()||x.match>0).sort((a,b)=>b.match-a.match||b.personal-a.personal||String(a.b.title).localeCompare(String(b.b.title))).slice(0,limit).map(x=>x.b);
}
function assistantPage() {
  const messages = state.chat.length ? state.chat : [{ who:'bot', text:'Tanyakan kategori atau topik bacaan. Rekomendasi akan dicocokkan dengan katalog yang tersedia.' }];
  return `${heading('Asisten rekomendasi','Temukan bacaan baru berdasarkan kategori favorit dan riwayat pinjam.')}
    <div class="card" style="max-width:780px"><div class="chat-box" id="chat-box">${messages.map(m=>`<div class="chat-msg ${m.who==='user'?'user':''}">${escapeHTML(m.text)}</div>`).join('')}</div><form class="chat-input" id="chat-form"><input name="message" placeholder="Tanya rekomendasi buku..." required><button class="btn btn-primary btn-sm">${icon('send')} Kirim</button></form></div>
    <p class="muted" style="font-size:9px;margin-top:10px">Asisten ini demo berbasis kata kunci; tidak memakai AI eksternal.</p>`;
}
function notificationsPage() {
  return `${heading('Notifikasi','Pengingat peminjaman dan pembaruan aktivitas akunmu.')}
    <section class="card card-pad"><div class="card-title"><div><h2>Riwayat notifikasi</h2><p>Pesan lama adalah riwayat, bukan status tagihan terkini.</p><p><strong>Tagihan saat ini: ${money(state.unpaidFine)}</strong></p></div><button class="btn btn-light btn-sm" data-action="read-notifications">Tandai semua dibaca</button></div><div class="notice-list">${state.notifications.length ? state.notifications.map(n=>`<article class="notice"><span class="notice-icon">${icon(n.type==='denda'?'BadgeAlert':n.type==='booking'?'CalendarCheck':'BellRing')}</span><div><strong>${escapeHTML(n.title)}</strong><div>${escapeHTML(n.message)}</div><small class="muted">${escapeHTML(formatDateTime(n.created_at))}</small></div>${n.read_at?badge('Dibaca'):badge('Baru')}</article>`).join('') : `<div class="empty-state">${icon('bell-off')}<h3>Belum ada notifikasi</h3><p>Notifikasi yang ditujukan untuk akunmu muncul di sini.</p></div>`}</div></section>`;
}
function profilePage() {
  return `${heading('Profil anggota','Kelola informasi akun dan preferensi bacaan.')}
    <div class="dashboard-grid equal"><section class="card card-pad"><div class="card-title"><div><h2>Informasi pribadi</h2><p>Informasi akun SmartLib.</p></div><button class="btn btn-light btn-sm" data-action="edit-profile">Ubah nama</button></div><div class="activity"><div class="activity-item"><span class="muted">Nama lengkap</span><strong>${escapeHTML(state.user?.name || '')}</strong></div><div class="activity-item"><span class="muted">Email</span><strong>${escapeHTML(state.user?.email || '')}</strong></div><div class="activity-item"><span class="muted">Nomor anggota</span><strong>${escapeHTML(state.user?.member_number || '—')}</strong></div><div class="activity-item"><span class="muted">Status</span>${badge(state.user?.status==='aktif'?'Anggota aktif':state.user?.status||'Tidak diketahui')}</div></div><div class="profile-actions"><button class="btn btn-light" data-action="change-password">Ubah kata sandi</button></div></section><section class="card card-pad"><div class="card-title"><div><h2>Rekomendasi bacaan</h2><p>Berdasarkan kategori favorit dan riwayat pinjaman.</p></div></div><p class="muted">Rekomendasi mempertimbangkan kategori buku favorit dan riwayat pinjaman. Tambahkan favorit untuk menyesuaikan rekomendasi.</p></section></div>`;
}
function requestTable() {
  return `${heading('Konfirmasi peminjaman','Tinjau pengajuan anggota sebelum menyiapkan buku.')}
    <div class="alert info">${icon('info')}<div>Setiap peminjaman web maupun walk-in perlu dikonfirmasi pustakawan. Buku yang disetujui harus diambil maksimal 10 menit sebelum jam tutup.</div></div>
    <section class="card card-pad"><div class="card-title"><div><h2>Antrean dan serah terima</h2><p>Data peminjaman dari database, diperbarui saat halaman dimuat.</p></div><button class="btn btn-light btn-sm" data-action="refresh-data">${icon('refresh-cw')} Muat ulang</button></div>
      ${state.pendingRequests.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Buku & eksemplar</th><th>Diajukan</th><th>Status</th><th>Deadline pengambilan</th><th>Aksi</th></tr></thead><tbody>${state.pendingRequests.map(request=>`<tr><td><strong>${escapeHTML(request.member_name)}</strong><br><span class="muted">${escapeHTML(request.member_number||'')}</span></td><td>${escapeHTML(request.book_title)}<br><span class="muted">${escapeHTML(request.barcode||'')} · Rak ${escapeHTML(request.rack||'—')}</span></td><td>${escapeHTML(formatDate(request.requested_at))}<br><span class="muted">${request.channel==='walk_in'?'Walk-in':'Online'}</span></td><td>${badge(translateStatus(request.status))}</td><td>${escapeHTML(formatDateTime(request.pickup_deadline_at))}</td><td>${request.status==='diajukan'?`<button class="btn btn-primary btn-sm" data-action="decide-loan" data-loan-id="${Number(request.loan_id)}" data-decision="approve">Setujui</button> <button class="btn btn-danger btn-sm" data-action="decide-loan" data-loan-id="${Number(request.loan_id)}" data-decision="reject">Tolak</button>`:`<button class="btn btn-primary btn-sm" data-action="pickup-loan" data-loan-id="${Number(request.loan_id)}" data-member="${escapeHTML(request.member_name)}" data-book="${escapeHTML(request.book_title)}" data-barcode="${escapeHTML(request.barcode||'')}">Konfirmasi & serahkan</button>`}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state">${icon('clipboard-check')}<h3>Tidak ada pengajuan menunggu</h3><p>Pengajuan anggota akan muncul di antrean setelah tersimpan.</p></div>`}</section>`;
}
function returnPage() {
  return `${heading('Pengembalian buku','Verifikasi kondisi buku dan hitung keterlambatan secara otomatis.')}
    <div class="alert info">${icon('calculator')}<div>Aturan denda: <strong>Rp1.000 per hari kalender</strong> setelah tanggal jatuh tempo. Pembayaran baru dapat dilakukan setelah buku dikembalikan.</div></div>
    <section class="card card-pad"><div class="card-title"><div><h2>Pinjaman yang perlu dikembalikan</h2><p>Denda estimasi dihitung dari tanggal server dan tarif pengaturan.</p></div><button class="btn btn-light btn-sm" data-action="refresh-data">${icon('refresh-cw')} Muat ulang</button></div>
    ${state.staffLoans.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Buku / barcode</th><th>Dipinjam</th><th>Jatuh tempo</th><th>Terlambat</th><th>Estimasi denda</th><th>Aksi</th></tr></thead><tbody>${state.staffLoans.map(loan=>`<tr><td><strong>${escapeHTML(loan.member_name)}</strong><br><span class="muted">${escapeHTML(loan.member_number||'')}</span></td><td>${escapeHTML(loan.book_title)}<br><span class="muted">${escapeHTML(loan.barcode||'')}</span></td><td>${escapeHTML(formatDate(loan.picked_up_at))}</td><td>${escapeHTML(formatDate(loan.due_at))}</td><td>${Number(loan.days_late)>0?`${Number(loan.days_late)} hari`:'—'}</td><td>${Number(loan.estimated_fine)>0?money(Number(loan.estimated_fine)):'—'}</td><td><button class="btn btn-primary btn-sm" data-action="return-loan" data-loan-id="${Number(loan.loan_id)}" data-book="${escapeHTML(loan.book_title)}" data-barcode="${escapeHTML(loan.barcode||'')}">Verifikasi pengembalian</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state">${icon('book-check')}<h3>Tidak ada pinjaman aktif</h3><p>Data pengembalian yang perlu diproses akan muncul setelah buku diserahkan.</p></div>`}</section>`;
}
function finesPage() {
  return `${heading('Pengelolaan denda','Catat pembayaran tunai dan pantau denda anggota.')}
    <div class="stats-grid">${statCard('Belum lunas',money(state.staffFines.filter(f=>f.status==='belum_lunas').reduce((sum,f)=>sum+Number(f.amount),0)),'BadgeAlert',`${state.staffFines.filter(f=>f.status==='belum_lunas').length} denda`)}${statCard('Dibayar hari ini',money(Number(state.staffStats?.paid_today||0)),'BadgeCheck','Tunai + simulasi berhasil')}${statCard('Pembayaran tunai',money(Number(state.staffStats?.cash_paid_today||0)),'Banknote','Hari ini')}${statCard('Simulasi daring',money(Number(state.staffStats?.sandbox_paid_today||0)),'QrCode','Sandbox berhasil')}</div>
    <section class="card card-pad"><div class="card-title"><div><h2>Daftar denda</h2><p>Nominal dan status berasal dari database.</p></div><button class="btn btn-light btn-sm" data-action="refresh-data">${icon('refresh-cw')} Muat ulang</button></div>
    ${state.staffFines.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Buku / barcode</th><th>Terlambat</th><th>Total denda</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${state.staffFines.map(fine=>`<tr><td><strong>${escapeHTML(fine.member_name)}</strong><br><span class="muted">${escapeHTML(fine.member_number||'')}</span></td><td>${escapeHTML(fine.book_title)}<br><span class="muted">${escapeHTML(fine.barcode||'')}</span></td><td>${Number(fine.days_late)} hari</td><td>${money(Number(fine.amount))}${Number(fine.damage_amount)>0?`<br><small>Kompensasi ${money(Number(fine.damage_amount))}</small>`:''}</td><td>${badge(fine.status==='lunas'?'Lunas':fine.status==='dibebaskan'?'Dibebaskan':'Belum lunas')}</td><td>${fine.status==='belum_lunas'?`<button class="btn btn-primary btn-sm" data-action="record-cash" data-fine-id="${Number(fine.fine_id)}" data-member="${escapeHTML(fine.member_name)}" data-book="${escapeHTML(fine.book_title)}" data-amount="${Number(fine.amount)}">Catat tunai</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada data denda</h3><p>Denda tercatat otomatis saat pustakawan mengembalikan buku terlambat.</p></div>`}</section>`;
}
function walkinPage() {
  const memberOptions = state.staffMembers.filter(member=>member.status==='aktif').map(member=>`<option value="${escapeHTML(member.member_number)}">${escapeHTML(member.name)} · ${escapeHTML(member.member_number)}</option>`).join('');
  const bookOptions = books.map(book=>`<option value="${Number(book.id)}" ${Number(book.stock)===0?'disabled':''}>${escapeHTML(book.title)} · ${Number(book.stock)} tersedia · ${escapeHTML(rackLabel(book.rack))}</option>`).join('');
  const spaceOptions = state.spaces.map(space=>`<option value="${Number(space.id)}">${escapeHTML(space.name)} · kapasitas ${Number(space.capacity)} · ${escapeHTML(space.location||'')}</option>`).join('');
  return `${heading('Transaksi walk-in','Catat peminjaman langsung dan pemesanan yang dibuat di lokasi.')}
    <div class="dashboard-grid equal"><section class="card card-pad"><div class="card-title"><div><h2>Serahkan buku di loket</h2><p>Transaksi ini langsung mengaktifkan pinjaman anggota.</p></div></div><form id="walkin-form" class="form-grid"><label class="form-field full">Anggota<select class="select" name="member_number" required><option value="">Pilih anggota terdaftar</option>${memberOptions}</select></label><label class="form-field full">Buku<select class="select" name="book_id" required><option value="">Pilih buku</option>${bookOptions}</select></label><label class="form-field full">Barcode eksemplar fisik<select class="select" name="barcode" required id="walkin-barcode"><option value="">Pilih buku dahulu</option></select></label><label class="form-field full">Kondisi awal<select class="select" name="initial_condition"><option value="baik">Baik</option><option value="cacat_ringan">Cacat ringan (layak pinjam)</option></select></label><label class="form-field full">Catatan kondisi awal<input class="field" name="condition_note" maxlength="500" placeholder="Catatan jika ada cacat"></label><label class="form-field full"><span><input type="checkbox" name="confirm_handover" required> Saya sudah memeriksa identitas anggota dan menyerahkan buku fisik.</span></label><div class="form-field full"><button class="btn btn-primary" ${!memberOptions||!books.some(book=>Number(book.stock)>0)?'disabled':''}>Konfirmasi & serahkan buku</button></div></form></section>
    <section class="card card-pad"><div class="card-title"><div><h2>Pemesanan tempat walk-in</h2><p>Mulai sekarang akan langsung dicatat sebagai check-in.</p></div></div><form id="walkin-booking" class="form-grid"><label class="form-field full">Anggota<select class="select" name="member_number" required><option value="">Pilih anggota terdaftar</option>${memberOptions}</select></label><label class="form-field full">Tempat<select class="select" name="space_id" required><option value="">Pilih tempat</option>${spaceOptions}</select></label><label class="form-field full"><span><input type="checkbox" name="start_now"> Mulai sekarang dan check-in langsung dengan waktu server</span></label><label class="form-field">Tanggal<input class="field" type="date" name="date" min="${dateISO()}" value="${dateISO()}" required></label><label class="form-field">Jam mulai<input class="field" type="time" name="time" value="14:00" required></label><label class="form-field">Durasi<select class="select" name="duration"><option value="1">1 jam</option><option value="2">2 jam</option><option value="3">3 jam</option></select></label><label class="form-field">Jumlah orang<input class="field" type="number" name="people" min="1" max="12" value="1" required></label><div class="form-field full"><button class="btn btn-primary" ${!memberOptions||!spaceOptions?'disabled':''}>Simpan booking walk-in</button></div></form></section></div>
    <section class="card card-pad" style="margin-top:17px"><div class="card-title"><div><h2>Riwayat transaksi walk-in</h2><p>Transaksi yang dicatat langsung oleh pustakawan di tempat.</p></div></div><h3>Peminjaman</h3>${state.walkinLoans.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Buku</th><th>Nomor anggota</th><th>Waktu dicatat</th><th>Status</th></tr></thead><tbody>${state.walkinLoans.map(item=>`<tr><td>${escapeHTML(item.member_name)}</td><td>${escapeHTML(item.book_title)}</td><td>${escapeHTML(item.member_number)}</td><td>${escapeHTML(formatDate(item.requested_at))}</td><td>${badge(translateStatus(item.status))}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada peminjaman walk-in</h3><p>Transaksi yang disimpan akan tampil di sini.</p></div>`}<h3 style="margin-top:20px">Pemesanan tempat</h3>${state.walkinBookings.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Tempat</th><th>Nomor anggota</th><th>Waktu</th><th>Status</th><th>Kode booking</th></tr></thead><tbody>${state.walkinBookings.map(item=>`<tr><td>${escapeHTML(item.member_name)}</td><td>${escapeHTML(item.space_name)}</td><td>${escapeHTML(item.member_number)}</td><td>${escapeHTML(formatDate(item.start_at))} · ${escapeHTML(new Date(String(item.start_at).replace(' ','T')).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}))}</td><td>${badge(translateStatus(item.status))}</td><td>${escapeHTML(item.booking_code)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada booking walk-in</h3><p>Booking yang disimpan akan tampil di sini.</p></div>`}</section>`;
}
function membersPage() {
  const members = state.staffMembers;
  return `${heading('Data anggota','Cari dan tinjau status keanggotaan perpustakaan.','<button class="btn btn-primary" data-action="add-member">'+icon('user-plus')+' Tambah anggota</button>')}
    <section class="card card-pad"><div class="toolbar"><input class="field" id="staff-member-search" placeholder="Cari nama, nomor anggota, atau email"></div>${members.length?`<div class="table-wrap"><table><thead><tr><th>Anggota</th><th>Nomor anggota</th><th>Bergabung</th><th>Pinjaman aktif</th><th>Denda belum lunas</th><th>Status</th></tr></thead><tbody>${members.map(member=>`<tr><td><strong>${escapeHTML(member.name)}</strong><br><span class="muted">${escapeHTML(member.email)}</span></td><td>${escapeHTML(member.member_number||'—')}</td><td>${escapeHTML(formatDate(member.registered_at))}</td><td>${Number(member.active_loans)}</td><td>${money(Number(member.unpaid_fine))}</td><td>${badge(member.status==='aktif'?'Aktif':member.status)} <button class="btn btn-light btn-sm" data-action="member-details" data-member-id="${Number(member.id)}">Detail</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada data anggota</h3><p>Anggota yang mendaftar akan langsung muncul di daftar ini.</p></div>`}</section>`;
}
function bookingAdminPage() {
  return `${heading('Pemesanan tempat','Kelola slot, konfirmasi, dan status check-in anggota.')}
    <section class="card card-pad"><div class="toolbar"><span class="muted">${state.staffBookings.length} booking dari database</span></div>${state.staffBookings.length?`<div class="table-wrap"><table><thead><tr><th>Kode</th><th>Anggota</th><th>Tempat</th><th>Waktu</th><th>Jumlah</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${state.staffBookings.map(booking=>{const start=new Date(String(booking.start_at).replace(' ','T'));const end=new Date(String(booking.end_at).replace(' ','T'));return `<tr><td><strong>${escapeHTML(booking.booking_code)}</strong></td><td>${escapeHTML(booking.member_name)}<br><span class="muted">${escapeHTML(booking.member_number)}</span></td><td>${escapeHTML(booking.space_name)}<br><span class="muted">${booking.type==='ruang_tertutup'?'Ruang tertutup':'Tempat duduk biasa'}</span></td><td>${escapeHTML(formatDate(booking.start_at))}<br>${start.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}–${end.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</td><td>${Number(booking.people_count)} orang</td><td>${badge(translateStatus(booking.status))}</td><td>${bookingActions(booking,true)}</td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada pemesanan</h3><p>Booking anggota dan walk-in akan tercatat di database.</p></div>`}</section>
    <p class="muted" style="font-size:9px;margin-top:10px">Status no-show diterapkan otomatis setelah batas check-in 15 menit; pesanan selesai setelah masa booking berakhir.</p>`;
}
function procurementPage() {
  return `${heading('Pengadaan buku','Ajukan koleksi baru untuk ditinjau oleh Manajemen.','<button class="btn btn-primary" data-action="new-proposal">'+icon('plus')+' Ajukan usulan</button>')}
    <div class="alert info">${icon('workflow')}<div>Alur: <strong>Pustakawan mengusulkan → Manajemen menyetujui/menolak → Pustakawan menandai sudah diadakan.</strong></div></div>
    <section class="card card-pad">${state.proposals.length?`<div class="table-wrap"><table><thead><tr><th>Judul & penulis</th><th>ISBN</th><th>Jumlah</th><th>Biaya</th><th>Alasan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${state.proposals.map(p=>`<tr><td><strong>${escapeHTML(p.title)}</strong><br><span class="muted">${escapeHTML(p.author||'')} · ${escapeHTML(p.publisher||'')}</span></td><td>${escapeHTML(p.isbn||'')}</td><td>${Number(p.quantity)}</td><td>${money(p.price)}</td><td>${escapeHTML(p.reason)}</td><td>${badge(p.status)}</td><td>${p.status==='Disetujui'?`<button class="btn btn-primary btn-sm" data-action="mark-acquired" data-request-id="${Number(p.id)}">Sudah diadakan</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Belum ada usulan pengadaan</h3><p>Usulan yang dikirim akan tersimpan di database.</p></div>`}</section>`;
}
function approvalsPage() {
  return `${heading('Persetujuan pengadaan','Tinjau usulan koleksi dan catat alasan keputusan.')}
    <div class="alert info">${icon('info')}<div>Usulan yang disetujui akan kembali ke pustakawan untuk ditandai <strong>Sudah diadakan</strong> sebelum masuk inventaris.</div></div>
    <section class="card card-pad">${state.proposals.length?`<div class="table-wrap"><table><thead><tr><th>Usulan buku</th><th>Jumlah</th><th>Estimasi total</th><th>Alasan usulan</th><th>Status</th><th>Keputusan</th></tr></thead><tbody>${state.proposals.map(p=>`<tr><td><strong>${escapeHTML(p.title)}</strong><br><span class="muted">${escapeHTML(p.author||'')} · ${escapeHTML(p.publisher||'')} · ISBN ${escapeHTML(p.isbn||'')}</span></td><td>${Number(p.quantity)} eks.</td><td>${money(Number(p.quantity)*p.price)}</td><td>${escapeHTML(p.reason)}</td><td>${badge(p.status)}</td><td>${p.status==='Menunggu'?`<button class="btn btn-primary btn-sm" data-action="proposal-decision" data-request-id="${Number(p.id)}" data-decision="approve">Setujui</button> <button class="btn btn-danger btn-sm" data-action="proposal-decision" data-request-id="${Number(p.id)}" data-decision="reject">Tolak</button>`:`<small>${escapeHTML(p.decision || 'Keputusan tercatat')}</small>`}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>Tidak ada usulan untuk ditinjau</h3><p>Usulan pengadaan pustakawan akan tampil di sini.</p></div>`}</section>`;
}
function reportsPage() {
  const today=new Date();
  if(!state.reportStartDate)state.reportStartDate=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-01`;
  if(!state.reportEndDate)state.reportEndDate=dateISO();
  const metrics=state.report?.metrics;
  const categories=state.report?.categories?.map(row=>({label:row.category,value:row.loans}))||[];
  return `${heading(state.role==='manajemen'?'Laporan & analitik':'Laporan operasional','Ringkasan aktivitas perpustakaan berdasarkan periode.')}
    <section class="card card-pad"><form id="report-filter" class="toolbar"><label class="form-field">Dari tanggal<input class="field" type="date" name="start_date" value="${escapeHTML(state.reportStartDate)}" required></label><label class="form-field">Sampai tanggal<input class="field" type="date" name="end_date" value="${escapeHTML(state.reportEndDate)}" required></label><button class="btn btn-light">${icon('list-filter')} Terapkan filter</button><button class="btn btn-primary" type="button" data-action="export-csv" ${metrics?'':'disabled'}>${icon('download')} Ekspor CSV</button><button class="btn btn-light" type="button" data-action="export-tsv" ${metrics?'':'disabled'}>Ekspor TSV (Excel)</button></form>
    ${metrics?`<p class="muted">Periode ${escapeHTML(state.report.start_date)} – ${escapeHTML(state.report.end_date)} · waktu pembaruan ${escapeHTML(formatDateTime(state.report.generated_at||new Date().toISOString()))}</p><div class="stats-grid">${statCard('Buku dipinjam',Number(metrics.loans_picked_up||0),'BookMarked','Berdasarkan waktu diambil')}${statCard('Buku dikembalikan',Number(metrics.loans_returned||0),'BookCheck','Berdasarkan waktu kembali')}${statCard('Booking',Number(metrics.bookings||0),'CalendarDays','Mulai pada periode')}${statCard('Booking digunakan',Number(metrics.bookings_used||0),'Armchair','Check-in atau selesai')}</div><div class="dashboard-grid"><section class="card card-pad"><h2>Peminjaman per kategori</h2>${categoryBars(categories)}</section><section class="card card-pad"><h2>Pembayaran</h2><div class="activity"><div class="activity-item"><span>Tunai tercatat</span><strong>${money(Number(metrics.cash_received||0))}</strong></div><div class="activity-item"><span>Simulasi sandbox (bukan uang diterima)</span><strong>${money(Number(metrics.sandbox_simulated||0))}</strong></div></div></section></div>`:`<div class="empty-state"><h3>Pilih periode laporan</h3><p>Data laporan dan ekspor diambil dari transaksi database setelah filter diterapkan.</p></div>`}
    <div class="alert info" style="margin-top:20px">${icon('file-spreadsheet')}<div>Jumlah pinjaman berdasarkan tanggal pengambilan; pembayaran sandbox dipisahkan dari pembayaran tunai.</div></div></section>`;
}
function settingsPage() {
  const settings = state.settings || {};
  return `${heading('Pengaturan sistem','Parameter sederhana untuk mendukung operasional perpustakaan.')}
    <section class="card card-pad" style="max-width:650px"><div class="card-title"><div><h2>Jam operasional</h2><p>Batas waktu pengambilan buku mengikuti jam tutup harian.</p></div></div><form id="settings-form" class="form-grid"><label class="form-field">Hari kerja · buka<input class="field" type="time" name="weekday_open" value="${escapeHTML(settings.weekday_open||'08:00')}" required></label><label class="form-field">Hari kerja · tutup<input class="field" type="time" name="weekday_close" value="${escapeHTML(settings.weekday_close||'20:00')}" required></label><label class="form-field">Akhir pekan · buka<input class="field" type="time" name="weekend_open" value="${escapeHTML(settings.weekend_open||'09:00')}" required></label><label class="form-field">Akhir pekan · tutup<input class="field" type="time" name="weekend_close" value="${escapeHTML(settings.weekend_close||'16:00')}" required></label><div class="alert info form-field full">${icon('clock-3')} Buku yang disetujui harus diambil minimal 10 menit sebelum jam tutup. Booking otomatis dilepas setelah 15 menit tanpa check-in.</div><button class="btn btn-primary form-field full">Simpan pengaturan</button></form></section>`;
}
function genericPage() {
  if (!state.role || !menus[state.role] || !menus[state.role].some(([page]) => page === state.page)) {
    return `<section class="empty-state card">${icon('shield-alert')}<h3>Akses tidak diizinkan</h3><p>Halaman ini tidak tersedia untuk peran akunmu.</p><button class="btn btn-primary" data-page="overview">Kembali ke dashboard</button></section>`;
  }
  switch (state.page) {
    case 'overview': return state.role === 'anggota' ? memberOverview() : staffOverview();
    case 'catalog': return catalogPage();
    case 'loans': return loansPage();
    case 'booking': return bookingPage();
    case 'favorites': return favoritesPage();
    case 'journal': return readingJournalPage();
    case 'community': return state.role === 'pustakawan' ? staffCommunityPage() : communityPage();
    case 'membercard': return memberCardPage();
    case 'assistant': return assistantPage();
    case 'notifications': return notificationsPage();
    case 'profile': return profilePage();
    case 'requests': return requestTable();
    case 'returns': return returnPage();
    case 'fines': return finesPage();
    case 'walkin': return walkinPage();
    case 'members': return membersPage();
    case 'procurement': return procurementPage();
    case 'approvals': return approvalsPage();
    case 'reports': return reportsPage();
    case 'settings': return settingsPage();
    default: return `<div class="empty-state card">${icon('construction')}<h3>Halaman sedang disiapkan</h3><p>Konten ini akan tersedia pada pengembangan berikutnya.</p><button class="btn btn-primary" data-page="overview">Kembali ke dashboard</button></div>`;
  }
}
function appShell() {
  const nav = menus[state.role];
  const currentLabel = nav.find(m => m[0] === state.page)?.[2] || state.page;
  const userName = escapeHTML(state.user?.name || roles[state.role]);
  const initials = userName.split(/\s+/).slice(0,2).map(part=>part[0] || '').join('').toUpperCase();
  const showMemberActivity = state.page === 'overview' && ['pustakawan','manajemen'].includes(state.role);
  return `<div class="app-shell"><aside class="sidebar" id="sidebar"><a class="brand" href="#" data-action="dashboard">${brandMarkup()}</a><div class="role-label">Menu ${roles[state.role]}</div><nav class="side-nav">${nav.map(([page,ic,label])=>`<a href="#" class="nav-link ${state.page===page?'active':''}" data-page="${page}">${icon(ic)}<span>${label}</span>${page==='notifications'&&state.notifications.some(item=>!item.read_at)?`<span class="badge badge-amber" style="margin-left:auto">${state.notifications.filter(item=>!item.read_at).length}</span>`:''}</a>`).join('')}</nav><div class="side-bottom"><button class="nav-link" data-action="logout">${icon('log-out')}<span>Keluar</span></button><div class="side-note">Masuk sebagai ${roles[state.role]}<br>Akses data mengikuti akun ini.</div></div></aside>
    <div class="mobile-overlay" id="mobile-overlay" data-action="close-menu"></div><main class="app-main"><header class="topbar"><button class="icon-button mobile-menu" data-action="toggle-menu" aria-label="Buka menu">${icon('menu')}</button><div class="breadcrumbs">SmartLib <span class="muted">/</span> <b>${currentLabel}</b></div><div class="top-actions">${themeToggle()}<label class="top-search">${icon('search')}<input placeholder="Cari di SmartLib..." id="global-search" aria-label="Cari di SmartLib"></label><button class="icon-button" data-action="show-notifications" aria-label="Notifikasi">${icon('bell')}${state.notifications.some(item=>!item.read_at)?'<span class="notification-dot"></span>':''}</button><button class="profile-button" data-action="show-profile" aria-label="Profil akun"><span class="avatar">${initials}</span><span class="profile-text"><strong>${userName}</strong><small>${roles[state.role]}</small></span>${icon('chevron-down')}</button></div></header><div class="content" id="page-content">${state.dataError?`<div class="alert" role="alert">${escapeHTML(state.dataError)} <button class="btn btn-sm" data-action="retry-data">Coba lagi</button></div>`:''}${genericPage()}${showMemberActivity?memberActivityPanel():''}<footer class="content-footer"><span>© 2026 SmartLib · Ruang Tumbuh Bersama.</span><span>Login aktif · peran ${roles[state.role]}</span></footer></div></main></div>`;
}
function render() {
  $('#app').innerHTML = state.role && menus[state.role] ? appShell() : landing();
  applyTheme();
  refreshIcons();
  document.title = state.role ? `${roles[state.role]} · SmartLib` : 'SmartLib — Ruang Tumbuh Bersama';
}

function memberActivityLabel(action) {
  const labels = {
    member_registered: 'mendaftar sebagai anggota',
    member_created_by_staff: 'didaftarkan oleh pustakawan',
    loan_requested: 'mengajukan peminjaman',
    loan_rejected: 'pengajuan peminjaman ditolak',
    loan_approved: 'peminjaman dikonfirmasi',
    loan_picked_up: 'mengambil buku',
    loan_returned: 'mengembalikan buku',
    walk_in_loan_handed_over: 'menerima buku melalui layanan walk-in',
    fine_paid_cash: 'dendanya dibayar tunai',
    booking_created: 'memesan tempat',
    booking_checked_in: 'melakukan check-in tempat',
    booking_cancelled: 'membatalkan pemesanan tempat',
    walk_in_booking_created: 'memesan tempat melalui layanan walk-in',
    walk_in_booking_checked_in: 'check-in tempat melalui layanan walk-in',
    member_event_registered: 'mendaftar ke acara perpustakaan',
    member_event_cancelled: 'membatalkan pendaftaran acara',
    member_suggestion_created: 'mengusulkan buku untuk koleksi'
  };
  if (action.startsWith('fine_payment_sandbox_')) {
    return action.endsWith('_success') ? 'menyelesaikan simulasi pembayaran denda' : 'mencoba simulasi pembayaran denda';
  }
  return labels[action] || 'melakukan aktivitas perpustakaan';
}

function memberActivityPanel() {
  const activities = state.memberActivity || [];
  return `<section class="card card-pad" aria-labelledby="member-activity-title">
    <div class="card-title"><div><h2 id="member-activity-title">Aktivitas anggota terbaru</h2>
      <p>Transaksi dan kegiatan layanan anggota · diperbarui otomatis setiap 10 detik.</p></div>
      <span class="badge badge-green">Database bersama</span>
    </div>
    ${state.memberActivityError ? `<div class="alert" role="status">Pembaruan aktivitas gagal: ${escapeHTML(state.memberActivityError)}</div>` : ''}
    <div class="activity">${activities.length ? activities.map(item => `<div class="activity-item"><span class="activity-dot"></span><div>
      <strong>${escapeHTML(item.member_name)}</strong> ${escapeHTML(memberActivityLabel(item.action))}${item.subject ? ` · ${escapeHTML(item.subject)}` : ''}
      <small>${escapeHTML(formatDateTime(item.created_at))}</small></div></div>`).join('') : '<p class="muted">Belum ada aktivitas layanan anggota yang tercatat.</p>'}</div>
    <small class="muted">Jurnal membaca dan buku favorit tetap pribadi dan tidak ditampilkan.</small>
    ${state.memberActivityUpdatedAt ? `<small class="muted">Terakhir diperbarui: ${escapeHTML(formatDateTime(state.memberActivityUpdatedAt))}</small>` : ''}
  </section>`;
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(String(value).replace(' ', 'T')));
}
function formatDateTime(value) {
  if (!value) return '—';
  const raw=String(value);
  const match=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(raw);
  return match ? `${formatDate(match[1])} · ${match[2]} WIB` : formatDate(value);
}
function loanProgress(loan) {
  if (loan.late) return 100;
  const start=new Date(String(loan.pickedUpAt||'').replace(' ','T')).getTime();
  const due=new Date(String(loan.dueAt||'').replace(' ','T')).getTime();
  if (!Number.isFinite(start)||!Number.isFinite(due)||due<=start) return 0;
  return Math.max(0,Math.min(100,Math.round((Date.now()-start)/(due-start)*100)));
}
function translateStatus(value) {
  return ({ diajukan:'Diajukan', dikonfirmasi:'Dikonfirmasi', diambil:'Dipinjam', dikembalikan:'Dikembalikan', ditolak:'Ditolak', hangus:'Hangus', check_in:'Check-in', selesai:'Selesai', dibatalkan:'Dibatalkan', no_show:'No-show' })[value] || value;
}
function mapProposal(proposal) {
  const status = ({ menunggu:'Menunggu',disetujui:'Disetujui',ditolak:'Ditolak',sudah_diadakan:'Sudah diadakan' })[proposal.status] || proposal.status;
  return { ...proposal, status, price:Number(proposal.unit_price ?? proposal.price ?? 0), decision:proposal.decision_reason || proposal.decision || '' };
}
async function loadServerData() {
  const catalog = await apiRequest('books');
  if (Array.isArray(catalog.books)) {
    books.splice(0, books.length, ...catalog.books.map(book => ({
      ...book,
      stock: Number(book.stock),
      year: Number(book.year),
      rating: book.average_rating ? Number(book.average_rating).toLocaleString('id-ID') : '—',
      color: '#426a55',
      description: book.description || '',
    })));
  }
  state.spaces=catalog.spaces||[];
  state.settings=catalog.hours||{};
  if (state.role === 'anggota') {
    const data = await apiRequest('member-data');
    state.user = data.user;
    state.memberLoans = data.loans.map(loan => ({
      ...loan,
      id: Number(loan.id),
      status: translateStatus(loan.status),
      borrowed: formatDate(loan.borrowed_at),
      pickupDeadline: formatDateTime(loan.pickup_deadline_at),
      due: formatDateTime(loan.due_at),
      pickedUpAt: loan.picked_up_at,
      dueAt: loan.due_at,
      late: Number(loan.days_late),
      fine: Number(loan.fine_amount),
    }));
    state.bookings = data.bookings.map(booking => ({
      id: Number(booking.id),
      code: booking.booking_code,
      start_at: booking.start_at, end_at: booking.end_at,
      room: booking.space_name,
      type: booking.type === 'ruang_tertutup' ? 'Ruang tertutup' : 'Tempat duduk biasa',
      date: formatDate(booking.start_at),
      time: `${new Date(booking.start_at.replace(' ', 'T')).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}–${new Date(booking.end_at.replace(' ', 'T')).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}`,
      status: translateStatus(booking.status),
      people: Number(booking.people_count),
    }));
    state.notifications = data.notifications || [];
    state.unpaidFine = Number(data.unpaid_fine);
    state.memberFines = data.fines || [];
    state.memberPayments = data.payments || [];
    state.favoriteIds = new Set(data.favorites.map(book=>Number(book.id)));
    state.readingLogs = data.reading_logs;
    state.spaces = data.spaces;
    state.communityEvents = data.events;
    state.communitySuggestions = data.suggestions;
  } else if (state.role === 'pustakawan') {
    const data = await apiRequest('staff-data');
    state.staffStats = data.stats;
    state.staffMembers = data.members;
    state.availableCopies = data.available_copies || [];
    state.pendingRequests = data.requests;
    state.staffLoans = data.active_loans || [];
    state.staffFines = data.fines || [];
    state.walkinLoans = data.walkin_loans;
    state.walkinBookings = data.walkin_bookings;
    state.staffBookings = data.bookings || [];
    state.spaces = data.spaces;
    state.proposals = data.proposals.map(mapProposal);
    state.categories = data.categories || [];
    state.settings = data.settings || {};
    state.categoryStock = data.category_stock || [];
    state.staffCommunityEvents = data.community_events || [];
    state.staffCommunitySuggestions = data.community_suggestions || [];
  } else if (state.role === 'manajemen') {
    const data = await apiRequest('management-data');
    state.managementStats = data.stats;
    state.proposals = data.proposals.map(mapProposal);
    state.monthlyTrend = data.monthly_trend || [];
    state.popularCategories = data.popular_categories || [];
  }
  if (['pustakawan','manajemen'].includes(state.role)) {
    const activity = await apiRequest('member-activity');
    state.memberActivity = activity.activities || [];
    state.memberActivityUpdatedAt = activity.generated_at || '';
    state.memberActivityError = '';
  }
  state.dataError='';
  render();
}

async function refreshMemberActivity() {
  if (!['pustakawan','manajemen'].includes(state.role) || state.page !== 'overview'
      || document.hidden || state.memberActivityRefreshing) return;
  const role = state.role;
  state.memberActivityRefreshing = true;
  try {
    const activity = await apiRequest('member-activity');
    if (state.role !== role) return;
    state.memberActivity = activity.activities || [];
    state.memberActivityUpdatedAt = activity.generated_at || '';
    state.memberActivityError = '';
  } catch (error) {
    state.memberActivityError = error.message;
  } finally {
    state.memberActivityRefreshing = false;
  }
  if (state.page === 'overview' && ['pustakawan','manajemen'].includes(state.role)) render();
}

window.setInterval(refreshMemberActivity, 10000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshMemberActivity();
});

function modal(title, content, actions = '') {
  const old = $('.modal-backdrop');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'modal-backdrop';
  el.innerHTML = `<section class="modal" tabindex="-1" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}"><header class="modal-head"><h2>${title}</h2><button class="icon-button" data-action="close-modal" aria-label="Tutup">${icon('x')}</button></header><div class="modal-body">${content}</div>${actions ? `<div class="modal-actions modal-footer">${actions}</div>` : ''}</section>`;
  document.body.append(el);
  el.querySelector('.modal')?.focus();
  refreshIcons();
  el.addEventListener('click', e => { if (e.target === el) el.remove(); });
}
async function bookDetails(bookId) {
  const b = books.find(book => Number(book.id) === Number(bookId));
  if (!b) { toast('Buku tidak ditemukan. Muat ulang katalog.'); return; }
  let reviewData = { reviews: [], own_review: null };
  if (b.id) {
    try {
      reviewData = await apiRequest('reviews', { params: { book_id: b.id } });
    } catch (error) {
      toast(`Ulasan belum dapat dimuat: ${error.message}`);
      return;
    }
  }
  const reviews = reviewData.reviews || [];
  const reviewList = reviews.length
    ? reviews.map(review => `<article class="review-row"><div class="review-head"><strong>${escapeHTML(review.reviewer_name)}</strong><span class="review-stars" aria-label="Rating ${review.rating} dari 5">${'★'.repeat(Number(review.rating))}${'☆'.repeat(5-Number(review.rating))}</span></div><p>${escapeHTML(review.review_text || 'Tanpa komentar.')}</p><small>${escapeHTML(formatDate(review.created_at))}</small></article>`).join('')
    : `<div class="empty-state review-empty">${icon('message-square')}<h3>Belum ada ulasan</h3><p>Jadilah anggota pertama yang memberi penilaian.</p></div>`;
  const reviewForm = state.role === 'anggota'
    ? `<form id="review-form" data-book-id="${Number(b.id)}" class="review-form"><strong>${reviewData.own_review ? 'Perbarui ulasanmu' : 'Berikan rating dan ulasan'}</strong><label class="form-field">Rating<select class="select" name="rating" required><option value="">Pilih bintang</option>${[5,4,3,2,1].map(n=>`<option value="${n}" ${Number(reviewData.own_review?.rating)===n?'selected':''}>${'★'.repeat(n)} (${n}/5)</option>`).join('')}</select></label><label class="form-field">Ulasan<textarea class="textarea" name="review_text" maxlength="1000" placeholder="Ceritakan pendapatmu tentang buku ini..." required>${escapeHTML(reviewData.own_review?.review_text || '')}</textarea></label><button class="btn btn-primary btn-sm">${reviewData.own_review?'Simpan perubahan':'Kirim ulasan'}</button></form>`
    : `<div class="alert info">${icon('lock-keyhole')} Masuk sebagai anggota untuk memberi rating dan ulasan.</div>`;
  const borrowAction = state.role === 'anggota'
    ? `<button class="btn btn-primary" data-action="borrow-book" data-book-id="${Number(b.id)}" ${b.stock===0?'disabled':''}>${b.stock ? 'Ajukan pinjaman' : 'Tidak tersedia'}</button>`
    : state.role ? '' : `<button class="btn btn-primary" data-action="login">Masuk untuk meminjam</button>`;
  const ratingText = b.rating && b.rating !== '—' ? `★ ${escapeHTML(b.rating)} (${Number(b.review_count)||0} ulasan)` : 'Belum ada rating';
  const sourceLink = b.catalog_source_url ? `<a href="${escapeHTML(b.catalog_source_url)}" target="_blank" rel="noopener noreferrer">Lihat referensi ISBN di Open Library</a>` : '';
  modal('Detail buku', `<div class="book-detail-layout"><div>${bookCover(b)}</div><div><div class="eyebrow">${escapeHTML(b.category)} · ${ratingText}</div><h2 style="margin:8px 0">${escapeHTML(b.title)}</h2><p class="muted">${escapeHTML(b.author)}</p><p style="font-size:10px;line-height:1.7">${escapeHTML(b.description)}</p>${badge(b.stock ? `Tersedia ${b.stock} eksemplar` : 'Tidak tersedia')}</div></div><div class="activity" style="margin-top:17px"><div class="activity-item"><span class="muted">Penerbit</span><strong>${escapeHTML(b.publisher)}</strong></div><div class="activity-item"><span class="muted">ISBN</span><strong>${escapeHTML(b.isbn)}</strong></div><div class="activity-item"><span class="muted">Tahun · halaman</span><strong>${escapeHTML(b.year)} · ${escapeHTML(b.pages)} halaman</strong></div><div class="activity-item"><span class="muted">Lokasi rak</span><strong>${escapeHTML(rackLabel(b.rack))}</strong></div>${sourceLink?`<div class="activity-item"><span class="muted">Sumber katalog</span>${sourceLink}</div>`:''}</div><div class="alert info" style="margin-top:15px">${icon('info')} Pinjaman maksimal 1 buku aktif selama 7 hari. Persetujuan dilakukan pustakawan.</div><section class="review-section"><div class="card-title"><div><h3>Rating & ulasan anggota</h3><p>${Number(b.review_count)||0} ulasan publik untuk buku ini</p></div></div><div class="review-list">${reviewList}</div>${reviewForm}</section>`, `<button class="btn btn-light" data-action="close-modal">Tutup</button>${favoriteButton(b.id,state.favoriteIds.has(Number(b.id)))}${borrowAction}`);
}
function proposalForm() {
  const categories = state.categories.map(category=>`<option value="${Number(category.id)}">${escapeHTML(category.name)}</option>`).join('');
  modal('Ajukan pengadaan buku', `<form id="proposal-form" class="form-grid"><label class="form-field full">Judul buku<input class="field" name="title" maxlength="240" required></label><label class="form-field">Penulis<input class="field" name="author" maxlength="180" required></label><label class="form-field">Penerbit<input class="field" name="publisher" maxlength="180"></label><label class="form-field">ISBN<input class="field" name="isbn" maxlength="32" placeholder="ISBN 10 atau 13 digit" required><small class="muted">Nomor harus lolos checksum; cocokkan judul dan penerbit dengan buku asli.</small></label><label class="form-field">Kategori<select class="select" name="category_id" required><option value="">Pilih kategori</option>${categories}</select></label><label class="form-field">Tahun terbit<input class="field" name="publication_year" type="number" min="1000" max="${new Date().getFullYear()+1}"></label><label class="form-field">Lokasi rak<input class="field" name="shelf_location" maxlength="60"></label><label class="form-field">Jumlah eksemplar<input class="field" name="quantity" type="number" min="1" max="500" value="1" required></label><label class="form-field">Harga per buku (Rp)<input class="field" name="unit_price" type="number" min="1" step="1" required></label><div class="full procurement-total" aria-live="polite">Estimasi total: <strong id="proposal-total">Rp0</strong></div><label class="form-field full">Alasan usulan<textarea class="textarea" name="reason" maxlength="5000" required></textarea></label><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Kirim untuk persetujuan</button></div></form>`);
}
function inventoryForm(bookId=null) {
  const book=bookId===null?null:books.find(item=>Number(item.id)===Number(bookId));
  if(bookId!==null&&!book){toast('Buku tidak ditemukan. Muat ulang katalog.');return;}
  const categories=state.categories.map(category=>`<option value="${Number(category.id)}" ${Number(book?.category_id)===Number(category.id)?'selected':''}>${escapeHTML(category.name)}</option>`).join('');
  const value=key=>escapeHTML(book?.[key]??'');
  const copiesLabel=book?'Eksemplar tambahan':'Jumlah eksemplar awal';
  modal(book?'Ubah buku dan stok':'Tambah buku',`${book?`<button type="button" class="btn btn-danger btn-sm" data-action="book-archive" data-book-id="${Number(book.id)}">Arsipkan buku</button><p class="muted">Tercatat ${Number(book.copy_count||0)} eksemplar; peminjaman dan histori tidak dihapus.</p>`:''}<form id="book-form" data-book-id="${book?Number(book.id):''}" class="form-grid"><label class="form-field full">Judul<input class="field" name="title" maxlength="240" value="${value('title')}" required></label><label class="form-field">Penulis<input class="field" name="author" maxlength="180" value="${value('author')}" required></label><label class="form-field">Penerbit<input class="field" name="publisher" maxlength="180" value="${value('publisher')}"></label><label class="form-field">ISBN<input class="field" name="isbn" maxlength="32" value="${value('isbn')}"></label><label class="form-field">Kategori<select class="select" name="category_id" required><option value="">Pilih kategori</option>${categories}</select></label><label class="form-field">Tahun terbit<input class="field" name="publication_year" type="number" min="1000" max="${new Date().getFullYear()+1}" value="${value('year')}"></label><label class="form-field">Jumlah halaman<input class="field" name="pages" type="number" min="1" max="65535" value="${value('pages')}"></label><label class="form-field">Lokasi rak<input class="field" name="shelf_location" maxlength="60" value="${value('rack')}"></label><label class="form-field full">URL sampul (opsional)<input class="field" name="cover_url" type="url" maxlength="500" value="${value('cover_url')}"></label><label class="form-field full">Deskripsi<textarea class="textarea" name="description" maxlength="10000">${value('description')}</textarea></label><label class="form-field">${copiesLabel}<input class="field" name="copies_to_add" type="number" min="${book?'0':'1'}" max="500" value="${book?'0':'1'}" required></label><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Simpan buku</button></div></form>`);
}
function bookingForm(room) {
  modal(`Pesan ${room.name}`, `<form id="booking-form" data-space-id="${Number(room.id)}" class="form-grid"><label class="form-field full">Tanggal<input class="field" type="date" name="date" min="${dateISO()}" value="${dateISO()}" required></label><label class="form-field">Jam mulai<input class="field" type="time" name="time" value="10:00" required></label><label class="form-field">Durasi<select class="select" name="duration"><option value="1">1 jam</option><option value="2" selected>2 jam</option><option value="3">3 jam</option></select></label><label class="form-field full">Jumlah orang<input class="field" type="number" name="people" min="1" max="${Number(room.capacity)}" value="1" required></label><div class="alert info form-field full">${icon('calendar-check')} Satu fasilitas dipesan untuk satu kelompok per slot. Kapasitas adalah batas jumlah orang dalam satu booking. Booking dilepas jika tidak check-in dalam 15 menit setelah mulai.</div><div class="full slot-check"><button type="button" class="btn btn-light" data-action="check-slot">Cek ketersediaan slot</button><span id="slot-result" aria-live="polite"></span></div><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Konfirmasi booking</button></div></form>`);
}
function staffEventForm() {
  modal('Buat agenda komunitas', `<form id="staff-event-form" class="form-grid"><label class="form-field full">Judul agenda<input class="field" name="title" maxlength="200" required></label><label class="form-field">Jenis agenda<select class="select" name="type" required><option value="acara">Acara</option><option value="diskusi">Diskusi buku</option><option value="pengumuman">Pengumuman</option></select></label><label class="form-field">Tanggal dan waktu<input class="field" type="datetime-local" name="starts_at" min="${dateISO()}T00:00"></label><label class="form-field full">Lokasi<input class="field" name="location" maxlength="160" placeholder="Contoh: Ruang Diskusi 02"></label><label class="form-field full">Kapasitas peserta<input class="field" type="number" name="capacity" min="1" max="65535" placeholder="Kosongkan jika tanpa batas"></label><label class="form-field full">Deskripsi<textarea class="textarea" name="description" maxlength="5000" required></textarea></label><div class="alert info form-field full">${icon('info')} Acara dan diskusi memerlukan jadwal. Pengumuman boleh tanpa jadwal.</div><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Terbitkan agenda</button></div></form>`);
}
function readingLogForm() {
  const options = books.map(book=>`<option value="${Number(book.id)}">${escapeHTML(book.title)} · ${escapeHTML(book.author)}</option>`).join('');
  modal('Tulis catatan membaca', `<form id="reading-log-form" class="form-grid"><label class="form-field full">Buku<select class="select" name="book_id" required><option value="">Pilih buku</option>${options}</select></label><label class="form-field">Tanggal membaca<input class="field" type="date" name="reading_date" value="${dateISO()}" max="${dateISO()}" required></label><label class="form-field">Halaman dibaca<input class="field" type="number" name="pages_read" min="0" max="32767" value="0" required></label><label class="form-field full">Status<select class="select" name="status"><option value="sedang_dibaca">Sedang dibaca</option><option value="selesai">Selesai</option><option value="dijeda">Dijeda</option></select></label><label class="form-field full">Catatan refleksi<textarea class="textarea" name="reflection" maxlength="1000" placeholder="Apa yang paling berkesan dari bacaanmu?"></textarea></label><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Simpan jurnal</button></div></form>`);
}
function openFinePayment(fineId){
    const unpaid=state.memberFines.filter(item=>item.status==='belum_lunas'&&Number(item.amount)>0);
    if(!fineId && unpaid.length>1){modal('Pilih tagihan',unpaid.map(f=>`<div class="loan-row"><div>${escapeHTML(f.book_title)} · ${money(Number(f.amount))}</div><button class="btn btn-primary btn-sm" data-action="pay-fine" data-fine-id="${Number(f.fine_id)}">Bayar</button></div>`).join(''));return;}
    const fine=fineId?unpaid.find(item=>Number(item.fine_id)===Number(fineId)):unpaid[0];
    if(!fine){$('.modal-backdrop')?.remove();toast('Tagihan sudah lunas atau belum tersedia. Data akun diperbarui.', 'warning');loadServerData().catch(e=>toast(e.message,'error'));return;}
    state.paymentIdempotencyKey=newIdempotencyKey();
    modal('Pembayaran denda · simulasi sandbox',`<div class="alert info">${icon('shield-check')} Ini hanya simulasi lokal. Tidak ada payment gateway dan tidak ada uang yang diproses.</div><p>Denda buku <strong>${escapeHTML(fine.book_title)}</strong>: <strong>${money(Number(fine.amount))}</strong></p><label class="form-field">Metode simulasi<select class="select" id="sandbox-payment-method"><option value="qris_sandbox">QRIS sandbox</option><option value="transfer_sandbox">Transfer sandbox</option></select></label><div class="modal-actions"><button class="btn btn-danger" data-action="complete-sandbox-payment" data-fine-id="${Number(fine.fine_id)}" data-outcome="cancelled">Batalkan</button><button class="btn btn-light" data-action="complete-sandbox-payment" data-fine-id="${Number(fine.fine_id)}" data-outcome="failed">Simulasikan gagal</button><button class="btn btn-primary" data-action="complete-sandbox-payment" data-fine-id="${Number(fine.fine_id)}" data-outcome="success">Simulasikan berhasil</button></div>`);
    return;
}
function handleAction(el) {
  const action = el.dataset.action;
  if(action==='toggle-theme'){
    smartlibTheme=smartlibTheme==='dark'?'light':'dark';
    try {localStorage.setItem('smartlib-theme',smartlibTheme);}catch(_){}
    applyTheme();
    $$('.theme-toggle').forEach(button=>{button.innerHTML=icon(smartlibTheme==='dark'?'sun':'moon');button.title=smartlibTheme==='dark'?'Mode terang':'Mode gelap';button.setAttribute('aria-label',button.title);});
    refreshIcons();return;
  }
  if(action==='show-profile'){
    if(state.role==='anggota'){state.page='profile';render();}
    else modal('Profil akun',`<p><strong>${escapeHTML(state.user?.name)}</strong></p><p>${escapeHTML(state.user?.email)}</p><p>${escapeHTML(roles[state.role])}</p>`,`<button class="btn btn-primary" data-action="close-modal">Tutup</button>`);
    return;
  }
  if (action === 'login') { renderLogin(false); return; }
  if (action === 'register') { renderLogin(true); return; }
  if (action === 'select-login-role') {
    if (!Object.prototype.hasOwnProperty.call(roles, el.dataset.role)) { toast('Jenis akun tidak valid.'); return; }
    renderLogin(false, el.dataset.role);
    return;
  }
  if (action === 'refresh-data') {
    loadServerData().then(()=>toast('Data terbaru berhasil dimuat.')).catch(error=>toast(`Data belum dapat dimuat: ${error.message}`));
    return;
  }
  if (action === 'retry-data') {
    state.dataError='';
    render();
    loadServerData().catch(error=>{
      state.dataError=`Data tidak dapat dimuat dari server: ${error.message}`;
      render();
    });
    return;
  }
  if (action === 'home') { if (state.role) { state.page='overview'; render(); } else render(); return; }
  if (action === 'logout') { signOut(); return; }
  if (action === 'dashboard') { state.page='overview'; render(); return; }
  if (action === 'toggle-rack-directory') { state.showRackDirectory=!state.showRackDirectory; render(); return; }
  if (action === 'open-catalog') { if (!state.role) { renderLogin(false); return; } state.page='catalog'; render(); return; }
  if (action === 'catalog-page') { state.catalogPage=Number(el.dataset.pageNumber); render(); return; }
  if (action === 'search-books') { if (!state.role) { renderLogin(false); return; } state.page='catalog'; state.catalogSearch=$('#landing-search')?.value || ''; render(); return; }
  if (action === 'category-search') { if (!state.role) { renderLogin(false); return; } state.page='catalog'; state.category=el.dataset.category; render(); return; }
  if (action === 'book-space') { if (state.role !== 'anggota') { state.role ? toast('Pemesanan pribadi hanya tersedia untuk akun anggota.') : renderLogin(false); return; } state.page='booking'; render(); return; }
  if (action === 'toggle-favorite') {
    const bookId=Number(el.dataset.bookId);
    const saved=!state.favoriteIds.has(bookId);
    apiRequest('favorite-toggle',{method:'POST',body:{book_id:bookId,saved}})
      .then(()=>{if(saved)state.favoriteIds.add(bookId);else state.favoriteIds.delete(bookId);if($('.modal-backdrop'))bookDetails(bookId);else render();})
      .catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'new-staff-event') {
    if (state.role !== 'pustakawan') { toast('Hanya pustakawan yang dapat mengelola agenda.'); return; }
    staffEventForm();
    return;
  }
  if (action === 'staff-event-status') {
    if (state.role !== 'pustakawan') { toast('Akses pustakawan diperlukan.'); return; }
    const status=el.dataset.status;
    const label={aktif:'mengaktifkan kembali',dibatalkan:'membatalkan',selesai:'menandai agenda selesai'}[status]||'mengubah status';
    if (!confirm(`Yakin ${label} agenda ini?`)) return;
    apiRequest('staff-event-status',{method:'POST',body:{event_id:Number(el.dataset.eventId),status}})
      .then(()=>loadServerData()).catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'staff-suggestion-status') {
    if (state.role !== 'pustakawan') { toast('Akses pustakawan diperlukan.'); return; }
    apiRequest('staff-suggestion-status',{method:'POST',body:{suggestion_id:Number(el.dataset.suggestionId),status:el.dataset.status}})
      .then(()=>loadServerData()).catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'new-reading-log') { readingLogForm(); return; }
  if (action === 'delete-reading-log') {
    if(!confirm('Hapus catatan jurnal ini?'))return;
    apiRequest('reading-log-delete',{method:'POST',body:{id:Number(el.dataset.logId)}})
      .then(()=>loadServerData()).catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'event-rsvp') {
    apiRequest('event-rsvp',{method:'POST',body:{event_id:Number(el.dataset.eventId),registered:el.dataset.registered==='true'}})
      .then(()=>loadServerData()).catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'suggestion-vote') {
    apiRequest('suggestion-vote',{method:'POST',body:{suggestion_id:Number(el.dataset.suggestionId),voted:el.dataset.voted==='true'}})
      .then(()=>loadServerData()).catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'public-book' || action === 'book-detail') { bookDetails(el.dataset.bookId); return; }
  if(action==='toggle-password'){const input=el.parentElement.querySelector('input'); input.type=input.type==='password'?'text':'password';el.innerHTML=icon(input.type==='password'?'eye':'eye-off');el.setAttribute('aria-label',input.type==='password'?'Tampilkan kata sandi':'Sembunyikan kata sandi');refreshIcons();return;}
  if(action==='read-notifications'){apiRequest('notifications-read',{method:'POST',body:{}}).then(()=>loadServerData()).catch(error=>toast(error.message,'error'));return;}
  if (action === 'close-modal') { $('.modal-backdrop')?.remove(); return; }
  if (action === 'toggle-menu') { $('#sidebar')?.classList.toggle('open'); $('#mobile-overlay')?.classList.toggle('show'); return; }
  if (action === 'close-menu') { $('#sidebar')?.classList.remove('open'); $('#mobile-overlay')?.classList.remove('show'); return; }
  if (action === 'show-notifications') { if (menus[state.role]?.some(([page])=>page==='notifications')) { state.page='notifications'; render(); } else toast('Notifikasi tidak tersedia untuk peran ini.'); return; }
  if (action === 'pay-fine') {
    if(state.role!=='anggota'){toast('Pembayaran sandbox hanya tersedia untuk anggota.');return;}
    el.disabled=true;
    apiRequest('member-data').then(data=>{
      state.memberFines=data.fines||[];state.unpaidFine=Number(data.unpaid_fine||0);
      openFinePayment(el.dataset.fineId);
    }).catch(error=>toast(error.message,'error')).finally(()=>{el.disabled=false;});return;
  }
  if(action==='copy-member-number'){
    const number=state.user?.member_number;if(!number)return;
    if(navigator.clipboard?.writeText){navigator.clipboard.writeText(number).then(()=>toast('Nomor anggota disalin.')).catch(()=>window.prompt('Salin nomor anggota:',number));}else window.prompt('Salin nomor anggota:',number);return;
  }
  if (action === 'complete-sandbox-payment') {
    const paymentButtons=$$('.modal [data-action="complete-sandbox-payment"]'); paymentButtons.forEach(b=>b.disabled=true);
    apiRequest('fine-pay-sandbox',{method:'POST',body:{
      fine_id:Number(el.dataset.fineId),
      method:$('#sandbox-payment-method')?.value||'qris_sandbox',
      outcome:el.dataset.outcome,
      idempotency_key:state.paymentIdempotencyKey,
    }}).then(async result=>{
      $('.modal-backdrop')?.remove();
      const status=result.status||result.payment?.status;
      toast(`${status==='simulasi_berhasil'?'Simulasi berhasil dan denda dilunasi':status==='simulasi_gagal'?'Simulasi gagal; denda tetap belum lunas':'Simulasi dibatalkan'} · ${result.reference_code||result.payment?.reference_code||''}`,status==='simulasi_berhasil'?'success':'warning');
      await loadServerData();
    }).catch(error=>{paymentButtons.forEach(b=>b.disabled=false);toast(error.message,'error');});
    return;
  }
  if(action==='check-slot'){const f=$('#booking-form');const d=new FormData(f);apiRequest('booking-availability',{params:{space_id:f.dataset.spaceId,date:d.get('date'),time:d.get('time'),duration:d.get('duration'),people:d.get('people')}}).then(r=>{const result=$('#slot-result');if(result){result.textContent=r.message;result.dataset.available=String(r.available);}}).catch(error=>{const result=$('#slot-result');if(result){result.textContent=error.message;result.dataset.available='false';}});return;}
  if (action === 'book-room') { const space=state.spaces.find(item=>Number(item.id)===Number(el.dataset.spaceId));if(space)bookingForm(space);else toast('Data tempat tidak ditemukan. Muat ulang halaman.');return; }
  if(action==='reschedule-booking'){
    modal('Ubah jadwal booking',`<p>Tempat dan durasi tetap sama. Jadwal lama dipertahankan bila slot baru bentrok.</p><label class="form-field">Tanggal dan jam baru (WIB)<input class="field" type="datetime-local" id="new-booking-start" min="${dateISO()}T00:00" required></label>`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary" data-action="submit-reschedule" data-booking-id="${Number(el.dataset.bookingId)}" data-end="${escapeHTML(el.dataset.end)}">Simpan jadwal</button>`);return;
  }
  if(action==='submit-reschedule'){
    const date=$('#new-booking-start')?.value;if(!date){toast('Pilih tanggal dan jam terlebih dahulu.');return;}
    el.disabled=true;apiRequest('booking-reschedule',{method:'POST',body:{booking_id:Number(el.dataset.bookingId),expected_end_at:el.dataset.end,start_at:date.replace('T',' ')}})
      .then(async()=>{$('.modal-backdrop')?.remove();toast('Jadwal berhasil diubah.');await loadServerData();}).catch(error=>{el.disabled=false;toast(error.message,'error');});return;
  }
  if(action==='extend-booking'||action==='checkout-booking'){
    if(!confirm(action==='extend-booking'?'Tambah durasi satu jam jika slot tersedia?':'Selesaikan pemakaian dan lepaskan slot?'))return;
    el.disabled=true;
    apiRequest(action==='extend-booking'?'booking-extend':'booking-checkout',{method:'POST',body:{booking_id:Number(el.dataset.bookingId),expected_end_at:el.dataset.end||''}})
      .then(async()=>{toast(action==='extend-booking'?'Durasi berhasil ditambah.':'Penggunaan selesai.');await loadServerData();})
      .catch(error=>{el.disabled=false;toast(error.message,'error');});return;
  }
  if (action === 'cancel-booking') {
    if(confirm(`Batalkan booking ${el.dataset.code}?`)){
      apiRequest('booking-cancel',{method:'POST',body:{booking_id:Number(el.dataset.bookingId)}})
        .then(async()=>{toast('Booking dibatalkan dan tersimpan.');await loadServerData();})
        .catch(error=>toast(error.message,'error'));
    }
    return;
  }
  if (action === 'checkin' || action === 'staff-checkin') {
    apiRequest('booking-checkin',{method:'POST',body:{booking_id:Number(el.dataset.bookingId)}})
      .then(async()=>{toast('Check-in berhasil dicatat.');await loadServerData();})
      .catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'borrow-book') { if(state.role!=='anggota'){ $('.modal-backdrop')?.remove(); state.role ? toast('Hak peminjaman hanya tersedia untuk anggota.') : renderLogin(false); return;} const b=books.find(book=>Number(book.id)===Number(el.dataset.bookId)); $('.modal-backdrop')?.remove(); if(!b?.stock){toast('Buku sedang tidak tersedia.');return;} if(state.unpaidFine){modal('Selesaikan denda terlebih dahulu',`<div class="alert">${icon('triangle-alert')}<div>Denda belum lunas sebesar <strong>${money(state.unpaidFine)}</strong>. Pengajuan pinjaman baru diblokir hingga denda dilunasi.</div></div>`,`<button class="btn btn-light" data-action="close-modal">Tutup</button><button class="btn btn-primary" data-action="pay-fine">Bayar denda (simulasi)</button>`);return;} if(state.memberLoans.some(l=>!['Dikembalikan','Ditolak','Hangus'].includes(l.status))){modal('Belum bisa meminjam',`<div class="alert">${icon('triangle-alert')} Aturan SmartLib: anggota hanya dapat memiliki 1 pengajuan atau pinjaman aktif. Selesaikan yang sedang berjalan terlebih dahulu.</div>`,`<button class="btn btn-primary" data-action="close-modal">Mengerti</button>`);return;} modal('Ajukan peminjaman',`<p>Ajukan <strong>${escapeHTML(b.title)}</strong> untuk dipinjam selama 7 hari sejak buku diserahkan.</p><div class="alert info">${icon('info')} Pengajuan akan menahan satu eksemplar dan menunggu konfirmasi pustakawan. Masa pinjam dimulai saat pengambilan.</div>`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary" data-action="confirm-borrow" data-book-id="${Number(b.id)}">Ajukan</button>`);return; }
  if (action === 'confirm-borrow') {
    if(state.role!=='anggota'){toast('Hanya anggota yang dapat mengajukan peminjaman.');return;}
    apiRequest('loan-create',{method:'POST',body:{book_id:Number(el.dataset.bookId)}})
      .then(async result=>{$('.modal-backdrop')?.remove();toast(`Pengajuan #${result.loan_id} tersimpan dan menunggu pustakawan.`);await loadServerData();})
      .catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'decide-loan') {
    const reject=el.dataset.decision==='reject';
    const loanId=Number(el.dataset.loanId);
    modal(reject?'Tolak peminjaman':'Setujui peminjaman',`<p>${reject?'Pilih alasan penolakan.':'Buku akan disiapkan untuk diambil oleh anggota hari ini.'}</p>${reject?'<label class="form-field">Alasan penolakan<textarea class="textarea" id="loan-rejection-reason" maxlength="500" required></textarea></label>':'<div class="alert info">Batas pengambilan adalah 10 menit sebelum perpustakaan tutup. Tepat pada batas masih dapat diambil.</div>'}`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn ${reject?'btn-danger':'btn-primary'}" data-action="submit-loan-decision" data-loan-id="${loanId}" data-decision="${reject?'reject':'approve'}">${reject?'Tolak pengajuan':'Setujui pengajuan'}</button>`);
    return;
  }
  if (action === 'submit-loan-decision') {
    const reason=$('#loan-rejection-reason')?.value.trim()||'';
    if(el.dataset.decision==='reject'&&!reason){toast('Alasan penolakan wajib diisi.');return;}
    apiRequest('loan-decide',{method:'POST',body:{loan_id:Number(el.dataset.loanId),decision:el.dataset.decision,reason}})
      .then(async result=>{$('.modal-backdrop')?.remove();toast(result.status==='dikonfirmasi'?'Pengajuan disetujui. Buku siap diambil.':'Pengajuan ditolak dan stok dilepas.');await loadServerData();})
      .catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'pickup-loan') {
    modal('Verifikasi penyerahan',`<p>${escapeHTML(el.dataset.book)} · ${escapeHTML(el.dataset.member)}</p><p>Barcode yang ditahan: <strong>${escapeHTML(el.dataset.barcode)}</strong></p><label class="form-field">Barcode fisik *<input class="field" id="pickup-barcode" placeholder="Ketik kode eksemplar yang tertera pada buku"></label><label class="form-field">Kondisi awal<select class="select" id="pickup-condition"><option value="baik">Baik</option><option value="cacat_ringan">Cacat ringan (layak dipinjam)</option></select></label><label class="form-field">Catatan kondisi (wajib jika cacat)<textarea class="textarea" id="pickup-note" maxlength="500"></textarea></label>`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary" data-action="submit-pickup" data-loan-id="${Number(el.dataset.loanId)}">Serahkan buku</button>`);return;
  }
  if(action==='submit-pickup'){
    el.disabled=true;
    apiRequest('loan-pickup',{method:'POST',body:{loan_id:Number(el.dataset.loanId),barcode:$('#pickup-barcode').value.trim(),initial_condition:$('#pickup-condition').value,condition_note:$('#pickup-note').value.trim()}})
      .then(async result=>{$('.modal-backdrop')?.remove();toast(`Penyerahan tercatat. Jatuh tempo ${formatDateTime(result.due_at)}.`);await loadServerData();})
      .catch(error=>{el.disabled=false;toast(error.message,'error');});return;
  }
  if (action === 'return-loan') {
    const loan=state.staffLoans.find(l=>Number(l.loan_id)===Number(el.dataset.loanId));
    modal('Verifikasi pengembalian',`<p>Buku: <strong>${escapeHTML(el.dataset.book)}</strong> · ${escapeHTML(el.dataset.barcode)}</p><div class="alert info">Kondisi awal: ${escapeHTML(loan?.initial_condition||'Belum tercatat pada pinjaman lama')}${loan?.condition_note?' — '+escapeHTML(loan.condition_note):''}</div><label class="form-field">Barcode fisik (kosongkan hanya jika hilang)<input class="field" id="return-barcode"></label><label class="form-field">Kondisi akhir<select class="select" id="return-condition"><option value="baik">Baik/layak pinjam</option><option value="rusak">Rusak — tahan stok</option><option value="hilang">Hilang — laporkan kehilangan</option></select></label><label class="form-field">Catatan perbandingan kondisi<textarea class="textarea" id="return-note" maxlength="500" placeholder="Wajib untuk rusak/hilang"></textarea></label><label class="form-field">Kompensasi yang sudah disetujui (Rp)<input class="field" disabled type="number" id="return-damage" value="0" min="0" max="100000000" step="1"></label><p class="muted">Tidak ada tarif resmi kerusakan. Isi 0 bila tidak ada kompensasi yang disepakati. Denda keterlambatan dihitung server; tagihan akhir menggabungkan kedua komponen.</p>`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary" data-action="submit-loan-return" data-loan-id="${Number(el.dataset.loanId)}">Selesaikan pengembalian</button>`);return;
  }
  if (action === 'submit-loan-return') {
    const condition=$('#return-condition').value;
    if(condition!=='hilang'&&!$('#return-barcode').value.trim()){toast('Barcode fisik wajib diisi untuk buku yang kembali.','warning');return;}
    if(condition!=='baik'&&!$('#return-note').value.trim()){toast('Catatan kerusakan atau kehilangan wajib diisi.','warning');return;}
    if(condition!=='baik'&&Number($('#return-damage').value)===0&&!window.confirm('Catat insiden tanpa kompensasi (Rp0)?'))return;
    el.disabled=true;
    apiRequest('loan-return',{method:'POST',body:{loan_id:Number(el.dataset.loanId),condition:$('#return-condition').value,barcode:$('#return-barcode').value.trim(),condition_note:$('#return-note').value.trim(),damage_amount:Number($('#return-damage').value)}})
      .then(async result=>{$('.modal-backdrop')?.remove();toast(`Pengembalian tercatat. Keterlambatan ${money(result.late_amount||0)}; kompensasi ${money(result.damage_amount||0)}.`);await loadServerData();})
      .catch(error=>{el.disabled=false;toast(error.message,'error');});return;
  }
  if (action === 'record-cash') {
    if(state.role!=='pustakawan'){toast('Hanya pustakawan yang dapat mencatat pembayaran tunai.');return;}
    state.paymentIdempotencyKey=newIdempotencyKey();
    modal('Verifikasi pembayaran tunai',`<div class="alert info">${icon('banknote')} Pastikan uang sudah diterima di loket. Nominal diambil dari catatan denda server.</div><p>Anggota: <strong>${escapeHTML(el.dataset.member)}</strong><br>Buku: <strong>${escapeHTML(el.dataset.book)}</strong><br>Total: <strong>${money(Number(el.dataset.amount))}</strong></p><form id="cash-payment-form" data-fine-id="${Number(el.dataset.fineId)}"><label class="form-field">Catatan (opsional)<input class="field" name="note" maxlength="500"></label><div class="modal-actions"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Konfirmasi tunai diterima</button></div></form>`);
    return;
  }
  if (action === 'new-proposal') { proposalForm(); return; }
  if (action === 'proposal-decision') {
    const requestId=Number(el.dataset.requestId);
    const proposal=state.proposals.find(item=>Number(item.id)===requestId);
    if(!proposal){toast('Usulan tidak ditemukan. Muat ulang data.');return;}
    const decision=el.dataset.decision;
    modal(`${decision==='approve'?'Setujui':'Tolak'} usulan`, `<p>${decision==='approve'?'Setujui':'Tolak'} usulan <strong>${escapeHTML(proposal.title)}</strong>?</p><label class="form-field">Alasan keputusan<textarea class="textarea" id="decision-reason" maxlength="5000" required placeholder="Tuliskan alasan keputusan..."></textarea></label>`,`<button class="btn btn-light" data-action="close-modal">Batal</button><button class="btn ${decision==='reject'?'btn-danger':'btn-primary'}" data-action="confirm-decision" data-request-id="${requestId}" data-decision="${decision}">Simpan keputusan</button>`);return;
  }
  if (action === 'confirm-decision') {
    const reason=$('#decision-reason')?.value.trim()||'';
    if(!reason){toast('Alasan keputusan wajib diisi.');return;}
    apiRequest('procurement-decide',{method:'POST',body:{request_id:Number(el.dataset.requestId),decision:el.dataset.decision,reason}})
      .then(async()=>{$('.modal-backdrop')?.remove();toast('Keputusan pengadaan tersimpan.');await loadServerData();})
      .catch(error=>toast(error.message,'error'));
    return;
  }
  if (action === 'mark-acquired') {
    el.disabled=true;
    apiRequest('procurement-acquire',{method:'POST',body:{request_id:Number(el.dataset.requestId)}})
      .then(async result=>{toast(`${result.copies_added} eksemplar berhasil masuk inventaris.`);await loadServerData();})
      .catch(error=>{el.disabled=false;toast(error.message,'error');});
    return;
  }
  if (action === 'export-csv' || action==='export-tsv') { exportCSV(action==='export-tsv'); return; }
  if (action === 'add-book') { inventoryForm(); return; }
  if (action === 'edit-book') { inventoryForm(Number(el.dataset.bookId)); return; }
  if (action === 'book-archive') {
    const bookId=Number(el.dataset.bookId);
    if(!confirm('Arsipkan buku ini? Histori dan eksemplar tetap tersimpan; judul tidak tampil di katalog publik.'))return;
    el.disabled=true;
    apiRequest('book-archive',{method:'POST',body:{book_id:bookId}})
      .then(async()=>{$('.modal-backdrop')?.remove();toast('Buku diarsipkan. Histori transaksi dipertahankan.');await loadServerData();})
      .catch(error=>{el.disabled=false;toast(error.message,'error');});
    return;
  }
  if (action === 'add-member') { modal('Daftarkan anggota di tempat',`<form class="form-grid" id="member-form"><label class="form-field full">Nama lengkap<input class="field" name="name" required maxlength="120"></label><label class="form-field full">Email<input class="field" type="email" name="email" required maxlength="190"></label><label class="form-field full">Kata sandi sementara<input class="field" type="password" name="password" required minlength="8"></label><div class="alert info form-field full">${icon('shield-check')} Akun anggota langsung disimpan ke database dan akan terlihat di Data Anggota. Sampaikan kata sandi sementara kepada anggota.</div><div class="modal-actions form-field full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Simpan pendaftaran</button></div></form>`);return; }
  if (action === 'member-details') { const m=state.staffMembers.find(x=>Number(x.id)===Number(el.dataset.memberId)); if(!m)return;modal('Detail anggota',`<div class="member-card"><div class="eyebrow" style="color:var(--lime)">${escapeHTML(m.status)}</div><h2>${escapeHTML(m.name)}</h2><div class="member-number">${escapeHTML(m.member_number||'—')}</div></div><p>Email: ${escapeHTML(m.email)}</p><p>Pinjaman aktif: ${Number(m.active_loans)}</p><p>Kewajiban belum lunas: ${money(Number(m.unpaid_fine))}</p>`,`<button class="btn btn-primary" data-action="close-modal">Tutup</button>`);return; }
  if(action==='change-password'){modal('Ubah kata sandi',`<form id="change-password-form" class="form-grid"><label class="form-field full">Kata sandi saat ini<input type="password" class="field" name="current" autocomplete="current-password" required></label><label class="form-field full">Kata sandi baru<input type="password" class="field" name="next" autocomplete="new-password" minlength="8" required></label><label class="form-field full">Konfirmasi kata sandi baru<input type="password" class="field" name="confirm" autocomplete="new-password" minlength="8" required></label><div class="modal-actions full"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Simpan</button></div></form>`);return;}
  if (action === 'edit-profile') { modal('Ubah nama profil',`<form id="profile-form"><label class="form-field">Nama lengkap<input class="field" name="name" maxlength="120" value="${escapeHTML(state.user?.name||'')}" required></label><div class="modal-actions"><button type="button" class="btn btn-light" data-action="close-modal">Batal</button><button class="btn btn-primary">Simpan nama</button></div></form>`); return; }
}
function renderLogin(register, selectedRole = 'anggota') {
  state.role = null;
  state.loginRole = Object.prototype.hasOwnProperty.call(roles, selectedRole) ? selectedRole : 'anggota';
  applyTheme();
  $('#app').innerHTML = loginScreen(register, state.loginRole);
  refreshIcons();
}
function exportCSV(tsv=false) {
  if(!state.report){toast('Terapkan filter laporan sebelum mengekspor.');return;}
  const metrics=state.report.metrics;
  const rows = [
    ['SmartLib - laporan aktual'],
    ['Periode mulai',state.report.start_date],
    ['Periode akhir inklusif',state.report.end_date],
    ['Peminjaman (tanggal diambil)',metrics.loans_picked_up],
    ['Pengembalian (tanggal kembali)',metrics.loans_returned],
    ['Booking',metrics.bookings],
    ['Booking digunakan',metrics.bookings_used],
    ['Pembayaran tunai tercatat (Rp)',metrics.cash_received],
    ['Pembayaran sandbox simulasi (Rp)',metrics.sandbox_simulated],
    [],
    ['Kategori','Peminjaman'],
    ...state.report.categories.map(row=>[row.category,row.loans]),
  ];
  const csv = 'sep=;\r\n'+rows.map(row=>row.map(value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return `"${text.replaceAll('"','""')}"`;}).join(';')).join('\r\n');
  const content=tsv?rows.map(row=>row.map(value=>{let t=String(value??'').replace(/[\t\r\n]+/g,' ');return /^[=+\-@]/.test(t)?"'"+t:t;}).join('\t')).join('\r\n'):csv;
  const url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:tsv?'text/tab-separated-values;charset=utf-8':'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=tsv?'laporan-smartlib.tsv':'laporan-smartlib.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast(`Laporan ${tsv?'TSV':'CSV'} berhasil diunduh.`);
}
document.addEventListener('click', e => {
  const target=e.target.closest('[data-action],[data-page],[data-tab],[data-booking-type]');
  if(!target)return;
  if(target.dataset.page){
    if(!menus[state.role]?.some(([page])=>page===target.dataset.page)){toast('Akses ditolak. Masuk dengan peran yang sesuai.');return;}
    e.preventDefault();state.page=target.dataset.page;render();window.scrollTo(0,0);return;
  }
  if(target.dataset.tab){state.loansTab=target.dataset.tab;render();return;}
  if(target.dataset.bookingType){state.bookingType=target.dataset.bookingType;render();return;}
  handleAction(target);
});
document.addEventListener('submit', async e => {
  if(e.target.id==='login-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      await apiRequest('login',{method:'POST',body:{email:form.get('email'),password:form.get('password'),role:form.get('role')}});
      window.location.reload();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='register-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    if(form.get('password')!==form.get('confirm_password')){toast('Konfirmasi kata sandi tidak cocok.');return;}
    try {
      await apiRequest('register',{method:'POST',body:{name:form.get('name'),email:form.get('email'),password:form.get('password')}});
      window.location.reload();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='review-form') {
    e.preventDefault();
    if(state.role!=='anggota'){toast('Hanya anggota yang dapat mengirim ulasan.');return;}
    const form=new FormData(e.target);
    const book=books.find(item=>Number(item.id)===Number(e.target.dataset.bookId));
    try {
      await apiRequest('reviews',{method:'POST',body:{
        book_id:Number(e.target.dataset.bookId),
        rating:Number(form.get('rating')),
        review_text:form.get('review_text'),
      }});
      $('.modal-backdrop')?.remove();
      toast('Ulasan berhasil disimpan.');
      await loadServerData();
      if(book) await bookDetails(book.id);
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='member-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('create-member',{method:'POST',body:{
        name:form.get('name'),
        email:form.get('email'),
        password:form.get('password'),
      }});
      $('.modal-backdrop')?.remove();
      toast(`Anggota berhasil disimpan · ${result.member_number}`);
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='change-password-form'){e.preventDefault();const f=new FormData(e.target);if(f.get('next')!==f.get('confirm')){toast('Konfirmasi kata sandi tidak cocok.','error');return;}try{await apiRequest('password-change',{method:'POST',body:{current:f.get('current'),next:f.get('next')}});$('.modal-backdrop')?.remove();toast('Kata sandi berhasil diperbarui.');}catch(error){toast(error.message,'error');}return;}
  if(e.target.id==='profile-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('profile-update',{method:'POST',body:{name:form.get('name')}});
      state.user={...state.user,name:result.name};
      $('.modal-backdrop')?.remove();
      toast('Nama profil berhasil diperbarui.');
      render();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='book-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    const submit=e.target.querySelector('button[type="submit"],button:not([type])');
    if(submit)submit.disabled=true;
    try {
      const result=await apiRequest('book-save',{method:'POST',body:{
        book_id:e.target.dataset.bookId?Number(e.target.dataset.bookId):null,
        title:form.get('title'),author:form.get('author'),publisher:form.get('publisher'),
        isbn:form.get('isbn'),category_id:Number(form.get('category_id')),
        publication_year:form.get('publication_year'),pages:form.get('pages'),
        description:form.get('description'),cover_url:form.get('cover_url'),
        shelf_location:form.get('shelf_location'),copies_to_add:Number(form.get('copies_to_add')),
      }});
      $('.modal-backdrop')?.remove();
      toast(`Buku tersimpan · ${result.copies_added} eksemplar ditambahkan.`);
      await loadServerData();
    } catch(error) {
      if(submit)submit.disabled=false;
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='staff-event-form') {
    e.preventDefault();
    if(state.role!=='pustakawan'){toast('Hanya pustakawan yang dapat membuat agenda.');return;}
    const form=new FormData(e.target);
    try {
      await apiRequest('staff-event-create',{method:'POST',body:{
        title:form.get('title'),
        type:form.get('type'),
        starts_at:form.get('starts_at'),
        location:form.get('location'),
        capacity:form.get('capacity'),
        description:form.get('description'),
      }});
      $('.modal-backdrop')?.remove();
      toast('Agenda berhasil diterbitkan.');
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='cash-payment-form') {
    e.preventDefault();
    if(state.role!=='pustakawan'){toast('Hanya pustakawan yang dapat mencatat pembayaran.');return;}
    const form=new FormData(e.target);
    const submit=e.target.querySelector('button[type="submit"],button:not([type])');
    if(submit)submit.disabled=true;
    try {
      const result=await apiRequest('fine-pay-cash',{method:'POST',body:{
        fine_id:Number(e.target.dataset.fineId),
        idempotency_key:state.paymentIdempotencyKey,
        note:form.get('note'),
      }});
      $('.modal-backdrop')?.remove();
      toast(`Pembayaran tunai tercatat ${money(Number(result.amount||result.payment?.amount))} · ${result.reference_code||result.payment?.reference_code}`);
      await loadServerData();
    } catch(error) {
      if(submit)submit.disabled=false;
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='reading-log-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      await apiRequest('reading-log-create',{method:'POST',body:{
        book_id:Number(form.get('book_id')),
        reading_date:form.get('reading_date'),
        pages_read:Number(form.get('pages_read')),
        reflection:form.get('reflection'),
        status:form.get('status'),
      }});
      $('.modal-backdrop')?.remove();
      toast('Catatan membaca tersimpan di akunmu.');
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='community-suggestion-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      await apiRequest('community-suggestion',{method:'POST',body:{
        title:form.get('title'),author:form.get('author'),reason:form.get('reason'),
      }});
      toast('Usulan buku berhasil dikirim ke komunitas.');
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='booking-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('booking-create',{method:'POST',body:{
        space_id:Number(e.target.dataset.spaceId),
        date:form.get('date'),
        time:form.get('time'),
        duration:Number(form.get('duration')),
        people:Number(form.get('people')),
      }});
      $('.modal-backdrop')?.remove();
      toast(`Booking tersimpan · ${result.booking_code}`);
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='proposal-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    const submit=e.target.querySelector('button[type="submit"],button:not([type])');
    if(submit)submit.disabled=true;
    try {
      const result=await apiRequest('procurement-create',{method:'POST',body:{
        title:form.get('title'),author:form.get('author'),publisher:form.get('publisher'),
        isbn:form.get('isbn'),category_id:Number(form.get('category_id')),
        publication_year:form.get('publication_year'),shelf_location:form.get('shelf_location'),
        quantity:Number(form.get('quantity')),unit_price:Number(form.get('unit_price')),reason:form.get('reason'),
      }});
      $('.modal-backdrop')?.remove();
      toast(`Usulan pengadaan #${result.id} tersimpan.`);
      await loadServerData();
    } catch(error) {
      if(submit)submit.disabled=false;
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='chat-form') {
    e.preventDefault();const text=new FormData(e.target).get('message').trim();if(!text)return;
    state.chat.push({who:'user',text});
    const picks=personalRecommendations(2,text);
    const best=picks[0];const relevant=best?picks.filter(b=>relevance(b,text)>=Math.max(6,relevance(best,text)*0.5)):[];
    state.chat.push({who:'bot',text:relevant.length?`Kemungkinan yang kamu cari: ${relevant.map(b=>`“${b.title}” — ${b.author} (${Number(b.stock)>0?`tersedia ${Number(b.stock)} eksemplar`:'stok habis'})`).join('; ')}. Cek detail di Katalog Buku.`:books.length?'Belum menemukan judul yang cukup cocok. Coba kata kunci judul, penulis, kategori, atau topik yang lebih spesifik.':'Katalog belum tersedia. Coba lagi setelah database terhubung.'});
    render();$('#chat-box')?.scrollTo(0,$('#chat-box').scrollHeight);return;
  }
  if(e.target.id==='walkin-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('walk-in-loan',{method:'POST',body:{
        member_number:form.get('member_number'),
        book_id:Number(form.get('book_id')),
        confirm_handover:form.get('confirm_handover')==='on',barcode:form.get('barcode'),initial_condition:form.get('initial_condition'),condition_note:form.get('condition_note'),
      }});
      toast(`Peminjaman #${result.loan_id} aktif · barcode ${result.barcode}. Jatuh tempo ${formatDateTime(result.due_at)}.`);
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='walkin-booking') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('walk-in-booking',{method:'POST',body:{
        member_number:form.get('member_number'),
        space_id:Number(form.get('space_id')),
        date:form.get('date'),
        time:form.get('time'),
        duration:Number(form.get('duration')),
        people:Number(form.get('people')),
        start_now:form.get('start_now')==='on',
      }});
      toast(`Booking walk-in ${result.booking_code} tersimpan · ${translateStatus(result.status)}.`);
      await loadServerData();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='settings-form') {
    e.preventDefault();
    const form=new FormData(e.target);
    try {
      const result=await apiRequest('settings-save',{method:'POST',body:{
        weekday_open:form.get('weekday_open'),weekday_close:form.get('weekday_close'),
        weekend_open:form.get('weekend_open'),weekend_close:form.get('weekend_close'),
      }});
      state.settings={...state.settings,...result.settings};
      toast('Jam operasional berhasil disimpan.');
      render();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.id==='report-filter') {
    e.preventDefault();
    const form=new FormData(e.target);
    const startDate=String(form.get('start_date')||'');
    const endDate=String(form.get('end_date')||'');
    try {
      const report=await apiRequest('report-data',{params:{start_date:startDate,end_date:endDate}});
      state.report=report;
      state.reportStartDate=startDate;
      state.reportEndDate=endDate;
      render();
    } catch(error) {
      toast(error.message,'error');
    }
    return;
  }
  if(e.target.matches('.modal form')) { e.preventDefault();toast('Formulir ini belum memiliki aksi penyimpanan.'); }
});
document.addEventListener('input',e=>{
  if(e.target.id==='catalog-search'){
    state.catalogSearch=e.target.value;
    const cursor=e.target.selectionStart;
    state.catalogPage=1;
    render();
    const search=$('#catalog-search');
    search?.focus();
    search?.setSelectionRange(cursor,cursor);
  }
});
document.addEventListener('change',e=>{
  if(e.target.closest('#booking-form')&&$('#slot-result'))$('#slot-result').textContent='Jadwal berubah — cek ulang slot.';
  if(e.target.id==='return-condition'){const lost=e.target.value==='hilang', incident=e.target.value!=='baik';const barcode=$('#return-barcode'), note=$('#return-note'), amount=$('#return-damage');barcode.disabled=lost;if(lost)barcode.value='';note.required=incident;amount.disabled=!incident;if(!incident)amount.value='0';const btn=$('[data-action="submit-loan-return"]');if(btn)btn.textContent=lost?'Laporkan kehilangan':'Selesaikan pengembalian';}
  if(e.target.name==='start_now'&&e.target.closest('#walkin-booking')){const form=e.target.form;for(const name of ['date','time'])form.elements[name].disabled=e.target.checked;}
  if(e.target.name==='space_id'&&e.target.closest('#walkin-booking')){const space=state.spaces.find(s=>Number(s.id)===Number(e.target.value));if(space)e.target.form.elements.people.max=space.capacity;}

  if(e.target.name==='book_id' && e.target.closest('#walkin-form')){const barcode=$('#walkin-barcode');if(barcode)barcode.innerHTML='<option value="">Pilih barcode eksemplar</option>'+ (state.availableCopies||[]).filter(c=>Number(c.book_id)===Number(e.target.value)).map(c=>`<option value="${escapeHTML(c.barcode)}">${escapeHTML(c.barcode)}</option>`).join('');}

  if(e.target.id==='category-filter'){state.category=e.target.value;state.catalogPage=1;render();}
  if(e.target.id==='availability-filter'){state.availability=e.target.value;state.catalogPage=1;render();}
  if(e.target.id==='catalog-sort'){state.catalogSort=e.target.value;state.catalogPage=1;render();}
  if(e.target.id==='global-search' && e.target.value.trim()){state.catalogSearch=e.target.value.trim();state.catalogPage=1;state.page='catalog';render();}
});
document.addEventListener('input',e=>{if(e.target.closest('#proposal-form')){const f=e.target.form;const total=$('#proposal-total');if(total)total.textContent=money(Number(f.elements.quantity.value||0)*Number(f.elements.unit_price.value||0));}if(e.target.id==='staff-member-search'){const q=e.target.value.trim().toLowerCase();$$('tbody tr',e.target.closest('section')).forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));}});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') $('.modal-backdrop')?.remove();
  if(e.target.id==='global-search'&&e.key==='Enter'){state.catalogSearch=e.target.value.trim();state.catalogPage=1;state.page='catalog';render();}
});
if(state.role&&!menus[state.role])state.role=null;
render();
loadServerData().catch(error=>{
  state.dataError=`Data tidak dapat dimuat dari server: ${error.message}`;
  render();
});
