<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

session_set_cookie_params([
    'httponly' => true,
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'samesite' => 'Lax',
]);
session_start();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
date_default_timezone_set('Asia/Jakarta');

set_exception_handler(static function (Throwable $error): void {
    error_log('SmartLib API failure: ' . $error->getMessage());
    respond(['error' => 'Terjadi gangguan pada layanan. Silakan coba kembali.'], 500);
});

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function input_json(): array
{
    $data = json_decode(file_get_contents('php://input'), true);
    return is_array($data) ? $data : [];
}

function require_method(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);
        respond(['error' => 'Metode permintaan tidak diizinkan.'], 405);
    }
}

function require_csrf(): void
{
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $expected = $_SESSION['csrf_token'] ?? '';
    if ($expected === '' || !hash_equals($expected, $token)) {
        respond(['error' => 'Sesi formulir tidak valid. Muat ulang halaman lalu coba lagi.'], 419);
    }
}

function require_user(): array
{
    $user = $_SESSION['smartlib_user'] ?? null;
    if (!is_array($user) || !isset($user['id'], $user['role'])) {
        respond(['error' => 'Silakan masuk terlebih dahulu.'], 401);
    }
    $statement = smartlib_db()->prepare(
        "SELECT id,role,member_number,name,email,registered_at,status
         FROM users WHERE id=:id LIMIT 1"
    );
    $statement->execute(['id' => $user['id']]);
    $currentUser = $statement->fetch();
    if (!$currentUser || $currentUser['status'] !== 'aktif') {
        unset($_SESSION['smartlib_user']);
        respond(['error' => 'Akun tidak aktif atau tidak ditemukan. Silakan masuk kembali.'], 401);
    }
    $_SESSION['smartlib_user'] = [
        'id' => (int)$currentUser['id'],
        'role' => $currentUser['role'],
        'member_number' => $currentUser['member_number'],
        'name' => $currentUser['name'],
        'email' => $currentUser['email'],
        'registered_at' => $currentUser['registered_at'],
        'status' => $currentUser['status'],
    ];
    return $_SESSION['smartlib_user'];
}

function require_role(string ...$roles): array
{
    $user = require_user();
    if (!in_array($user['role'], $roles, true)) {
        respond(['error' => 'Akses ditolak untuk peran akun ini.'], 403);
    }
    return $user;
}

function setting_value(PDO $pdo, string $key, string $default): string
{
    $statement = $pdo->prepare('SELECT setting_value FROM settings WHERE setting_key=:setting_key LIMIT 1');
    $statement->execute(['setting_key' => $key]);
    $value = $statement->fetchColumn();
    return $value === false ? $default : (string)$value;
}

function pickup_cutoff(PDO $pdo, DateTimeImmutable $day): DateTimeImmutable
{
    $weekend = (int)$day->format('N') >= 6;
    $closeKey = $weekend ? 'weekend_close' : 'weekday_close';
    $close = setting_value($pdo, $closeKey, $weekend ? '16:00' : '20:00');
    $minutes = max(0, (int)setting_value($pdo, 'pickup_cutoff_minutes', '10'));
    $closeAt = new DateTimeImmutable($day->format('Y-m-d') . ' ' . $close . ':00', new DateTimeZone('Asia/Jakarta'));
    return $closeAt->modify('-' . $minutes . ' minutes');
}

function library_is_open(PDO $pdo, DateTimeImmutable $now): bool
{
    $weekend = (int)$now->format('N') >= 6;
    $open = setting_value($pdo, $weekend ? 'weekend_open' : 'weekday_open', $weekend ? '09:00' : '08:00');
    $close = setting_value($pdo, $weekend ? 'weekend_close' : 'weekday_close', $weekend ? '16:00' : '20:00');
    $time = $now->format('H:i');
    return $time >= $open && $time < $close;
}

function library_interval_is_open(PDO $pdo, DateTimeImmutable $start, DateTimeImmutable $end): bool
{
    if ($start->format('Y-m-d') !== $end->format('Y-m-d') || $end <= $start) {
        return false;
    }
    $weekend = (int)$start->format('N') >= 6;
    $open = setting_value($pdo, $weekend ? 'weekend_open' : 'weekday_open', $weekend ? '09:00' : '08:00');
    $close = setting_value($pdo, $weekend ? 'weekend_close' : 'weekday_close', $weekend ? '16:00' : '20:00');
    return $start->format('H:i:s') >= $open . ':00' && $end->format('H:i:s') <= $close . ':00';
}

function record_activity(PDO $pdo, int $userId, string $action, string $entityType, ?int $entityId, array $details = []): void
{
    $statement = $pdo->prepare(
        'INSERT INTO activity_logs (user_id,action,entity_type,entity_id,details)
         VALUES (:user_id,:action,:entity_type,:entity_id,:details)'
    );
    $statement->execute([
        'user_id' => $userId,
        'action' => $action,
        'entity_type' => $entityType,
        'entity_id' => $entityId,
        'details' => json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ]);
    if (!$entityId) return;
    $messages=[
      'loan_requested'=>['Pengajuan diterima','Pengajuan menunggu konfirmasi pustakawan.','peminjaman'],
      'loan_approved'=>['Peminjaman disetujui','Buku siap diambil sebelum batas pengambilan.','peminjaman'],
      'loan_rejected'=>['Pengajuan ditolak','Lihat status pengajuan pada Peminjaman Saya.','peminjaman'],
      'loan_picked_up'=>['Buku diserahkan','Masa peminjaman tujuh hari dimulai.','peminjaman'],
      'walk_in_loan_handed_over'=>['Peminjaman walk-in tercatat','Buku sudah diserahkan di loket.','peminjaman'],
      'loan_returned'=>['Transaksi buku selesai','Kondisi akhir: '.($details['condition']??'baik').'. Total tagihan: Rp'.number_format((float)($details['fine_amount']??0),0,',','.').'.','peminjaman'],
      'fine_paid_cash'=>['Pembayaran tunai tercatat','Tagihan terkait telah lunas. Lihat riwayat pembayaran.','denda'],
      'fine_payment_sandbox_success'=>['Simulasi pembayaran berhasil','Tagihan terkait telah lunas melalui simulasi.','denda'],
      'fine_payment_sandbox_failed'=>['Simulasi pembayaran gagal','Tagihan tetap belum lunas; tidak ada uang diproses.','denda'],
      'fine_payment_sandbox_cancelled'=>['Simulasi pembayaran dibatalkan','Tagihan tetap belum lunas; tidak ada uang diproses.','denda'],
      'booking_created'=>['Booking dikonfirmasi','Pemesanan tempat tersimpan.','booking'],
      'walk_in_booking_created'=>['Booking walk-in dikonfirmasi','Pemesanan tempat tersimpan.','booking'],
      'walk_in_booking_checked_in'=>['Check-in walk-in tercatat','Tempat sedang digunakan.','booking'],
      'booking_checked_in'=>['Check-in tercatat','Tempat sedang digunakan.','booking'],
      'booking_cancelled'=>['Booking dibatalkan','Slot telah dilepas.','booking'],
      'booking_rescheduled'=>['Jadwal booking diperbarui','Lihat jadwal terbaru pada Ruang Perpustakaan.','booking'],
      'booking_extended'=>['Durasi booking diperpanjang','Lihat waktu selesai terbaru.','booking'],
      'booking_checked_out'=>['Penggunaan tempat selesai','Slot telah dilepas.','booking'],
    ];
    if(!isset($messages[$action])) return;
    $sql=match($entityType){'loan_request'=>'SELECT member_id FROM loan_requests WHERE id=:id','booking'=>'SELECT member_id FROM bookings WHERE id=:id','payment'=>'SELECT l.member_id FROM payments p JOIN fines f ON f.id=p.fine_id JOIN loan_requests l ON l.id=f.loan_id WHERE p.id=:id',default=>null};
    if(!$sql)return; $q=$pdo->prepare($sql);$q->execute(['id'=>$entityId]);$recipient=$q->fetchColumn(); if(!$recipient)return;
    if(in_array($action,['fine_paid_cash','fine_payment_sandbox_success'],true)){
      $q=$pdo->prepare("SELECT COUNT(*) FROM fines f JOIN loan_requests l ON l.id=f.loan_id WHERE l.member_id=:id AND f.status='belum_lunas'");$q->execute(['id'=>$recipient]);
      if(!(int)$q->fetchColumn())$pdo->prepare("UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE user_id=:id AND type='denda' AND title='Denda belum lunas'")->execute(['id'=>$recipient]);
    }
    [$title,$message,$type]=$messages[$action];
    $pdo->prepare('INSERT INTO notifications (user_id,title,message,type) VALUES (:id,:title,:message,:type)')->execute(['id'=>$recipient,'title'=>$title,'message'=>$message,'type'=>$type]);
}

function recent_member_activity(PDO $pdo): array
{
    $statement = $pdo->query(
        "SELECT a.id,member.name AS member_name,a.action,a.created_at
         FROM activity_logs a
         JOIN users member ON member.id=a.user_id AND member.role='anggota'
         WHERE a.action IN (
           'member_registered','loan_requested','booking_created','booking_checked_in',
           'booking_cancelled','member_event_registered','member_event_cancelled',
           'member_suggestion_created'
         ) OR a.action LIKE 'fine_payment_sandbox_%'
         ORDER BY a.created_at DESC,a.id DESC LIMIT 50"
    );
    return $statement->fetchAll();
}

function reconcile_booking_statuses(PDO $pdo): void
{
    $noShowMinutes = max(0, min(1440, (int)setting_value($pdo, 'booking_no_show_minutes', '15')));
    $markNoShow = $pdo->prepare(
        "UPDATE bookings SET status='no_show'
         WHERE status='dikonfirmasi'
           AND DATE_ADD(start_at, INTERVAL {$noShowMinutes} MINUTE) < NOW()"
    );
    $markNoShow->execute();
    $pdo->exec("UPDATE bookings SET status='selesai' WHERE status='check_in' AND end_at <= NOW()");
}

function expire_pickup_deadlines(PDO $pdo): void
{
    $pdo->beginTransaction();
    try {
        $expired = $pdo->query(
            "SELECT id,book_copy_id FROM loan_requests
             WHERE status='dikonfirmasi' AND pickup_deadline_at IS NOT NULL
               AND pickup_deadline_at < NOW() FOR UPDATE"
        )->fetchAll();
        $updateLoan = $pdo->prepare("UPDATE loan_requests SET status='hangus' WHERE id=:id AND status='dikonfirmasi'");
        $updateCopy = $pdo->prepare("UPDATE book_copies SET status='tersedia' WHERE id=:id AND status='diajukan'");
        foreach ($expired as $loan) {
            $updateLoan->execute(['id' => $loan['id']]);
            if ($updateLoan->rowCount() > 0) {
                $updateCopy->execute(['id' => $loan['book_copy_id']]);
            }
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

$action = $_GET['action'] ?? '';

if ($action === 'member-activity') {
    require_method('GET');
    require_role('pustakawan', 'manajemen');
    $pdo = smartlib_db();
    respond([
        'activities' => recent_member_activity($pdo),
        'generated_at' => (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d H:i:s'),
    ]);
}
$method = $_SERVER['REQUEST_METHOD'];

if ($action === 'login') {
    require_method('POST');
    require_csrf();
    $payload = input_json();
    $email = strtolower(trim((string)($payload['email'] ?? '')));
    $password = (string)($payload['password'] ?? '');
    $expectedRole = trim((string)($payload['role'] ?? ''));
    if ($email === '' || $password === '') {
        respond(['error' => 'Email dan kata sandi wajib diisi.'], 422);
    }
    if ($expectedRole !== '' && !in_array($expectedRole, ['anggota', 'pustakawan', 'manajemen'], true)) {
        respond(['error' => 'Jenis akun tidak valid.'], 422);
    }

    $statement = smartlib_db()->prepare(
        'SELECT id, role, member_number, name, email, password_hash, status, registered_at
         FROM users WHERE email = :email LIMIT 1'
    );
    $statement->execute(['email' => $email]);
    $account = $statement->fetch();
    $roleMismatch = is_array($account) && $expectedRole !== '' && $account['role'] !== $expectedRole;
    if (!$account || !password_verify($password, $account['password_hash']) || $account['status'] !== 'aktif'
) {
        respond(['error' => 'Email atau kata sandi salah, atau akun tidak aktif.'], 401);
    }

    if ($roleMismatch) respond(['error'=>'Jenis akun tidak sesuai. Pilih peran yang benar.'],401);
    session_regenerate_id(true);
    $_SESSION['smartlib_user'] = [
        'id' => (int)$account['id'],
        'role' => $account['role'],
        'member_number' => $account['member_number'],
        'name' => $account['name'],
        'email' => $account['email'],
        'registered_at' => $account['registered_at'],
    ];
    respond(['ok' => true, 'role' => $account['role']]);
}

if ($action === 'register') {
    require_method('POST');
    require_csrf();
    $payload = input_json();
    $name = trim((string)($payload['name'] ?? ''));
    $email = strtolower(trim((string)($payload['email'] ?? '')));
    $password = (string)($payload['password'] ?? '');
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
        respond(['error' => 'Nama, email yang valid, dan kata sandi minimal 8 karakter wajib diisi.'], 422);
    }

    $pdo = smartlib_db();
    $memberNumber = 'SL-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
    $statement = $pdo->prepare(
        "INSERT INTO users (role, member_number, name, email, password_hash)
         VALUES ('anggota', :member_number, :name, :email, :password_hash)"
    );
    $pdo->beginTransaction();
    try {
        $statement->execute([
            'member_number' => $memberNumber,
            'name' => $name,
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
        $memberId = (int)$pdo->lastInsertId();
        record_activity($pdo, $memberId, 'member_registered', 'user', $memberId);
        $pdo->commit();
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            respond(['error' => 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.'], 409);
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }

    session_regenerate_id(true);
    $_SESSION['smartlib_user'] = [
        'id' => $memberId,
        'role' => 'anggota',
        'member_number' => $memberNumber,
        'name' => $name,
        'email' => $email,
    ];
    respond(['ok' => true, 'role' => 'anggota']);
}

if ($action === 'create-member') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $name = trim((string)($payload['name'] ?? ''));
    $email = strtolower(trim((string)($payload['email'] ?? '')));
    $password = (string)($payload['password'] ?? '');
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
        respond(['error' => 'Nama, email valid, dan kata sandi sementara minimal 8 karakter wajib diisi.'], 422);
    }

    $pdo = smartlib_db();
    $memberNumber = 'SL-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
    $statement = $pdo->prepare(
        "INSERT INTO users (role, member_number, name, email, password_hash)
         VALUES ('anggota', :member_number, :name, :email, :password_hash)"
    );
    $pdo->beginTransaction();
    try {
        $statement->execute([
            'member_number' => $memberNumber,
            'name' => $name,
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
        $memberId = (int)$pdo->lastInsertId();
        record_activity($pdo, (int)$staff['id'], 'member_created_by_staff', 'user', $memberId);
        $pdo->commit();
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            respond(['error' => 'Email sudah terdaftar. Silakan gunakan email lain.'], 409);
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
    respond(['ok' => true, 'member_number' => $memberNumber]);
}

if ($action === 'notifications-read') {
    require_method('POST'); require_csrf(); $user=require_role('anggota');
    smartlib_db()->prepare('UPDATE notifications SET read_at=NOW() WHERE user_id=:id AND read_at IS NULL')->execute(['id'=>$user['id']]);
    respond(['ok'=>true]);
}
if ($action === 'password-change') {
    require_method('POST'); require_csrf(); $user=require_role('anggota'); $payload=input_json();
    $current=(string)($payload['current']??''); $next=(string)($payload['next']??'');
    if(strlen($next)<8 || strlen($next)>72 || $current===$next) respond(['error'=>'Gunakan kata sandi baru 8–72 byte yang berbeda.'],422);
    $pdo=smartlib_db(); $q=$pdo->prepare('SELECT password_hash FROM users WHERE id=:id AND status=\'aktif\''); $q->execute(['id'=>$user['id']]);
    if(!password_verify($current,(string)$q->fetchColumn())) respond(['error'=>'Kata sandi saat ini tidak sesuai.'],403);
    $pdo->prepare('UPDATE users SET password_hash=:hash WHERE id=:id')->execute(['hash'=>password_hash($next,PASSWORD_DEFAULT),'id'=>$user['id']]);
    session_regenerate_id(true); respond(['ok'=>true]);
}
if ($action === 'profile-update') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $name = trim((string)($payload['name'] ?? ''));
    if ($name === '' || strlen($name) > 120) {
        respond(['error' => 'Nama wajib diisi dan maksimal 120 karakter.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $update = $pdo->prepare("UPDATE users SET name=:name WHERE id=:id AND role='anggota' AND status='aktif'");
        $update->execute(['name' => $name, 'id' => $member['id']]);
        if ($update->rowCount() === 0 && $name !== $member['name']) {
            $pdo->rollBack();
            respond(['error' => 'Profil tidak ditemukan atau akun tidak aktif.'], 404);
        }
        record_activity($pdo, (int)$member['id'], 'member_profile_updated', 'user', (int)$member['id']);
        $pdo->commit();
        $_SESSION['smartlib_user']['name'] = $name;
        respond(['ok' => true, 'name' => $name]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'logout') {
    require_method('POST');
    require_csrf();
    unset($_SESSION['smartlib_user']);
    session_regenerate_id(true);
    respond(['ok' => true]);
}

if ($action === 'book-save') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $bookId = isset($payload['book_id']) ? filter_var($payload['book_id'], FILTER_VALIDATE_INT) : null;
    $title = trim((string)($payload['title'] ?? ''));
    $author = trim((string)($payload['author'] ?? ''));
    $publisher = trim((string)($payload['publisher'] ?? ''));
    $isbn = strtoupper(preg_replace('/[\s-]+/', '', (string)($payload['isbn'] ?? '')) ?? '');
    $categoryId = filter_var($payload['category_id'] ?? null, FILTER_VALIDATE_INT);
    $yearInput = trim((string)($payload['publication_year'] ?? ''));
    $year = $yearInput === '' ? null : filter_var($yearInput, FILTER_VALIDATE_INT);
    $pagesInput = trim((string)($payload['pages'] ?? ''));
    $pages = $pagesInput === '' ? null : filter_var($pagesInput, FILTER_VALIDATE_INT);
    $description = trim((string)($payload['description'] ?? ''));
    $shelf = trim((string)($payload['shelf_location'] ?? ''));
    $coverUrl = trim((string)($payload['cover_url'] ?? ''));
    $copiesToAdd = filter_var($payload['copies_to_add'] ?? null, FILTER_VALIDATE_INT);
    $isNewBook = $bookId === null;
    if (($bookId !== null && ($bookId === false || $bookId < 1))
        || $title === '' || strlen($title) > 240 || $author === '' || strlen($author) > 180
        || strlen($publisher) > 180 || ($isbn !== '' && !preg_match('/^(?:\d{9}[\dX]|\d{13})$/', $isbn))
        || $categoryId === false || $categoryId < 1
        || ($yearInput !== '' && ($year === false || $year < 1000 || $year > (int)date('Y') + 1))
        || ($pagesInput !== '' && ($pages === false || $pages < 1 || $pages > 65535))
        || strlen($description) > 10000 || strlen($shelf) > 60
        || ($coverUrl !== '' && (!filter_var($coverUrl, FILTER_VALIDATE_URL) || strlen($coverUrl) > 500))
        || $copiesToAdd === false || $copiesToAdd < 0 || $copiesToAdd > 500
        || ($bookId === null && $copiesToAdd < 1)) {
        respond(['error' => 'Periksa judul, penulis, kategori, metadata, dan jumlah eksemplar.'], 422);
    }

    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $category = $pdo->prepare('SELECT id FROM categories WHERE id=:id');
        $category->execute(['id' => $categoryId]);
        if (!$category->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Kategori buku tidak ditemukan.'], 422);
        }
        if ($isNewBook) {
            $pdo->prepare(
                'INSERT INTO books (category_id,title,author,publisher,isbn,publication_year,pages,
                                    description,cover_url,shelf_location,created_by)
                 VALUES (:category_id,:title,:author,:publisher,:isbn,:publication_year,:pages,
                         :description,:cover_url,:shelf_location,:created_by)'
            )->execute([
                'category_id' => $categoryId, 'title' => $title, 'author' => $author,
                'publisher' => $publisher !== '' ? $publisher : null,
                'isbn' => $isbn !== '' ? $isbn : null,
                'publication_year' => $year, 'pages' => $pages,
                'description' => $description !== '' ? $description : null,
                'cover_url' => $coverUrl !== '' ? $coverUrl : null,
                'shelf_location' => $shelf !== '' ? $shelf : null,
                'created_by' => $staff['id'],
            ]);
            $bookId = (int)$pdo->lastInsertId();
        } else {
            $lock = $pdo->prepare('SELECT id FROM books WHERE id=:id AND archived_at IS NULL FOR UPDATE');
            $lock->execute(['id' => $bookId]);
            if (!$lock->fetchColumn()) {
                $pdo->rollBack();
                respond(['error' => 'Buku tidak ditemukan atau sudah diarsipkan.'], 404);
            }
            $pdo->prepare(
                'UPDATE books SET category_id=:category_id,title=:title,author=:author,publisher=:publisher,
                    isbn=:isbn,publication_year=:publication_year,pages=:pages,description=:description,
                    cover_url=:cover_url,shelf_location=:shelf_location WHERE id=:id'
            )->execute([
                'category_id' => $categoryId, 'title' => $title, 'author' => $author,
                'publisher' => $publisher !== '' ? $publisher : null,
                'isbn' => $isbn !== '' ? $isbn : null,
                'publication_year' => $year, 'pages' => $pages,
                'description' => $description !== '' ? $description : null,
                'cover_url' => $coverUrl !== '' ? $coverUrl : null,
                'shelf_location' => $shelf !== '' ? $shelf : null,
                'id' => $bookId,
            ]);
        }

        $copyInsert = $pdo->prepare(
            "INSERT INTO book_copies (book_id,barcode,status,acquired_at)
             VALUES (:book_id,:barcode,'tersedia',CURDATE())"
        );
        for ($copyNumber = 0; $copyNumber < $copiesToAdd; $copyNumber++) {
            $copyInsert->execute([
                'book_id' => $bookId,
                'barcode' => 'SL-MAN-' . $bookId . '-' . strtoupper(bin2hex(random_bytes(5))),
            ]);
        }
        record_activity($pdo, (int)$staff['id'], $isNewBook ? 'book_created' : 'book_updated', 'book', (int)$bookId, [
            'copies_added' => $copiesToAdd,
        ]);
        $pdo->commit();
        respond(['ok' => true, 'book_id' => (int)$bookId, 'copies_added' => $copiesToAdd]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            respond(['error' => 'ISBN atau data unik lainnya sudah digunakan.'], 409);
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'book-archive') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    if ($bookId === false || $bookId < 1) {
        respond(['error' => 'ID buku tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $book = $pdo->prepare('SELECT id FROM books WHERE id=:id AND archived_at IS NULL FOR UPDATE');
        $book->execute(['id' => $bookId]);
        if (!$book->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Buku tidak ditemukan atau sudah diarsipkan.'], 404);
        }
        $activeLoan = $pdo->prepare(
            "SELECT id FROM loan_requests l
             JOIN book_copies bc ON bc.id=l.book_copy_id
             WHERE bc.book_id=:book_id AND l.status IN ('diajukan','dikonfirmasi','diambil') LIMIT 1"
        );
        $activeLoan->execute(['book_id' => $bookId]);
        if ($activeLoan->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Buku memiliki peminjaman aktif atau pengajuan yang belum selesai.'], 409);
        }
        $pdo->prepare('UPDATE books SET archived_at=NOW() WHERE id=:id')->execute(['id' => $bookId]);
        record_activity($pdo, (int)$staff['id'], 'book_archived', 'book', (int)$bookId);
        $pdo->commit();
        respond(['ok' => true, 'book_id' => (int)$bookId]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'books') {
    require_method('GET');
    $statement = smartlib_db()->query(
        "SELECT b.id, b.category_id, b.title, b.author, b.publisher, b.isbn,
                b.publication_year AS year, b.pages, b.description,
                b.shelf_location AS rack, c.name AS category,
                COALESCE(NULLIF(b.cover_url, ''), IF(b.isbn IS NULL, NULL,
                  CONCAT('https://covers.openlibrary.org/b/isbn/', REPLACE(b.isbn, '-', ''), '-M.jpg?default=false'))) AS cover_url,
                IF(b.isbn IS NULL, NULL,
                  CONCAT('https://openlibrary.org/isbn/', REPLACE(b.isbn, '-', ''))) AS catalog_source_url,
                (SELECT COUNT(*) FROM book_copies bc WHERE bc.book_id = b.id AND bc.status = 'tersedia') AS stock,
                (SELECT COUNT(*) FROM book_copies bc WHERE bc.book_id = b.id) AS copy_count,
                (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.book_id = b.id) AS average_rating,
                (SELECT COUNT(*) FROM reviews r WHERE r.book_id = b.id) AS review_count
         FROM books b LEFT JOIN categories c ON c.id = b.category_id
         WHERE b.archived_at IS NULL
         ORDER BY b.title"
    );
    $pdo = smartlib_db();
    $spaces = $pdo->query(
        'SELECT id,name,type,capacity,location,description FROM spaces WHERE is_active=1 ORDER BY name'
    )->fetchAll();
    $hours = $pdo->query(
        "SELECT setting_key,setting_value FROM settings
         WHERE setting_key IN ('weekday_open','weekday_close','weekend_open','weekend_close')"
    )->fetchAll(PDO::FETCH_KEY_PAIR);
    respond(['books' => $statement->fetchAll(), 'spaces' => $spaces, 'hours' => $hours]);
}

if ($action === 'reviews') {
    if ($method === 'GET') {
        $bookId = filter_input(INPUT_GET, 'book_id', FILTER_VALIDATE_INT);
        if (!$bookId) {
            respond(['error' => 'ID buku tidak valid.'], 422);
        }
        $statement = smartlib_db()->prepare(
            "SELECT r.id, r.rating, r.review_text, r.created_at, 'Anggota SmartLib' AS reviewer_name
             FROM reviews r WHERE r.book_id = :book_id
             ORDER BY r.created_at DESC LIMIT 50"
        );
        $statement->execute(['book_id' => $bookId]);
        $ownReview = null;
        $user = $_SESSION['smartlib_user'] ?? null;
        if (is_array($user) && ($user['role'] ?? '') === 'anggota') {
            $own = smartlib_db()->prepare(
                'SELECT rating, review_text FROM reviews WHERE book_id = :book_id AND member_id = :member_id LIMIT 1'
            );
            $own->execute(['book_id' => $bookId, 'member_id' => $user['id']]);
            $ownReview = $own->fetch() ?: null;
        }
        respond(['reviews' => $statement->fetchAll(), 'own_review' => $ownReview]);
    }
    require_method('POST');
    require_csrf();
    $user = require_role('anggota');
    $payload = input_json();
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    $rating = filter_var($payload['rating'] ?? null, FILTER_VALIDATE_INT);
    $reviewText = trim((string)($payload['review_text'] ?? ''));
    if (!$bookId || !$rating || $rating < 1 || $rating > 5 || strlen($reviewText) > 1000) {
        respond(['error' => 'Pilih rating 1–5 dan pastikan ulasan maksimal 1.000 karakter.'], 422);
    }
    $statement = smartlib_db()->prepare(
        'INSERT INTO reviews (book_id, member_id, rating, review_text)
         VALUES (:book_id, :member_id, :rating, :review_text)
         ON DUPLICATE KEY UPDATE rating = VALUES(rating), review_text = VALUES(review_text), created_at = CURRENT_TIMESTAMP'
    );
    $statement->execute([
        'book_id' => $bookId,
        'member_id' => $user['id'],
        'rating' => $rating,
        'review_text' => $reviewText,
    ]);
    respond(['ok' => true]);
}

if ($action === 'loan-create') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    if ($bookId === false || $bookId < 1) {
        respond(['error' => 'Pilih buku yang valid dari katalog.'], 422);
    }
    $pdo = smartlib_db();
    expire_pickup_deadlines($pdo);
    $pdo->beginTransaction();
    try {
        $memberLock = $pdo->prepare("SELECT id FROM users WHERE id=:id AND role='anggota' AND status='aktif' FOR UPDATE");
        $memberLock->execute(['id' => $member['id']]);
        if (!$memberLock->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Akun anggota tidak aktif.'], 403);
        }
        $active = $pdo->prepare(
            "SELECT id FROM loan_requests
             WHERE member_id=:member_id AND status IN ('diajukan','dikonfirmasi','diambil') LIMIT 1"
        );
        $active->execute(['member_id' => $member['id']]);
        if ($active->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Kamu masih memiliki satu pinjaman aktif atau menunggu.'], 409);
        }
        $fine = $pdo->prepare(
            "SELECT COALESCE(SUM(amount),0) FROM fines f
             JOIN loan_requests l ON l.id=f.loan_id
             WHERE l.member_id=:member_id AND f.status='belum_lunas'"
        );
        $fine->execute(['member_id' => $member['id']]);
        if ((float)$fine->fetchColumn() > 0) {
            $pdo->rollBack();
            respond(['error' => 'Lunasi denda sebelum mengajukan pinjaman baru.'], 409);
        }
        $activeBook = $pdo->prepare('SELECT id FROM books WHERE id=:id AND archived_at IS NULL FOR UPDATE');
        $activeBook->execute(['id' => $bookId]);
        if (!$activeBook->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Buku tidak ditemukan atau sudah diarsipkan.'], 404);
        }
        $copy = $pdo->prepare(
            "SELECT id FROM book_copies
             WHERE book_id=:book_id AND status='tersedia'
             ORDER BY id LIMIT 1 FOR UPDATE"
        );
        $copy->execute(['book_id' => $bookId]);
        $copyId = $copy->fetchColumn();
        if (!$copyId) {
            $pdo->rollBack();
            respond(['error' => 'Tidak ada eksemplar buku yang tersedia.'], 409);
        }
        $insert = $pdo->prepare(
            "INSERT INTO loan_requests (member_id,book_copy_id,requested_by,channel,status)
             VALUES (:member_id,:book_copy_id,:requested_by,'online','diajukan')"
        );
        $insert->execute([
            'member_id' => $member['id'],
            'book_copy_id' => $copyId,
            'requested_by' => $member['id'],
        ]);
        $loanId = (int)$pdo->lastInsertId();
        $pdo->prepare("UPDATE book_copies SET status='diajukan' WHERE id=:id AND status='tersedia'")
            ->execute(['id' => $copyId]);
        record_activity($pdo, (int)$member['id'], 'loan_requested', 'loan_request', $loanId, ['channel' => 'online']);
        $pdo->commit();
        respond(['ok' => true, 'loan_id' => $loanId, 'status' => 'diajukan']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'loan-decide') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $loanId = filter_var($payload['loan_id'] ?? null, FILTER_VALIDATE_INT);
    $decision = (string)($payload['decision'] ?? '');
    $reason = trim((string)($payload['reason'] ?? ''));
    if ($loanId === false || $loanId < 1 || !in_array($decision, ['approve','reject'], true)
        || strlen($reason) > 500 || $decision === 'reject' && $reason === '') {
        respond(['error' => 'Pilih keputusan dan isi alasan penolakan (maksimal 500 karakter).'], 422);
    }
    $pdo = smartlib_db();
    expire_pickup_deadlines($pdo);
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare(
            'SELECT l.id,l.member_id,l.book_copy_id,l.status,bc.status AS copy_status
             FROM loan_requests l JOIN book_copies bc ON bc.id=l.book_copy_id
             WHERE l.id=:id FOR UPDATE'
        );
        $query->execute(['id' => $loanId]);
        $loan = $query->fetch();
        if (!$loan) {
            $pdo->rollBack();
            respond(['error' => 'Pengajuan peminjaman tidak ditemukan.'], 404);
        }
        if ($loan['status'] !== 'diajukan') {
            $pdo->rollBack();
            respond(['error' => 'Pengajuan ini sudah diproses atau tidak dapat diubah.'], 409);
        }
        if ($decision === 'reject') {
            $pdo->prepare("UPDATE loan_requests SET status='ditolak',confirmed_by=:staff_id,rejection_reason=:reason WHERE id=:id")
                ->execute(['staff_id' => $staff['id'], 'reason' => $reason, 'id' => $loanId]);
            $pdo->prepare("UPDATE book_copies SET status='tersedia' WHERE id=:id AND status='diajukan'")
                ->execute(['id' => $loan['book_copy_id']]);
            record_activity($pdo, (int)$staff['id'], 'loan_rejected', 'loan_request', (int)$loanId, ['reason' => $reason]);
            $pdo->commit();
            respond(['ok' => true, 'status' => 'ditolak']);
        }
        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
        $cutoff = pickup_cutoff($pdo, $now);
        if ($now > $cutoff) {
            $pdo->rollBack();
            respond(['error' => 'Batas pengambilan hari ini sudah lewat. Pengajuan tidak dapat disetujui.'], 409);
        }
        if ($loan['copy_status'] !== 'diajukan') {
            $pdo->rollBack();
            respond(['error' => 'Eksemplar tidak lagi ditahan untuk pengajuan ini.'], 409);
        }
        $pdo->prepare(
            "UPDATE loan_requests SET status='dikonfirmasi',confirmed_by=:staff_id,
             confirmed_at=:confirmed_at,pickup_deadline_at=:deadline WHERE id=:id"
        )->execute([
            'staff_id' => $staff['id'],
            'confirmed_at' => $now->format('Y-m-d H:i:s'),
            'deadline' => $cutoff->format('Y-m-d H:i:s'),
            'id' => $loanId,
        ]);
        record_activity($pdo, (int)$staff['id'], 'loan_approved', 'loan_request', (int)$loanId, ['pickup_deadline_at' => $cutoff->format('Y-m-d H:i:s')]);
        $pdo->commit();
        respond(['ok' => true, 'status' => 'dikonfirmasi', 'pickup_deadline_at' => $cutoff->format('Y-m-d H:i:s')]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'loan-pickup') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $loanId = filter_var($payload['loan_id'] ?? null, FILTER_VALIDATE_INT);
    if ($loanId === false || $loanId < 1) {
        respond(['error' => 'ID peminjaman tidak valid.'], 422);
    }
    $barcode = trim((string)($payload['barcode'] ?? ''));
    $initialCondition = (string)($payload['initial_condition'] ?? 'baik');
    $conditionNote = trim((string)($payload['condition_note'] ?? ''));
    if ($barcode==='' || strlen($barcode)>64 || !in_array($initialCondition,['baik','cacat_ringan'],true) || strlen($conditionNote)>500 || ($initialCondition==='cacat_ringan' && $conditionNote==='')) {
        respond(['error'=>'Isi barcode fisik dan catatan kondisi jika terdapat cacat.'],422);
    }
    $pdo = smartlib_db();
    expire_pickup_deadlines($pdo);
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare(
            'SELECT l.id,l.member_id,l.book_copy_id,l.status,l.pickup_deadline_at,
                    bc.status AS copy_status,bc.barcode
             FROM loan_requests l JOIN book_copies bc ON bc.id=l.book_copy_id
             WHERE l.id=:id FOR UPDATE'
        );
        $query->execute(['id' => $loanId]);
        $loan = $query->fetch();
        if (!$loan) {
            $pdo->rollBack();
            respond(['error' => 'Peminjaman tidak ditemukan.'], 404);
        }
        if (strcasecmp($barcode,$loan['barcode'])!==0) { $pdo->rollBack(); respond(['error'=>'Barcode tidak cocok dengan eksemplar yang ditahan.'],409); }
        if ($loan['status'] !== 'dikonfirmasi' || $loan['copy_status'] !== 'diajukan') {
            $pdo->rollBack();
            respond(['error' => 'Hanya buku yang sudah dikonfirmasi dan ditahan yang dapat diserahkan.'], 409);
        }
        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
        if (!$loan['pickup_deadline_at'] || $now > new DateTimeImmutable($loan['pickup_deadline_at'], new DateTimeZone('Asia/Jakarta'))) {
            $pdo->prepare("UPDATE loan_requests SET status='hangus' WHERE id=:id")->execute(['id' => $loanId]);
            $pdo->prepare("UPDATE book_copies SET status='tersedia' WHERE id=:id AND status='diajukan'")->execute(['id' => $loan['book_copy_id']]);
            record_activity($pdo, (int)$staff['id'], 'loan_expired', 'loan_request', (int)$loanId);
            $pdo->commit();
            respond(['error' => 'Batas pengambilan sudah lewat. Buku ditandai hangus dan stok dilepas.'], 409);
        }
        $dueAt = $now->modify('+' . max(1, (int)setting_value($pdo, 'loan_days', '7')) . ' days');
        $pdo->prepare(
            "UPDATE loan_requests SET status='diambil',picked_up_at=:picked_up_at,due_at=:due_at,picked_up_by=:staff_id
             WHERE id=:id AND status='dikonfirmasi'"
        )->execute([
            'picked_up_at' => $now->format('Y-m-d H:i:s'),
            'due_at' => $dueAt->format('Y-m-d H:i:s'),
            'staff_id' => $staff['id'],
            'id' => $loanId,
        ]);
        $pdo->prepare("UPDATE book_copies SET status='dipinjam' WHERE id=:id AND status='diajukan'")
            ->execute(['id' => $loan['book_copy_id']]);
        record_activity($pdo, (int)$staff['id'], 'loan_picked_up', 'loan_request', (int)$loanId, ['due_at' => $dueAt->format('Y-m-d H:i:s'),'barcode'=>$loan['barcode'],'initial_condition'=>$initialCondition,'condition_note'=>$conditionNote]);
        $pdo->commit();
        respond(['ok' => true, 'status' => 'diambil', 'due_at' => $dueAt->format('Y-m-d H:i:s')]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'loan-return') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $loanId = filter_var($payload['loan_id'] ?? null, FILTER_VALIDATE_INT);
    $condition = (string)($payload['condition'] ?? 'baik');
    if ($loanId === false || $loanId < 1 || !in_array($condition, ['baik','rusak','hilang'], true)) {
        respond(['error' => 'Peminjaman atau kondisi buku tidak valid.'], 422);
    }
    $barcode=trim((string)($payload['barcode']??''));
    $conditionNote=trim((string)($payload['condition_note']??''));
    $damageAmount=filter_var($payload['damage_amount']??0,FILTER_VALIDATE_INT);
    if ($damageAmount===false || $damageAmount<0 || $damageAmount>100000000 || strlen($barcode)>64 || strlen($conditionNote)>500 || ($condition!=='hilang' && $barcode==='') || ($condition!=='baik' && $conditionNote==='') || ($condition==='baik' && $damageAmount>0)) respond(['error'=>'Periksa barcode, catatan kondisi dan nominal kompensasi yang sudah disetujui.'],422);
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare(
            'SELECT l.id,l.member_id,l.book_copy_id,l.status,l.due_at,bc.status AS copy_status,bc.barcode
             FROM loan_requests l JOIN book_copies bc ON bc.id=l.book_copy_id
             WHERE l.id=:id FOR UPDATE'
        );
        $query->execute(['id' => $loanId]);
        $loan = $query->fetch();
        if (!$loan) {
            $pdo->rollBack();
            respond(['error' => 'Peminjaman tidak ditemukan.'], 404);
        }
        if ($condition!=='hilang' && strcasecmp($barcode,$loan['barcode'])!==0) { $pdo->rollBack(); respond(['error'=>'Barcode pengembalian tidak cocok dengan eksemplar pinjaman.'],409); }
        if ($loan['status'] !== 'diambil' || $loan['copy_status'] !== 'dipinjam') {
            $pdo->rollBack();
            respond(['error' => 'Hanya pinjaman yang sudah diambil dapat dikembalikan.'], 409);
        }
        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
        $daysLate = 0;
        if ($loan['due_at']) {
            $dueDay = new DateTimeImmutable($loan['due_at'], new DateTimeZone('Asia/Jakarta'));
            $today = new DateTimeImmutable($now->format('Y-m-d'), new DateTimeZone('Asia/Jakarta'));
            $dueDate = new DateTimeImmutable($dueDay->format('Y-m-d'), new DateTimeZone('Asia/Jakarta'));
            $daysLate = max(0, (int)$dueDate->diff($today)->format('%r%a'));
        }
        $lateAmount = $daysLate * (int)setting_value($pdo, 'fine_per_day', '1000');
        $fineAmount = $lateAmount + $damageAmount;
        $pdo->prepare(
            "UPDATE loan_requests SET status='dikembalikan',returned_at=:returned_at,returned_by=:staff_id
             WHERE id=:id AND status='diambil'"
        )->execute(['returned_at' => $now->format('Y-m-d H:i:s'), 'staff_id' => $staff['id'], 'id' => $loanId]);
        $copyStatus = $condition === 'baik' ? 'tersedia' : $condition;
        $pdo->prepare('UPDATE book_copies SET status=:status WHERE id=:id AND status=\'dipinjam\'')
            ->execute(['status' => $copyStatus, 'id' => $loan['book_copy_id']]);
        if ($fineAmount > 0) {
            $pdo->prepare(
                "INSERT INTO fines (loan_id,days_late,amount,status,calculated_at)
                 VALUES (:loan_id,:days_late,:amount,'belum_lunas',:calculated_at)
                 ON DUPLICATE KEY UPDATE days_late=VALUES(days_late),amount=VALUES(amount),
                   status='belum_lunas',calculated_at=VALUES(calculated_at)"
            )->execute([
                'loan_id' => $loanId,
                'days_late' => $daysLate,
                'amount' => $fineAmount,
                'calculated_at' => $now->format('Y-m-d H:i:s'),
            ]);
        }
        record_activity($pdo, (int)$staff['id'], 'loan_returned', 'loan_request', (int)$loanId, [
            'condition' => $condition, 'condition_note'=>$conditionNote, 'barcode'=>$loan['barcode'], 'days_late' => $daysLate, 'late_amount'=>$lateAmount,'damage_amount'=>$damageAmount,'fine_amount' => $fineAmount,
        ]);
        $pdo->commit();
        respond(['ok' => true, 'days_late' => $daysLate, 'fine_amount' => $fineAmount,'late_amount'=>$lateAmount,'damage_amount'=>$damageAmount, 'copy_status' => $copyStatus]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'fine-pay-cash') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $fineId = filter_var($payload['fine_id'] ?? null, FILTER_VALIDATE_INT);
    $key = trim((string)($payload['idempotency_key'] ?? ''));
    $note = trim((string)($payload['note'] ?? ''));
    if ($fineId === false || $fineId < 1 || !preg_match('/^[A-Za-z0-9._:-]{12,64}$/', $key) || strlen($note) > 500) {
        respond(['error' => 'Denda, kunci transaksi, atau catatan pembayaran tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $duplicate = $pdo->prepare('SELECT id,status,amount,reference_code FROM payments WHERE idempotency_key=:key LIMIT 1');
        $duplicate->execute(['key' => $key]);
        $existing = $duplicate->fetch();
        if ($existing) {
            $pdo->commit();
            respond(['ok' => true, 'duplicate' => true, 'payment' => $existing]);
        }
        $fine = $pdo->prepare(
            "SELECT f.id,f.status,f.amount,l.status AS loan_status
             FROM fines f JOIN loan_requests l ON l.id=f.loan_id
             WHERE f.id=:id FOR UPDATE"
        );
        $fine->execute(['id' => $fineId]);
        $record = $fine->fetch();
        if (!$record) {
            $pdo->rollBack();
            respond(['error' => 'Denda tidak ditemukan.'], 404);
        }
        if ($record['loan_status'] !== 'dikembalikan' || $record['status'] !== 'belum_lunas' || (float)$record['amount'] <= 0) {
            $pdo->rollBack();
            respond(['error' => 'Denda ini belum dapat dibayar atau sudah lunas.'], 409);
        }
        $reference = 'SL-CASH-' . strtoupper(bin2hex(random_bytes(6)));
        $pdo->prepare(
            "INSERT INTO payments (fine_id,recorded_by,amount,method,status,reference_code,idempotency_key,note)
             VALUES (:fine_id,:staff_id,:amount,'tunai','tercatat',:reference,:key,:note)"
        )->execute([
            'fine_id' => $fineId,'staff_id' => $staff['id'],'amount' => $record['amount'],
            'reference' => $reference,'key' => $key,'note' => $note !== '' ? $note : null,
        ]);
        $paymentId = (int)$pdo->lastInsertId();
        $pdo->prepare("UPDATE fines SET status='lunas',paid_at=NOW() WHERE id=:id AND status='belum_lunas'")
            ->execute(['id' => $fineId]);
        record_activity($pdo, (int)$staff['id'], 'fine_paid_cash', 'payment', $paymentId, ['fine_id' => $fineId]);
        $pdo->commit();
        respond(['ok' => true, 'payment_id' => $paymentId, 'amount' => (float)$record['amount'], 'reference_code' => $reference]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            $duplicate = $pdo->prepare('SELECT id,status,amount,reference_code FROM payments WHERE idempotency_key=:key LIMIT 1');
            $duplicate->execute(['key' => $key]);
            $existing = $duplicate->fetch();
            if ($existing) {
                respond(['ok' => true, 'duplicate' => true, 'payment' => $existing]);
            }
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'fine-pay-sandbox') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $fineId = filter_var($payload['fine_id'] ?? null, FILTER_VALIDATE_INT);
    $method = (string)($payload['method'] ?? '');
    $outcome = (string)($payload['outcome'] ?? '');
    $key = trim((string)($payload['idempotency_key'] ?? ''));
    if ($fineId === false || $fineId < 1 || !in_array($method, ['qris_sandbox','transfer_sandbox'], true)
        || !in_array($outcome, ['success','failed','cancelled'], true)
        || !preg_match('/^[A-Za-z0-9._:-]{12,64}$/', $key)) {
        respond(['error' => 'Pilihan simulasi atau identitas transaksi tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $duplicate = $pdo->prepare(
            "SELECT p.id,p.status,p.amount,p.reference_code FROM payments p
             JOIN fines f ON f.id=p.fine_id JOIN loan_requests l ON l.id=f.loan_id
             WHERE p.idempotency_key=:key AND l.member_id=:member_id LIMIT 1"
        );
        $duplicate->execute(['key' => $key, 'member_id' => $member['id']]);
        $existing = $duplicate->fetch();
        if ($existing) {
            $pdo->commit();
            respond(['ok' => true, 'duplicate' => true, 'payment' => $existing]);
        }
        $fine = $pdo->prepare(
            "SELECT f.id,f.status,f.amount,l.status AS loan_status
             FROM fines f JOIN loan_requests l ON l.id=f.loan_id
             WHERE f.id=:id AND l.member_id=:member_id FOR UPDATE"
        );
        $fine->execute(['id' => $fineId, 'member_id' => $member['id']]);
        $record = $fine->fetch();
        if (!$record) {
            $pdo->rollBack();
            respond(['error' => 'Denda tidak ditemukan pada akunmu.'], 404);
        }
        if ($record['loan_status'] !== 'dikembalikan' || $record['status'] !== 'belum_lunas' || (float)$record['amount'] <= 0) {
            $pdo->rollBack();
            respond(['error' => 'Denda hanya dapat dibayar setelah buku dikembalikan dan sebelum dinyatakan lunas.'], 409);
        }
        $paymentStatus = ['success'=>'simulasi_berhasil','failed'=>'simulasi_gagal','cancelled'=>'dibatalkan'][$outcome];
        $reference = 'SL-SIM-' . strtoupper(bin2hex(random_bytes(6)));
        $pdo->prepare(
            'INSERT INTO payments (fine_id,amount,method,status,reference_code,idempotency_key,note)
             VALUES (:fine_id,:amount,:method,:status,:reference,:key,:note)'
        )->execute([
            'fine_id' => $fineId,'amount' => $record['amount'],'method' => $method,'status' => $paymentStatus,
            'reference' => $reference,'key' => $key,'note' => 'Simulasi sandbox: ' . $outcome,
        ]);
        $paymentId = (int)$pdo->lastInsertId();
        if ($outcome === 'success') {
            $pdo->prepare("UPDATE fines SET status='lunas',paid_at=NOW() WHERE id=:id AND status='belum_lunas'")
                ->execute(['id' => $fineId]);
        }
        record_activity($pdo, (int)$member['id'], 'fine_payment_sandbox_' . $outcome, 'payment', $paymentId, ['fine_id' => $fineId]);
        $pdo->commit();
        respond([
            'ok' => true,'payment_id' => $paymentId,'status' => $paymentStatus,
            'amount' => (float)$record['amount'],'reference_code' => $reference,
        ]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            $duplicate = $pdo->prepare(
                "SELECT p.id,p.status,p.amount,p.reference_code FROM payments p
                 JOIN fines f ON f.id=p.fine_id JOIN loan_requests l ON l.id=f.loan_id
                 WHERE p.idempotency_key=:key AND l.member_id=:member_id LIMIT 1"
            );
            $duplicate->execute(['key' => $key, 'member_id' => $member['id']]);
            $existing = $duplicate->fetch();
            if ($existing) {
                respond(['ok' => true, 'duplicate' => true, 'payment' => $existing]);
            }
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'member-data') {
    require_method('GET');
    $user = require_role('anggota');
    $pdo = smartlib_db();
    expire_pickup_deadlines($pdo);
    reconcile_booking_statuses($pdo);
    $profile = $pdo->prepare(
        'SELECT id, role, member_number, name, email, registered_at,status FROM users WHERE id = :id LIMIT 1'
    );
    $profile->execute(['id' => $user['id']]);
    $profileData = $profile->fetch();
    if (!$profileData) {
        unset($_SESSION['smartlib_user']);
        respond(['error' => 'Akun tidak ditemukan. Silakan masuk kembali.'], 401);
    }
    $loans = $pdo->prepare(
        "SELECT l.id, b.title, b.author, b.shelf_location AS rack, bc.barcode, l.status,
                COALESCE(l.picked_up_at, l.confirmed_at, l.requested_at) AS borrowed_at,
                l.pickup_deadline_at,l.due_at,l.returned_at,
                CASE WHEN l.status='diambil' AND l.due_at < CURDATE()
                     THEN DATEDIFF(CURDATE(),DATE(l.due_at)) ELSE COALESCE(f.days_late,0) END AS days_late,
                CASE WHEN l.status='diambil' AND l.due_at < CURDATE()
                     THEN DATEDIFF(CURDATE(),DATE(l.due_at))*CAST(COALESCE((SELECT setting_value FROM settings WHERE setting_key='fine_per_day'), '1000') AS UNSIGNED)
                     ELSE COALESCE(f.amount,0) END AS fine_amount
         FROM loan_requests l
         JOIN book_copies bc ON bc.id = l.book_copy_id
         JOIN books b ON b.id = bc.book_id
         LEFT JOIN fines f ON f.loan_id = l.id
         WHERE l.member_id = :member_id ORDER BY l.requested_at DESC"
    );
    $loans->execute(['member_id' => $user['id']]);
    $bookings = $pdo->prepare(
        'SELECT b.id, b.booking_code, s.name AS space_name, s.type, b.start_at, b.end_at,
                b.people_count, b.status
         FROM bookings b JOIN spaces s ON s.id = b.space_id
         WHERE b.member_id = :member_id ORDER BY b.start_at DESC LIMIT 100'
    );
    $bookings->execute(['member_id' => $user['id']]);
    $notifications = $pdo->prepare(
        'SELECT id, title, message, type, read_at, created_at
         FROM notifications WHERE user_id = :user_id ORDER BY created_at DESC, id DESC LIMIT 50'
    );
    $notifications->execute(['user_id' => $user['id']]);
    $fines = $pdo->prepare(
        "SELECT COALESCE(SUM(amount), 0) FROM fines f
         JOIN loan_requests l ON l.id = f.loan_id
         WHERE l.member_id = :member_id AND f.status = 'belum_lunas'"
    );
    $fines->execute(['member_id' => $user['id']]);
    $memberFineRows = $pdo->prepare(
        "SELECT f.id AS fine_id,l.id AS loan_id,b.title AS book_title,f.days_late,f.amount,f.status,
                f.calculated_at,f.paid_at,
                COALESCE((SELECT JSON_UNQUOTE(JSON_EXTRACT(a.details,'$.damage_amount')) FROM activity_logs a WHERE a.entity_type='loan_request' AND a.entity_id=l.id AND a.action='loan_returned' ORDER BY a.id DESC LIMIT 1),0) AS damage_amount
         FROM fines f JOIN loan_requests l ON l.id=f.loan_id
         JOIN book_copies bc ON bc.id=l.book_copy_id JOIN books b ON b.id=bc.book_id
         WHERE l.member_id=:member_id ORDER BY (f.status='belum_lunas') DESC, f.created_at DESC, f.id DESC LIMIT 100"
    );
    $memberFineRows->execute(['member_id' => $user['id']]);
    $memberPayments = $pdo->prepare(
        "SELECT p.id,p.fine_id,p.amount,p.method,p.status,p.reference_code,p.paid_at
         FROM payments p JOIN fines f ON f.id=p.fine_id JOIN loan_requests l ON l.id=f.loan_id
         WHERE l.member_id=:member_id ORDER BY p.paid_at DESC LIMIT 100"
    );
    $memberPayments->execute(['member_id' => $user['id']]);
    $favorites = $pdo->prepare(
        "SELECT b.id, b.title, b.author, b.publisher, b.isbn, b.publication_year AS year,
                b.pages, b.description, b.shelf_location AS rack, c.name AS category,
                CONCAT('https://covers.openlibrary.org/b/isbn/', REPLACE(b.isbn, '-', ''), '-M.jpg?default=false') AS cover_url,
                (SELECT COUNT(*) FROM book_copies bc WHERE bc.book_id=b.id AND bc.status='tersedia') AS stock,
                (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.book_id=b.id) AS average_rating,
                (SELECT COUNT(*) FROM reviews r WHERE r.book_id=b.id) AS review_count
         FROM favorites f JOIN books b ON b.id=f.book_id
         LEFT JOIN categories c ON c.id=b.category_id
         WHERE f.member_id=:member_id ORDER BY f.created_at DESC"
    );
    $favorites->execute(['member_id' => $user['id']]);
    $readingLogs = $pdo->prepare(
        'SELECT id, book_id, title_snapshot, reading_date, pages_read, reflection, status
         FROM reading_logs WHERE member_id=:member_id ORDER BY reading_date DESC, id DESC LIMIT 200'
    );
    $readingLogs->execute(['member_id' => $user['id']]);
    $spaces = $pdo->query(
        'SELECT id, name, type, capacity, location, description FROM spaces WHERE is_active=1 ORDER BY type, name'
    )->fetchAll();
    $events = $pdo->prepare(
        "SELECT e.id,e.slug,e.type,e.title,e.description,e.starts_at,e.location,e.capacity,e.status,
                (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id=e.id AND r.status='terdaftar') AS rsvp_count,
                (SELECT r.status FROM event_rsvps r WHERE r.event_id=e.id AND r.member_id=:member_id LIMIT 1) AS my_rsvp
         FROM library_events e WHERE e.status='aktif'
         ORDER BY CASE WHEN e.type='pengumuman' THEN 0 ELSE 1 END, e.starts_at"
    );
    $events->execute(['member_id' => $user['id']]);
    $suggestions = $pdo->prepare(
        "SELECT s.id,s.title,s.author,s.reason,s.status,s.created_at,u.name AS member_name,
                (SELECT COUNT(*) FROM suggestion_votes v WHERE v.suggestion_id=s.id) AS vote_count,
                EXISTS(SELECT 1 FROM suggestion_votes v WHERE v.suggestion_id=s.id AND v.member_id=:member_id) AS voted
         FROM community_suggestions s JOIN users u ON u.id=s.member_id
         ORDER BY s.created_at DESC LIMIT 50"
    );
    $suggestions->execute(['member_id' => $user['id']]);
    respond([
        'user' => $profileData,
        'loans' => $loans->fetchAll(),
        'bookings' => $bookings->fetchAll(),
        'notifications' => $notifications->fetchAll(),
        'unpaid_fine' => (float)$fines->fetchColumn(),
        'fines' => $memberFineRows->fetchAll(),
        'payments' => $memberPayments->fetchAll(),
        'favorites' => $favorites->fetchAll(),
        'reading_logs' => $readingLogs->fetchAll(),
        'spaces' => $spaces,
        'events' => $events->fetchAll(),
        'suggestions' => $suggestions->fetchAll(),
    ]);
}

if ($action === 'favorite-toggle') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    $saved = filter_var($payload['saved'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($bookId === false || $bookId < 1 || $saved === null) {
        respond(['error' => 'Buku atau status favorit tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $check = $pdo->prepare('SELECT id FROM books WHERE id=:id');
    $check->execute(['id' => $bookId]);
    if (!$check->fetchColumn()) {
        respond(['error' => 'Buku tidak ditemukan.'], 404);
    }
    if ($saved) {
        $statement = $pdo->prepare('INSERT IGNORE INTO favorites (member_id,book_id) VALUES (:member_id,:book_id)');
    } else {
        $statement = $pdo->prepare('DELETE FROM favorites WHERE member_id=:member_id AND book_id=:book_id');
    }
    $statement->execute(['member_id' => $member['id'], 'book_id' => $bookId]);
    respond(['ok' => true, 'saved' => $saved]);
}

if ($action === 'reading-log-create') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    $pages = filter_var($payload['pages_read'] ?? 0, FILTER_VALIDATE_INT);
    $date = trim((string)($payload['reading_date'] ?? ''));
    $reflection = trim((string)($payload['reflection'] ?? ''));
    $status = (string)($payload['status'] ?? 'sedang_dibaca');
    $validStatuses = ['sedang_dibaca', 'selesai', 'dijeda'];
    $readingDate = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
    $dateErrors = DateTimeImmutable::getLastErrors();
    if ($bookId === false || $bookId < 1 || $pages === false || $pages < 0 || $pages > 32767
        || $readingDate === false || $readingDate->format('Y-m-d') !== $date
        || $dateErrors !== false && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0)
        || $readingDate > new DateTimeImmutable('today')
        || !in_array($status, $validStatuses, true) || strlen($reflection) > 1000) {
        respond(['error' => 'Periksa buku, tanggal, jumlah halaman, status, dan catatan jurnal.'], 422);
    }
    $pdo = smartlib_db();
    $book = $pdo->prepare('SELECT title FROM books WHERE id=:id');
    $book->execute(['id' => $bookId]);
    $title = $book->fetchColumn();
    if ($title === false) {
        respond(['error' => 'Buku tidak ditemukan di katalog.'], 404);
    }
    $statement = $pdo->prepare(
        'INSERT INTO reading_logs (member_id,book_id,title_snapshot,reading_date,pages_read,reflection,status)
         VALUES (:member_id,:book_id,:title,:reading_date,:pages,:reflection,:status)'
    );
    $statement->execute([
        'member_id' => $member['id'],
        'book_id' => $bookId,
        'title' => $title,
        'reading_date' => $date,
        'pages' => $pages,
        'reflection' => $reflection !== '' ? $reflection : null,
        'status' => $status,
    ]);
    respond(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
}

if ($action === 'reading-log-delete') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $logId = filter_var($payload['id'] ?? null, FILTER_VALIDATE_INT);
    if ($logId === false || $logId < 1) {
        respond(['error' => 'Catatan jurnal tidak valid.'], 422);
    }
    $statement = smartlib_db()->prepare('DELETE FROM reading_logs WHERE id=:id AND member_id=:member_id');
    $statement->execute(['id' => $logId, 'member_id' => $member['id']]);
    if ($statement->rowCount() === 0) {
        respond(['error' => 'Catatan tidak ditemukan pada akunmu.'], 404);
    }
    respond(['ok' => true]);
}

if ($action === 'booking-availability') {
    require_method('GET'); require_role('anggota','pustakawan');
    $id=filter_var($_GET['space_id']??null,FILTER_VALIDATE_INT);
    $duration=filter_var($_GET['duration']??null,FILTER_VALIDATE_INT); $people=filter_var($_GET['people']??null,FILTER_VALIDATE_INT);
    $raw=(string)($_GET['date']??'').' '.(string)($_GET['time']??'');
    $start=DateTimeImmutable::createFromFormat('!Y-m-d H:i',$raw);
    if(!$id||!$duration||$duration<1||$duration>3||!$people||$people<1||!$start||$start->format('Y-m-d H:i')!==$raw||$start<=new DateTimeImmutable()) respond(['error'=>'Pilih jadwal mendatang dan jumlah orang yang valid.'],422);
    $end=$start->modify('+'.$duration.' hours'); $pdo=smartlib_db();
    $q=$pdo->prepare('SELECT capacity FROM spaces WHERE id=:id AND is_active=1');$q->execute(['id'=>$id]);$cap=$q->fetchColumn();
    if(!$cap||$people>(int)$cap)respond(['available'=>false,'message'=>'Kapasitas fasilitas tidak mencukupi.']);
    if(!library_interval_is_open($pdo,$start,$end))respond(['available'=>false,'message'=>'Jadwal berada di luar jam operasional.']);
    $q=$pdo->prepare("SELECT id FROM bookings WHERE space_id=:id AND status IN ('dikonfirmasi','check_in') AND start_at<:end_at AND end_at>:start_at AND NOT(status='dikonfirmasi' AND DATE_ADD(start_at,INTERVAL 15 MINUTE)<NOW()) LIMIT 1");
    $q->execute(['id'=>$id,'end_at'=>$end->format('Y-m-d H:i:s'),'start_at'=>$start->format('Y-m-d H:i:s')]);
    $available=!$q->fetchColumn();respond(['available'=>$available,'message'=>$available?'Slot tersedia untuk maksimal '.$cap.' orang. Validasi ulang saat konfirmasi.':'Slot sudah dipesan. Pilih jadwal lain.']);
}
if ($action === 'booking-create') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $spaceId = filter_var($payload['space_id'] ?? null, FILTER_VALIDATE_INT);
    $duration = filter_var($payload['duration'] ?? null, FILTER_VALIDATE_INT);
    $people = filter_var($payload['people'] ?? null, FILTER_VALIDATE_INT);
    $date = trim((string)($payload['date'] ?? ''));
    $time = trim((string)($payload['time'] ?? ''));
    if ($spaceId === false || $spaceId < 1 || $duration === false || $duration < 1 || $duration > 3
        || $people === false || $people < 1 || $people > 12
        || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
        || !preg_match('/^\d{2}:\d{2}$/', $time)) {
        respond(['error' => 'Lengkapi tempat, tanggal, jam, durasi, dan jumlah orang dengan benar.'], 422);
    }
    $startAt = DateTimeImmutable::createFromFormat('!Y-m-d H:i', $date . ' ' . $time);
    $dateErrors = DateTimeImmutable::getLastErrors();
    $hasDateErrors = $dateErrors !== false
        && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0);
    if ($startAt === false || $hasDateErrors || $startAt <= new DateTimeImmutable()) {
        respond(['error' => 'Tanggal dan jam booking harus valid serta belum berlalu.'], 422);
    }
    $endAt = $startAt->modify('+' . $duration . ' hours');
    $pdo = smartlib_db();
    if (!library_interval_is_open($pdo, $startAt, $endAt)) {
        respond(['error' => 'Waktu booking harus berada di dalam jam operasional pada hari yang dipilih.'], 422);
    }
    $startValue = $startAt->format('Y-m-d H:i:s');
    $endValue = $endAt->format('Y-m-d H:i:s');
    reconcile_booking_statuses($pdo);
    $pdo->beginTransaction();
    try {
        $spaceQuery = $pdo->prepare('SELECT id,capacity FROM spaces WHERE id=:id AND is_active=1 FOR UPDATE');
        $spaceQuery->execute(['id' => $spaceId]);
        $space = $spaceQuery->fetch();
        if (!$space || $people > (int)$space['capacity']) {
            $pdo->rollBack();
            respond(['error' => 'Tempat tidak tersedia atau kapasitasnya tidak mencukupi.'], 409);
        }
        $conflict = $pdo->prepare(
            "SELECT id FROM bookings
             WHERE space_id=:space_id AND status IN ('dikonfirmasi','check_in')
               AND start_at < :end_at AND end_at > :start_at
             LIMIT 1"
        );
        $conflict->execute(['space_id' => $spaceId, 'end_at' => $endValue, 'start_at' => $startValue]);
        if ($conflict->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Slot tersebut sudah dipesan. Pilih jam lain yang masih tersedia.'], 409);
        }
        $code = 'SL-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $insert = $pdo->prepare(
            "INSERT INTO bookings
             (booking_code,space_id,member_id,created_by,start_at,end_at,people_count,status)
             VALUES (:code,:space_id,:member_id,:created_by,:start_at,:end_at,:people,'dikonfirmasi')"
        );
        $insert->execute([
            'code' => $code, 'space_id' => $spaceId, 'member_id' => $member['id'],
            'created_by' => $member['id'], 'start_at' => $startValue, 'end_at' => $endValue,
            'people' => $people,
        ]);
        $bookingId = (int)$pdo->lastInsertId();
        record_activity($pdo, (int)$member['id'], 'booking_created', 'booking', $bookingId);
        $pdo->commit();
        respond(['ok' => true, 'booking_code' => $code]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'booking-checkin') {
    require_method('POST');
    require_csrf();
    $user = require_role('anggota', 'pustakawan');
    $payload = input_json();
    $bookingId = filter_var($payload['booking_id'] ?? null, FILTER_VALIDATE_INT);
    if ($bookingId === false || $bookingId < 1) {
        respond(['error' => 'Booking tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    reconcile_booking_statuses($pdo);
    $booking = $pdo->prepare(
        'SELECT id,member_id,status,start_at FROM bookings WHERE id=:id FOR UPDATE'
    );
    $pdo->beginTransaction();
    try {
        $booking->execute(['id' => $bookingId]);
        $row = $booking->fetch();
        if (!$row || $user['role'] === 'anggota' && (int)$row['member_id'] !== (int)$user['id']) {
            $pdo->rollBack();
            respond(['error' => 'Booking tidak ditemukan pada akunmu.'], 404);
        }
        $noShowMinutes = max(0, min(1440, (int)setting_value($pdo, 'booking_no_show_minutes', '15')));
        $startAt = new DateTimeImmutable($row['start_at']);
        $now = new DateTimeImmutable();
        if ($row['status'] !== 'dikonfirmasi'
            || $now < $startAt
            || $now > $startAt->modify('+' . $noShowMinutes . ' minutes')) {
            $pdo->rollBack();
            respond(['error' => 'Check-in hanya dapat dilakukan sejak waktu mulai hingga batas toleransi yang berlaku.'], 409);
        }
        $update = $pdo->prepare(
            "UPDATE bookings SET status='check_in',checked_in_at=NOW() WHERE id=:id AND status='dikonfirmasi'"
        );
        $update->execute(['id' => $bookingId]);
        if ($update->rowCount() !== 1) {
            $pdo->rollBack();
            respond(['error' => 'Status booking sudah berubah. Muat ulang data.'], 409);
        }
        record_activity($pdo, (int)$user['id'], 'booking_checked_in', 'booking', $bookingId);
        $pdo->commit();
        respond(['ok' => true, 'status' => 'check_in']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if (in_array($action, ['booking-extend','booking-checkout','booking-reschedule'], true)) {
    require_method('POST'); require_csrf();
    $user = require_role('anggota','pustakawan');
    $payload = input_json();
    $id = filter_var($payload['booking_id'] ?? null, FILTER_VALIDATE_INT);
    if ($id === false || $id < 1) respond(['error'=>'Booking tidak valid.'],422);
    $pdo = smartlib_db(); reconcile_booking_statuses($pdo);
    $pdo->beginTransaction();
    try {
        // All create/extend operations serialize on the space row.
        $lookup=$pdo->prepare('SELECT space_id FROM bookings WHERE id=:id'); $lookup->execute(['id'=>$id]); $spaceId=$lookup->fetchColumn();
        if (!$spaceId) { $pdo->rollBack(); respond(['error'=>'Booking tidak ditemukan.'],404); }
        $lock=$pdo->prepare('SELECT id,is_active FROM spaces WHERE id=:id FOR UPDATE'); $lock->execute(['id'=>$spaceId]); $space=$lock->fetch();
        $q=$pdo->prepare('SELECT * FROM bookings WHERE id=:id FOR UPDATE'); $q->execute(['id'=>$id]); $row=$q->fetch();
        if (!$row || ($user['role']==='anggota' && (int)$row['member_id']!==(int)$user['id'])) { $pdo->rollBack(); respond(['error'=>'Booking tidak ditemukan pada akunmu.'],404); }
        $now=new DateTimeImmutable(); $start=new DateTimeImmutable($row['start_at']); $end=new DateTimeImmutable($row['end_at']);
        if ($action==='booking-checkout') {
            if ($row['status']!=='check_in' || $now<$start || $now>=$end) { $pdo->rollBack(); respond(['error'=>'Hanya booking yang sedang digunakan dapat diselesaikan lebih awal.'],409); }
            // Preserve originally reserved end_at; status selesai releases the slot. Actual end recorded in audit.
            $pdo->prepare("UPDATE bookings SET status='selesai' WHERE id=:id")->execute(['id'=>$id]);
            record_activity($pdo,(int)$user['id'],'booking_checked_out','booking',(int)$id,['actual_end_at'=>$now->format('Y-m-d H:i:s'),'reserved_end_at'=>$row['end_at']]);
            $pdo->commit(); respond(['ok'=>true,'status'=>'selesai']);
        }
        if (!$space || !(int)$space['is_active'] || !(($row['status']==='dikonfirmasi' && $now<$start) || ($row['status']==='check_in' && $now<$end))) { $pdo->rollBack(); respond(['error'=>'Status atau waktu booking tidak memungkinkan penambahan durasi.'],409); }
        if ((string)($payload['expected_end_at']??'')!==$row['end_at']) { $pdo->rollBack(); respond(['error'=>'Jadwal sudah berubah. Muat ulang sebelum menambah durasi.'],409); }
        if ($action==='booking-reschedule') {
            if ($row['status']!=='dikonfirmasi' || $now >= $start) { $pdo->rollBack(); respond(['error'=>'Ubah jadwal hanya sebelum waktu mulai.'],409); }
            $raw=trim((string)($payload['start_at']??''));
            $newStart=DateTimeImmutable::createFromFormat('!Y-m-d H:i',$raw);
            if (!$newStart || $newStart->format('Y-m-d H:i')!==$raw || $newStart<=$now) { $pdo->rollBack(); respond(['error'=>'Jadwal baru tidak valid atau sudah lewat.'],422); }
            $seconds=$end->getTimestamp()-$start->getTimestamp();
            $newEnd=$newStart->modify('+'.$seconds.' seconds');
            if (!library_interval_is_open($pdo,$newStart,$newEnd)) { $pdo->rollBack(); respond(['error'=>'Jadwal baru di luar jam operasional.'],409); }
            $conflict=$pdo->prepare("SELECT id FROM bookings WHERE space_id=:space_id AND id<>:id AND status IN ('dikonfirmasi','check_in') AND start_at < :end_at AND end_at > :start_at LIMIT 1 FOR UPDATE");
            $conflict->execute(['space_id'=>$spaceId,'id'=>$id,'start_at'=>$newStart->format('Y-m-d H:i:s'),'end_at'=>$newEnd->format('Y-m-d H:i:s')]);
            if($conflict->fetchColumn()){ $pdo->rollBack(); respond(['error'=>'Slot baru bentrok. Jadwal lama tetap berlaku.'],409); }
            $pdo->prepare('UPDATE bookings SET start_at=:start_at,end_at=:end_at WHERE id=:id')->execute(['start_at'=>$newStart->format('Y-m-d H:i:s'),'end_at'=>$newEnd->format('Y-m-d H:i:s'),'id'=>$id]);
            record_activity($pdo,(int)$user['id'],'booking_rescheduled','booking',(int)$id,['old_start_at'=>$row['start_at'],'old_end_at'=>$row['end_at'],'new_start_at'=>$newStart->format('Y-m-d H:i:s'),'new_end_at'=>$newEnd->format('Y-m-d H:i:s')]);
            $pdo->commit(); respond(['ok'=>true,'start_at'=>$newStart->format('Y-m-d H:i:s'),'end_at'=>$newEnd->format('Y-m-d H:i:s')]);
        }
        $newEnd=$end->modify('+1 hour');
        if ($newEnd>$start->modify('+3 hours') || !library_interval_is_open($pdo,$start,$newEnd)) { $pdo->rollBack(); respond(['error'=>'Durasi maksimal 3 jam dan tidak boleh melewati jam operasional.'],409); }
        $conflict=$pdo->prepare("SELECT id FROM bookings WHERE space_id=:space_id AND id<>:id AND status IN ('dikonfirmasi','check_in') AND start_at < :new_end AND end_at > :old_end LIMIT 1 FOR UPDATE");
        $conflict->execute(['space_id'=>$spaceId,'id'=>$id,'new_end'=>$newEnd->format('Y-m-d H:i:s'),'old_end'=>$row['end_at']]);
        if ($conflict->fetchColumn()) { $pdo->rollBack(); respond(['error'=>'Slot berikutnya sudah dipesan. Jadwal lama tetap berlaku.'],409); }
        $pdo->prepare('UPDATE bookings SET end_at=:end_at WHERE id=:id')->execute(['end_at'=>$newEnd->format('Y-m-d H:i:s'),'id'=>$id]);
        record_activity($pdo,(int)$user['id'],'booking_extended','booking',(int)$id,['old_end_at'=>$row['end_at'],'new_end_at'=>$newEnd->format('Y-m-d H:i:s')]);
        $pdo->commit(); respond(['ok'=>true,'end_at'=>$newEnd->format('Y-m-d H:i:s')]);
    } catch (Throwable $error) { if($pdo->inTransaction())$pdo->rollBack(); throw $error; }
}

if ($action === 'booking-cancel') {
    require_method('POST');
    require_csrf();
    $user = require_role('anggota', 'pustakawan');
    $payload = input_json();
    $bookingId = filter_var($payload['booking_id'] ?? null, FILTER_VALIDATE_INT);
    if ($bookingId === false || $bookingId < 1) {
        respond(['error' => 'Booking tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare('SELECT id,member_id,status,start_at FROM bookings WHERE id=:id FOR UPDATE');
        $query->execute(['id' => $bookingId]);
        $row = $query->fetch();
        if (!$row || $user['role'] === 'anggota' && (int)$row['member_id'] !== (int)$user['id']) {
            $pdo->rollBack();
            respond(['error' => 'Booking tidak ditemukan pada akunmu.'], 404);
        }
        if ($row['status'] !== 'dikonfirmasi' || new DateTimeImmutable($row['start_at']) <= new DateTimeImmutable()) {
            $pdo->rollBack();
            respond(['error' => 'Booking hanya dapat dibatalkan sebelum waktu mulai.'], 409);
        }
        $update = $pdo->prepare(
            "UPDATE bookings SET status='dibatalkan',cancelled_at=NOW() WHERE id=:id AND status='dikonfirmasi'"
        );
        $update->execute(['id' => $bookingId]);
        record_activity($pdo, (int)$user['id'], 'booking_cancelled', 'booking', $bookingId);
        $pdo->commit();
        respond(['ok' => true, 'status' => 'dibatalkan']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'event-rsvp') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $eventId = filter_var($payload['event_id'] ?? null, FILTER_VALIDATE_INT);
    $registered = filter_var($payload['registered'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($eventId === false || $eventId < 1 || $registered === null) {
        respond(['error' => 'Acara atau status pendaftaran tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $eventQuery = $pdo->prepare(
            "SELECT id,capacity,status FROM library_events WHERE id=:id AND type IN ('acara','diskusi') FOR UPDATE"
        );
        $eventQuery->execute(['id' => $eventId]);
        $event = $eventQuery->fetch();
        if (!$event || $event['status'] !== 'aktif') {
            $pdo->rollBack();
            respond(['error' => 'Acara tidak ditemukan atau sudah tidak aktif.'], 404);
        }
        if ($registered) {
            $existing = $pdo->prepare(
                "SELECT id FROM event_rsvps WHERE event_id=:event_id AND member_id=:member_id AND status='terdaftar'"
            );
            $existing->execute(['event_id' => $eventId, 'member_id' => $member['id']]);
            if (!$existing->fetchColumn()) {
                if ($event['capacity'] !== null) {
                    $count = $pdo->prepare(
                        "SELECT COUNT(*) FROM event_rsvps WHERE event_id=:event_id AND status='terdaftar'"
                    );
                    $count->execute(['event_id' => $eventId]);
                    if ((int)$count->fetchColumn() >= (int)$event['capacity']) {
                        $pdo->rollBack();
                        respond(['error' => 'Acara sudah mencapai kapasitas peserta.'], 409);
                    }
                }
                $save = $pdo->prepare(
                    "INSERT INTO event_rsvps (event_id,member_id,status)
                     VALUES (:event_id,:member_id,'terdaftar')
                     ON DUPLICATE KEY UPDATE status='terdaftar'"
                );
                $save->execute(['event_id' => $eventId, 'member_id' => $member['id']]);
                record_activity($pdo, (int)$member['id'], 'member_event_registered', 'event', (int)$eventId);
            }
        } else {
            $cancel = $pdo->prepare(
                "UPDATE event_rsvps SET status='dibatalkan'
                 WHERE event_id=:event_id AND member_id=:member_id AND status='terdaftar'"
            );
            $cancel->execute(['event_id' => $eventId, 'member_id' => $member['id']]);
            if ($cancel->rowCount() > 0) {
                record_activity($pdo, (int)$member['id'], 'member_event_cancelled', 'event', (int)$eventId);
            }
        }
        $pdo->commit();
        respond(['ok' => true, 'registered' => $registered]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'community-suggestion') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $title = trim((string)($payload['title'] ?? ''));
    $author = trim((string)($payload['author'] ?? ''));
    $reason = trim((string)($payload['reason'] ?? ''));
    if ($title === '' || strlen($title) > 200 || $author === '' || strlen($author) > 160
        || $reason === '' || strlen($reason) > 1000) {
        respond(['error' => 'Isi judul, penulis, dan alasan usulan (maksimal 1.000 karakter).'], 422);
    }
    $pdo = smartlib_db();
    $statement = $pdo->prepare(
        "INSERT INTO community_suggestions (member_id,title,author,reason)
         VALUES (:member_id,:title,:author,:reason)"
    );
    $pdo->beginTransaction();
    try {
        $statement->execute(['member_id' => $member['id'], 'title' => $title, 'author' => $author, 'reason' => $reason]);
        $suggestionId = (int)$pdo->lastInsertId();
        record_activity($pdo, (int)$member['id'], 'member_suggestion_created', 'community_suggestion', $suggestionId);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
    respond(['ok' => true]);
}

if ($action === 'suggestion-vote') {
    require_method('POST');
    require_csrf();
    $member = require_role('anggota');
    $payload = input_json();
    $suggestionId = filter_var($payload['suggestion_id'] ?? null, FILTER_VALIDATE_INT);
    $voted = filter_var($payload['voted'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($suggestionId === false || $suggestionId < 1 || $voted === null) {
        respond(['error' => 'Usulan atau status dukungan tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $check = $pdo->prepare('SELECT id FROM community_suggestions WHERE id=:id');
    $check->execute(['id' => $suggestionId]);
    if (!$check->fetchColumn()) {
        respond(['error' => 'Usulan tidak ditemukan.'], 404);
    }
    if ($voted) {
        $statement = $pdo->prepare('INSERT IGNORE INTO suggestion_votes (suggestion_id,member_id) VALUES (:suggestion_id,:member_id)');
    } else {
        $statement = $pdo->prepare('DELETE FROM suggestion_votes WHERE suggestion_id=:suggestion_id AND member_id=:member_id');
    }
    $statement->execute(['suggestion_id' => $suggestionId, 'member_id' => $member['id']]);
    respond(['ok' => true, 'voted' => $voted]);
}

if ($action === 'procurement-create') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $title = trim((string)($payload['title'] ?? ''));
    $author = trim((string)($payload['author'] ?? ''));
    $publisher = trim((string)($payload['publisher'] ?? ''));
    $isbn = strtoupper(preg_replace('/[\s-]+/', '', (string)($payload['isbn'] ?? '')) ?? '');
    $categoryId = filter_var($payload['category_id'] ?? null, FILTER_VALIDATE_INT);
    $yearInput = trim((string)($payload['publication_year'] ?? ''));
    $year = $yearInput === '' ? null : filter_var($yearInput, FILTER_VALIDATE_INT);
    $shelf = trim((string)($payload['shelf_location'] ?? ''));
    $quantity = filter_var($payload['quantity'] ?? null, FILTER_VALIDATE_INT);
    $price = filter_var($payload['unit_price'] ?? null, FILTER_VALIDATE_FLOAT);
    $reason = trim((string)($payload['reason'] ?? ''));
    if (!preg_match('/^(?:\d{9}[\dX]|\d{13})$/', $isbn)) respond(['error'=>'ISBN wajib terdiri dari 10 atau 13 karakter yang valid.'],422);
    if ($price===false || $price<1 || floor((float)$price)!==(float)$price) respond(['error'=>'Harga per buku harus berupa rupiah bulat, minimal Rp1.'],422);
    if ($title === '' || strlen($title) > 240 || $author === '' || strlen($author) > 180
        || strlen($publisher) > 180 || !preg_match('/^(?:\d{9}[\dX]|\d{13})$/', $isbn)
        || $categoryId === false || $categoryId < 1
        || ($yearInput !== '' && ($year === false || $year < 1000 || $year > (int)date('Y') + 1))
        || strlen($shelf) > 60 || $quantity === false || $quantity < 1 || $quantity > 500
        || $price === false || $price < 0 || $price > 999999999
        || $reason === '' || strlen($reason) > 5000) {
        respond(['error' => 'Periksa judul, penulis, ISBN, kategori, jumlah, harga, dan alasan usulan.'], 422);
    }

    $sum=0; for($i=0;$i<strlen($isbn);$i++){ $digit=$isbn[$i]==='X'?10:(int)$isbn[$i]; $sum+=$digit*(strlen($isbn)===13?($i%2?3:1):(10-$i)); }
    if($sum % (strlen($isbn)===13?10:11)!==0) respond(['error'=>'Checksum ISBN tidak valid. Periksa nomor pada buku.'],422);
    $pdo = smartlib_db();
    $category = $pdo->prepare('SELECT id FROM categories WHERE id=:id');
    $category->execute(['id' => $categoryId]);
    if (!$category->fetchColumn()) {
        respond(['error' => 'Kategori buku tidak ditemukan.'], 422);
    }
    $insert = $pdo->prepare(
        "INSERT INTO procurement_requests
         (proposed_by,title,author,publisher,isbn,category_id,publication_year,shelf_location,quantity,unit_price,reason,status)
         VALUES (:proposed_by,:title,:author,:publisher,:isbn,:category_id,:publication_year,:shelf_location,
                 :quantity,:unit_price,:reason,'menunggu')"
    );
    $insert->execute([
        'proposed_by' => $staff['id'],
        'title' => $title,
        'author' => $author,
        'publisher' => $publisher !== '' ? $publisher : null,
        'isbn' => $isbn,
        'category_id' => $categoryId,
        'publication_year' => $year,
        'shelf_location' => $shelf !== '' ? $shelf : null,
        'quantity' => $quantity,
        'unit_price' => $price,
        'reason' => $reason,
    ]);
    $requestId = (int)$pdo->lastInsertId();
    record_activity($pdo, (int)$staff['id'], 'procurement_requested', 'procurement_request', $requestId, [
        'isbn' => $isbn,
        'quantity' => $quantity,
    ]);
    respond(['ok' => true, 'id' => $requestId, 'status' => 'menunggu']);
}

if ($action === 'procurement-decide') {
    require_method('POST');
    require_csrf();
    $manager = require_role('manajemen');
    $payload = input_json();
    $requestId = filter_var($payload['request_id'] ?? null, FILTER_VALIDATE_INT);
    $decision = (string)($payload['decision'] ?? '');
    $reason = trim((string)($payload['reason'] ?? ''));
    if ($requestId === false || $requestId < 1 || !in_array($decision, ['approve', 'reject'], true)
        || $reason === '' || strlen($reason) > 5000) {
        respond(['error' => 'Keputusan, ID usulan, dan alasan wajib diisi dengan benar.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare('SELECT id,status FROM procurement_requests WHERE id=:id FOR UPDATE');
        $query->execute(['id' => $requestId]);
        $request = $query->fetch();
        if (!$request) {
            $pdo->rollBack();
            respond(['error' => 'Usulan pengadaan tidak ditemukan.'], 404);
        }
        if ($request['status'] !== 'menunggu') {
            $pdo->rollBack();
            respond(['error' => 'Usulan ini sudah diputuskan. Muat ulang data.'], 409);
        }
        $status = $decision === 'approve' ? 'disetujui' : 'ditolak';
        $pdo->prepare(
            'UPDATE procurement_requests
             SET status=:status,decision_reason=:reason,decided_by=:actor,decided_at=NOW()
             WHERE id=:id AND status=\'menunggu\''
        )->execute(['status' => $status, 'reason' => $reason, 'actor' => $manager['id'], 'id' => $requestId]);
        record_activity($pdo, (int)$manager['id'], 'procurement_decided', 'procurement_request', (int)$requestId, [
            'status' => $status,
            'reason' => $reason,
        ]);
        $pdo->commit();
        respond(['ok' => true, 'status' => $status]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'procurement-acquire') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $requestId = filter_var($payload['request_id'] ?? null, FILTER_VALIDATE_INT);
    if ($requestId === false || $requestId < 1) {
        respond(['error' => 'ID usulan pengadaan tidak valid.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare(
            'SELECT id,title,author,publisher,isbn,category_id,publication_year,shelf_location,quantity,unit_price,status
             FROM procurement_requests WHERE id=:id FOR UPDATE'
        );
        $query->execute(['id' => $requestId]);
        $request = $query->fetch();
        if (!$request) {
            $pdo->rollBack();
            respond(['error' => 'Usulan pengadaan tidak ditemukan.'], 404);
        }
        if ($request['status'] !== 'disetujui') {
            $pdo->rollBack();
            respond(['error' => 'Hanya usulan yang disetujui dan belum diadakan yang dapat diproses.'], 409);
        }

        $bookQuery = $pdo->prepare('SELECT id FROM books WHERE isbn=:isbn FOR UPDATE');
        $bookQuery->execute(['isbn' => $request['isbn']]);
        $bookId = $bookQuery->fetchColumn();
        if (!$bookId) {
            $pdo->prepare(
                'INSERT INTO books (category_id,title,author,publisher,isbn,publication_year,shelf_location,created_by)
                 VALUES (:category_id,:title,:author,:publisher,:isbn,:publication_year,:shelf_location,:created_by)'
            )->execute([
                'category_id' => $request['category_id'],
                'title' => $request['title'],
                'author' => $request['author'],
                'publisher' => $request['publisher'],
                'isbn' => $request['isbn'],
                'publication_year' => $request['publication_year'],
                'shelf_location' => $request['shelf_location'],
                'created_by' => $staff['id'],
            ]);
            $bookId = (int)$pdo->lastInsertId();
        }

        $pdo->prepare(
            'INSERT INTO procurement_items (procurement_request_id,book_id,quantity,unit_price)
             VALUES (:request_id,:book_id,:quantity,:unit_price)'
        )->execute([
            'request_id' => $requestId,
            'book_id' => $bookId,
            'quantity' => $request['quantity'],
            'unit_price' => $request['unit_price'],
        ]);
        $itemId = (int)$pdo->lastInsertId();
        $copyInsert = $pdo->prepare(
            "INSERT INTO book_copies (book_id,barcode,status,acquired_at,procurement_item_id)
             VALUES (:book_id,:barcode,'tersedia',CURDATE(),:item_id)"
        );
        for ($copyNumber = 0; $copyNumber < (int)$request['quantity']; $copyNumber++) {
            $copyInsert->execute([
                'book_id' => $bookId,
                'barcode' => 'SL-PROC-' . $requestId . '-' . strtoupper(bin2hex(random_bytes(5))),
                'item_id' => $itemId,
            ]);
        }
        $pdo->prepare(
            "UPDATE procurement_requests
             SET status='sudah_diadakan',acquired_by=:actor,acquired_at=NOW()
             WHERE id=:id AND status='disetujui'"
        )->execute(['actor' => $staff['id'], 'id' => $requestId]);
        record_activity($pdo, (int)$staff['id'], 'procurement_acquired', 'procurement_request', (int)$requestId, [
            'book_id' => (int)$bookId,
            'procurement_item_id' => $itemId,
            'copy_count' => (int)$request['quantity'],
        ]);
        $pdo->commit();
        respond(['ok' => true, 'status' => 'sudah_diadakan', 'book_id' => (int)$bookId, 'copies_added' => (int)$request['quantity']]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if (($error->errorInfo[0] ?? null) === '23000') {
            respond(['error' => 'ISBN atau data inventaris sudah berubah. Muat ulang usulan dan coba lagi.'], 409);
        }
        throw $error;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'settings-save') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $keys = ['weekday_open', 'weekday_close', 'weekend_open', 'weekend_close'];
    $values = [];
    foreach ($keys as $key) {
        $value = trim((string)($payload[$key] ?? ''));
        if (!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $value)) {
            respond(['error' => 'Semua jam operasional harus menggunakan format HH:MM yang valid.'], 422);
        }
        $values[$key] = $value;
    }
    if ($values['weekday_open'] >= $values['weekday_close']
        || $values['weekend_open'] >= $values['weekend_close']) {
        respond(['error' => 'Jam buka harus lebih awal daripada jam tutup.'], 422);
    }
    $pdo = smartlib_db();
    $pdo->beginTransaction();
    try {
        $save = $pdo->prepare(
            'INSERT INTO settings (setting_key,setting_value,description,updated_by)
             VALUES (:setting_key,:setting_value,:description,:updated_by)
             ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),
               description=VALUES(description),updated_by=VALUES(updated_by)'
        );
        foreach ($values as $key => $value) {
            $save->execute([
                'setting_key' => $key,
                'setting_value' => $value,
                'description' => $key,
                'updated_by' => $staff['id'],
            ]);
        }
        record_activity($pdo, (int)$staff['id'], 'operating_hours_updated', 'settings', null, $values);
        $pdo->commit();
        respond(['ok' => true, 'settings' => $values]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'staff-data') {
    require_method('GET');
    require_role('pustakawan');
    $pdo = smartlib_db();
    expire_pickup_deadlines($pdo);
    reconcile_booking_statuses($pdo);
    $stats = $pdo->query(
        "SELECT
           (SELECT COUNT(*) FROM book_copies) AS total_copies,
           (SELECT COUNT(*) FROM book_copies WHERE status = 'tersedia') AS available_copies,
           (SELECT COUNT(*) FROM book_copies WHERE status = 'dipinjam') AS borrowed_copies,
           (SELECT COUNT(*) FROM loan_requests WHERE status = 'diajukan') AS pending_loans,
           (SELECT COUNT(*) FROM loan_requests WHERE status = 'dikembalikan' AND DATE(returned_at) = CURDATE()) AS returns_today,
           (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE status = 'belum_lunas') AS unpaid_fines,
           (SELECT COUNT(*) FROM bookings WHERE DATE(start_at) = CURDATE() AND status = 'dikonfirmasi') AS bookings_today,
           (SELECT COALESCE(SUM(amount),0) FROM payments WHERE DATE(paid_at)=CURDATE() AND status IN ('tercatat','simulasi_berhasil')) AS paid_today,
           (SELECT COALESCE(SUM(amount),0) FROM payments WHERE DATE(paid_at)=CURDATE() AND method='tunai' AND status='tercatat') AS cash_paid_today,
           (SELECT COALESCE(SUM(amount),0) FROM payments WHERE DATE(paid_at)=CURDATE() AND method IN ('qris_sandbox','transfer_sandbox') AND status='simulasi_berhasil') AS sandbox_paid_today"
    )->fetch();
    $members = $pdo->query(
        "SELECT u.id, u.name, u.member_number, u.email, u.status, u.registered_at,
                (SELECT COUNT(*) FROM loan_requests l WHERE l.member_id = u.id AND l.status IN ('diajukan','dikonfirmasi','diambil')) AS active_loans,
                (SELECT COALESCE(SUM(f.amount), 0) FROM fines f JOIN loan_requests l ON l.id = f.loan_id WHERE l.member_id = u.id AND f.status = 'belum_lunas') AS unpaid_fine
         FROM users u WHERE u.role = 'anggota' ORDER BY u.name LIMIT 500"
    )->fetchAll();
    $proposals = $pdo->query(
        "SELECT id, title, author, publisher, isbn, category_id, publication_year, shelf_location,
                quantity, unit_price, reason, status, decision_reason
         FROM procurement_requests ORDER BY created_at DESC LIMIT 200"
    )->fetchAll();
    $categories = $pdo->query('SELECT id,name FROM categories ORDER BY name')->fetchAll();
    $settings = $pdo->query('SELECT setting_key,setting_value FROM settings')->fetchAll(PDO::FETCH_KEY_PAIR);
    $categoryStock = $pdo->query(
        "SELECT c.name AS label,COUNT(CASE WHEN bc.status='tersedia' THEN 1 END) AS value
         FROM categories c LEFT JOIN books b ON b.category_id=c.id
         LEFT JOIN book_copies bc ON bc.book_id=b.id
         GROUP BY c.id,c.name ORDER BY value DESC,c.name LIMIT 8"
    )->fetchAll();
    $requests = $pdo->query(
        "SELECT l.id AS loan_id,l.member_id,u.name AS member_name,u.member_number,b.title AS book_title,
                bc.barcode,b.shelf_location AS rack,l.requested_at,l.confirmed_at,l.pickup_deadline_at,
                l.status,l.channel,l.rejection_reason
         FROM loan_requests l
         JOIN users u ON u.id = l.member_id
         JOIN book_copies bc ON bc.id = l.book_copy_id
         JOIN books b ON b.id = bc.book_id
         WHERE l.status IN ('diajukan','dikonfirmasi')
         ORDER BY l.requested_at ASC LIMIT 20"
    )->fetchAll();
    $activeLoans = $pdo->query(
        "SELECT l.id AS loan_id,l.member_id,u.name AS member_name,u.member_number,b.title AS book_title,
                bc.barcode,b.shelf_location AS rack,l.picked_up_at,l.due_at,
                (SELECT JSON_UNQUOTE(JSON_EXTRACT(a.details,'$.initial_condition')) FROM activity_logs a WHERE a.entity_type='loan_request' AND a.entity_id=l.id AND a.action IN ('loan_picked_up','walk_in_loan_handed_over') ORDER BY a.id DESC LIMIT 1) AS initial_condition,
                (SELECT JSON_UNQUOTE(JSON_EXTRACT(a.details,'$.condition_note')) FROM activity_logs a WHERE a.entity_type='loan_request' AND a.entity_id=l.id AND a.action IN ('loan_picked_up','walk_in_loan_handed_over') ORDER BY a.id DESC LIMIT 1) AS condition_note,
                GREATEST(0,DATEDIFF(CURDATE(),DATE(l.due_at))) AS days_late,
                GREATEST(0,DATEDIFF(CURDATE(),DATE(l.due_at)))*CAST(COALESCE((SELECT setting_value FROM settings WHERE setting_key='fine_per_day'),'1000') AS UNSIGNED) AS estimated_fine
         FROM loan_requests l
         JOIN users u ON u.id=l.member_id
         JOIN book_copies bc ON bc.id=l.book_copy_id
         JOIN books b ON b.id=bc.book_id
         WHERE l.status='diambil'
         ORDER BY l.due_at ASC LIMIT 200"
    )->fetchAll();
    $staffFines = $pdo->query(
        "SELECT f.id AS fine_id,l.id AS loan_id,m.name AS member_name,m.member_number,b.title AS book_title,
                bc.barcode,f.days_late,f.amount,f.status,f.created_at,f.paid_at,
                COALESCE((SELECT JSON_UNQUOTE(JSON_EXTRACT(a.details,'$.damage_amount')) FROM activity_logs a WHERE a.entity_type='loan_request' AND a.entity_id=l.id AND a.action='loan_returned' ORDER BY a.id DESC LIMIT 1),0) AS damage_amount
         FROM fines f JOIN loan_requests l ON l.id=f.loan_id
         JOIN users m ON m.id=l.member_id JOIN book_copies bc ON bc.id=l.book_copy_id
         JOIN books b ON b.id=bc.book_id ORDER BY f.created_at DESC LIMIT 300"
    )->fetchAll();
    $walkinLoans = $pdo->query(
        "SELECT l.id, m.name AS member_name, m.member_number, b.title AS book_title,
                l.status, l.requested_at
         FROM loan_requests l
         JOIN users m ON m.id = l.member_id
         JOIN users creator ON creator.id = l.requested_by AND creator.role = 'pustakawan'
         JOIN book_copies bc ON bc.id = l.book_copy_id
         JOIN books b ON b.id = bc.book_id
         ORDER BY l.requested_at DESC LIMIT 50"
    )->fetchAll();
    $walkinBookings = $pdo->query(
        "SELECT b.booking_code, m.name AS member_name, m.member_number, s.name AS space_name,
                b.start_at, b.end_at, b.status
         FROM bookings b
         JOIN users m ON m.id = b.member_id
         JOIN users creator ON creator.id = b.created_by AND creator.role = 'pustakawan'
         JOIN spaces s ON s.id = b.space_id
         ORDER BY b.created_at DESC LIMIT 50"
    )->fetchAll();
    $staffBookings = $pdo->query(
        "SELECT b.id,b.booking_code,b.member_id,m.name AS member_name,m.member_number,
                s.name AS space_name,s.type,b.start_at,b.end_at,b.people_count,b.status
         FROM bookings b
         JOIN users m ON m.id=b.member_id
         JOIN spaces s ON s.id=b.space_id
         ORDER BY b.start_at DESC LIMIT 500"
    )->fetchAll();
    $spaces = $pdo->query(
        'SELECT id, name, type, capacity, location FROM spaces WHERE is_active = 1 ORDER BY name'
    )->fetchAll();
    $communityEvents = $pdo->query(
        "SELECT e.id,e.type,e.title,e.description,e.starts_at,e.location,e.capacity,e.status,e.created_at,
                (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id=e.id AND r.status='terdaftar') AS rsvp_count
         FROM library_events e ORDER BY e.starts_at DESC,e.created_at DESC LIMIT 200"
    )->fetchAll();
    $communitySuggestions = $pdo->query(
        "SELECT s.id,s.title,s.author,s.reason,s.status,s.created_at,u.name AS member_name,
                (SELECT COUNT(*) FROM suggestion_votes v WHERE v.suggestion_id=s.id) AS vote_count
         FROM community_suggestions s JOIN users u ON u.id=s.member_id
         ORDER BY FIELD(s.status,'baru','dipertimbangkan','diterima','ditolak'),s.created_at DESC LIMIT 200"
    )->fetchAll();
    respond([
        'stats' => $stats,
        'members' => $members,
        'proposals' => $proposals,
        'categories' => $categories,
        'settings' => $settings,
        'category_stock' => $categoryStock,
        'requests' => $requests,
        'active_loans' => $activeLoans,
        'available_copies' => $pdo->query("SELECT bc.id,bc.book_id,bc.barcode FROM book_copies bc JOIN books b ON b.id=bc.book_id WHERE bc.status='tersedia' AND b.archived_at IS NULL ORDER BY bc.book_id,bc.barcode")->fetchAll(),
        'fines' => $staffFines,
        'walkin_loans' => $walkinLoans,
        'walkin_bookings' => $walkinBookings,
        'bookings' => $staffBookings,
        'spaces' => $spaces,
        'community_events' => $communityEvents,
        'community_suggestions' => $communitySuggestions,
    ]);
}

if ($action === 'staff-event-create') {
    require_method('POST');
    require_csrf();
    require_role('pustakawan');
    $payload = input_json();
    $title = trim((string)($payload['title'] ?? ''));
    $description = trim((string)($payload['description'] ?? ''));
    $type = (string)($payload['type'] ?? '');
    $location = trim((string)($payload['location'] ?? ''));
    $startsAtInput = trim((string)($payload['starts_at'] ?? ''));
    $capacityInput = trim((string)($payload['capacity'] ?? ''));
    if ($title === '' || strlen($title) > 200 || $description === '' || strlen($description) > 5000
        || !in_array($type, ['acara', 'diskusi', 'pengumuman'], true) || strlen($location) > 160) {
        respond(['error' => 'Periksa judul, jenis, deskripsi, dan lokasi.'], 422);
    }
    $startsAt = null;
    if ($startsAtInput !== '') {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $startsAtInput);
        $dateErrors = DateTimeImmutable::getLastErrors();
        if ($date === false || $date->format('Y-m-d\TH:i') !== $startsAtInput
            || $dateErrors !== false && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0)
            || $date <= new DateTimeImmutable()) {
            respond(['error' => 'Tanggal acara harus valid dan belum berlalu.'], 422);
        }
        $startsAt = $date->format('Y-m-d H:i:s');
    } elseif ($type !== 'pengumuman') {
        respond(['error' => 'Acara dan diskusi wajib memiliki tanggal dan waktu.'], 422);
    }
    $capacity = null;
    if ($capacityInput !== '') {
        $capacity = filter_var($capacityInput, FILTER_VALIDATE_INT);
        if ($capacity === false || $capacity < 1 || $capacity > 65535) {
            respond(['error' => 'Kapasitas harus berupa angka antara 1 dan 65.535.'], 422);
        }
    }
    $statement = smartlib_db()->prepare(
        'INSERT INTO library_events (slug,type,title,description,starts_at,location,capacity,status)
         VALUES (:slug,:type,:title,:description,:starts_at,:location,:capacity,\'aktif\')'
    );
    $statement->execute([
        'slug' => 'staff-' . bin2hex(random_bytes(12)),
        'type' => $type,
        'title' => $title,
        'description' => $description,
        'starts_at' => $startsAt,
        'location' => $location !== '' ? $location : null,
        'capacity' => $capacity,
    ]);
    respond(['ok' => true, 'id' => (int)smartlib_db()->lastInsertId()]);
}

if ($action === 'staff-event-status') {
    require_method('POST');
    require_csrf();
    require_role('pustakawan');
    $payload = input_json();
    $eventId = filter_var($payload['event_id'] ?? null, FILTER_VALIDATE_INT);
    $status = (string)($payload['status'] ?? '');
    if ($eventId === false || $eventId < 1 || !in_array($status, ['aktif', 'dibatalkan', 'selesai'], true)) {
        respond(['error' => 'Acara atau status yang dipilih tidak valid.'], 422);
    }
    $statement = smartlib_db()->prepare('UPDATE library_events SET status=:status WHERE id=:id');
    $statement->execute(['status' => $status, 'id' => $eventId]);
    if ($statement->rowCount() === 0) {
        $check = smartlib_db()->prepare('SELECT id FROM library_events WHERE id=:id');
        $check->execute(['id' => $eventId]);
        if (!$check->fetchColumn()) {
            respond(['error' => 'Acara tidak ditemukan.'], 404);
        }
    }
    respond(['ok' => true]);
}

if ($action === 'staff-suggestion-status') {
    require_method('POST');
    require_csrf();
    require_role('pustakawan');
    $payload = input_json();
    $suggestionId = filter_var($payload['suggestion_id'] ?? null, FILTER_VALIDATE_INT);
    $status = (string)($payload['status'] ?? '');
    if ($suggestionId === false || $suggestionId < 1
        || !in_array($status, ['baru', 'dipertimbangkan', 'diterima', 'ditolak'], true)) {
        respond(['error' => 'Usulan buku atau status yang dipilih tidak valid.'], 422);
    }
    $statement = smartlib_db()->prepare('UPDATE community_suggestions SET status=:status WHERE id=:id');
    $statement->execute(['status' => $status, 'id' => $suggestionId]);
    if ($statement->rowCount() === 0) {
        $check = smartlib_db()->prepare('SELECT id FROM community_suggestions WHERE id=:id');
        $check->execute(['id' => $suggestionId]);
        if (!$check->fetchColumn()) {
            respond(['error' => 'Usulan buku tidak ditemukan.'], 404);
        }
    }
    respond(['ok' => true]);
}

if ($action === 'walk-in-loan') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $memberNumber = trim((string)($payload['member_number'] ?? ''));
    $bookId = filter_var($payload['book_id'] ?? null, FILTER_VALIDATE_INT);
    if ($memberNumber === '' || $bookId === false || $bookId < 1
        || ($payload['confirm_handover'] ?? null) !== true) {
        respond(['error' => 'Pilih anggota dan buku, lalu konfirmasi penyerahan fisik.'], 422);
    }

    $barcode = trim((string)($payload['barcode'] ?? ''));
    $initialCondition = (string)($payload['initial_condition'] ?? 'baik');
    $conditionNote = trim((string)($payload['condition_note'] ?? ''));
    if ($barcode==='' || strlen($barcode)>64 || !in_array($initialCondition,['baik','cacat_ringan'],true) || strlen($conditionNote)>500 || ($initialCondition==='cacat_ringan' && $conditionNote==='')) {
        respond(['error'=>'Isi barcode fisik dan catatan kondisi jika terdapat cacat.'],422);
    }
    $pdo = smartlib_db();
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
    if (!library_is_open($pdo, $now)) {
        respond(['error' => 'Peminjaman walk-in hanya dapat diproses selama jam operasional.'], 409);
    }
    $dueAt = $now->modify('+' . max(1, (int)setting_value($pdo, 'loan_days', '7')) . ' days');
    $pdo->beginTransaction();
    try {
        $member = $pdo->prepare(
            "SELECT id FROM users
             WHERE member_number = :member_number AND role = 'anggota' AND status = 'aktif'
             FOR UPDATE"
        );
        $member->execute(['member_number' => $memberNumber]);
        $memberId = $member->fetchColumn();
        if (!$memberId) {
            $pdo->rollBack();
            respond(['error' => 'Nomor anggota tidak ditemukan atau akunnya tidak aktif.'], 404);
        }

        $activeLoan = $pdo->prepare(
            "SELECT id FROM loan_requests
             WHERE member_id = :member_id AND status IN ('diajukan','dikonfirmasi','diambil')
             LIMIT 1"
        );
        $activeLoan->execute(['member_id' => $memberId]);
        if ($activeLoan->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Anggota masih memiliki peminjaman aktif. Selesaikan dahulu sebelum membuat pengajuan baru.'], 409);
        }

        $unpaidFine = $pdo->prepare(
            "SELECT COALESCE(SUM(f.amount), 0)
             FROM fines f JOIN loan_requests l ON l.id = f.loan_id
             WHERE l.member_id = :member_id AND f.status = 'belum_lunas'"
        );
        $unpaidFine->execute(['member_id' => $memberId]);
        if ((float)$unpaidFine->fetchColumn() > 0) {
            $pdo->rollBack();
            respond(['error' => 'Anggota memiliki denda yang belum lunas.'], 409);
        }

        $activeBook = $pdo->prepare('SELECT id FROM books WHERE id=:id AND archived_at IS NULL FOR UPDATE');
        $activeBook->execute(['id' => $bookId]);
        if (!$activeBook->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Buku tidak ditemukan atau sudah diarsipkan.'], 404);
        }
        $copy = $pdo->prepare(
            "SELECT id,barcode FROM book_copies
             WHERE book_id = :book_id AND barcode=:barcode AND status = 'tersedia'
             ORDER BY id LIMIT 1 FOR UPDATE"
        );
        $copy->execute(['book_id' => $bookId,'barcode'=>$barcode]);
        $copyRow = $copy->fetch();
        if (!$copyRow) {
            $pdo->rollBack();
            respond(['error' => 'Buku tidak ditemukan atau semua eksemplarnya sedang tidak tersedia.'], 409);
        }
        $copyId = (int)$copyRow['id'];

        $insert = $pdo->prepare(
            "INSERT INTO loan_requests
             (member_id,book_copy_id,requested_by,confirmed_by,picked_up_by,channel,status,
              confirmed_at,picked_up_at,due_at)
             VALUES (:member_id,:book_copy_id,:requested_by,:confirmed_by,:picked_up_by,'walk_in','diambil',
                     :confirmed_at,:picked_up_at,:due_at)"
        );
        $insert->execute([
            'member_id' => $memberId,
            'book_copy_id' => $copyId,
            'requested_by' => $staff['id'],
            'confirmed_by' => $staff['id'],
            'picked_up_by' => $staff['id'],
            'confirmed_at' => $now->format('Y-m-d H:i:s'),
            'picked_up_at' => $now->format('Y-m-d H:i:s'),
            'due_at' => $dueAt->format('Y-m-d H:i:s'),
        ]);
        $updateCopy = $pdo->prepare("UPDATE book_copies SET status = 'dipinjam' WHERE id = :id AND status='tersedia'");
        $updateCopy->execute(['id' => $copyId]);
        if ($updateCopy->rowCount() !== 1) {
            $pdo->rollBack();
            respond(['error' => 'Eksemplar tidak lagi tersedia. Muat ulang inventaris.'], 409);
        }
        $loanId = (int)$pdo->lastInsertId();
        record_activity($pdo, (int)$staff['id'], 'walk_in_loan_handed_over', 'loan_request', $loanId, [
            'member_id' => (int)$memberId, 'barcode' => $copyRow['barcode'], 'initial_condition'=>$initialCondition,'condition_note'=>$conditionNote, 'due_at' => $dueAt->format('Y-m-d H:i:s'),
        ]);
        $pdo->commit();
        respond(['ok' => true, 'loan_id' => $loanId, 'status' => 'diambil', 'barcode' => $copyRow['barcode'], 'due_at' => $dueAt->format('Y-m-d H:i:s')]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'walk-in-booking') {
    require_method('POST');
    require_csrf();
    $staff = require_role('pustakawan');
    $payload = input_json();
    $memberNumber = trim((string)($payload['member_number'] ?? ''));
    $spaceId = filter_var($payload['space_id'] ?? null, FILTER_VALIDATE_INT);
    $date = trim((string)($payload['date'] ?? ''));
    $time = trim((string)($payload['time'] ?? ''));
    $duration = filter_var($payload['duration'] ?? null, FILTER_VALIDATE_INT);
    $people = filter_var($payload['people'] ?? null, FILTER_VALIDATE_INT);
    $startNow = ($payload['start_now'] ?? false) === true;
    if ($memberNumber === '' || $spaceId === false || $spaceId < 1
        || $duration === false || $duration < 1 || $duration > 3
        || $people === false || $people < 1 || $people > 12
        || (!$startNow && (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)
        || !preg_match('/^\d{2}:\d{2}$/', $time)))) {
        respond(['error' => 'Lengkapi anggota, tempat, tanggal, jam, durasi, dan jumlah orang dengan benar.'], 422);
    }
    $pdo = smartlib_db();
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
    if ($startNow) {
        $startAt = $now;
    } else {
        $startAt = DateTimeImmutable::createFromFormat('!Y-m-d H:i', $date . ' ' . $time, new DateTimeZone('Asia/Jakarta'));
        $dateErrors = DateTimeImmutable::getLastErrors();
        $hasDateErrors = $dateErrors !== false
            && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0);
        if ($startAt === false || $hasDateErrors || $startAt <= $now) {
            respond(['error' => 'Tanggal dan jam booking harus valid serta belum berlalu.'], 422);
        }
    }
    $endAt = $startAt->modify('+' . $duration . ' hours');
    if (!library_interval_is_open($pdo, $startAt, $endAt)) {
        respond(['error' => 'Waktu booking harus berada di dalam jam operasional pada hari yang dipilih.'], 422);
    }
    $startValue = $startAt->format('Y-m-d H:i:s');
    $endValue = $endAt->format('Y-m-d H:i:s');

    reconcile_booking_statuses($pdo);
    $pdo->beginTransaction();
    try {
        $spaceQuery = $pdo->prepare(
            'SELECT id, capacity FROM spaces WHERE id = :id AND is_active = 1 FOR UPDATE'
        );
        $spaceQuery->execute(['id' => $spaceId]);
        $space = $spaceQuery->fetch();
        if (!$space || $people > (int)$space['capacity']) {
            $pdo->rollBack();
            respond(['error' => 'Tempat tidak tersedia atau kapasitasnya tidak mencukupi.'], 409);
        }

        $member = $pdo->prepare(
            "SELECT id FROM users
             WHERE member_number = :member_number AND role = 'anggota' AND status = 'aktif'
             FOR UPDATE"
        );
        $member->execute(['member_number' => $memberNumber]);
        $memberId = $member->fetchColumn();
        if (!$memberId) {
            $pdo->rollBack();
            respond(['error' => 'Nomor anggota tidak ditemukan atau akunnya tidak aktif.'], 404);
        }

        $conflict = $pdo->prepare(
            "SELECT id FROM bookings
             WHERE space_id = :space_id AND status IN ('dikonfirmasi','check_in')
               AND start_at < :end_at AND end_at > :start_at
             LIMIT 1"
        );
        $conflict->execute(['space_id' => $spaceId, 'end_at' => $endValue, 'start_at' => $startValue]);
        if ($conflict->fetchColumn()) {
            $pdo->rollBack();
            respond(['error' => 'Slot tersebut sudah dipesan. Silakan pilih tanggal atau jam lain.'], 409);
        }

        $bookingCode = 'SL-WI-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $bookingStatus = $startNow ? 'check_in' : 'dikonfirmasi';
        $insert = $pdo->prepare(
            "INSERT INTO bookings
             (booking_code, space_id, member_id, created_by, start_at, end_at, people_count, status, checked_in_at)
             VALUES (:booking_code, :space_id, :member_id, :created_by, :start_at, :end_at, :people_count, :status, :checked_in_at)"
        );
        $insert->execute([
            'booking_code' => $bookingCode,
            'space_id' => $spaceId,
            'member_id' => $memberId,
            'created_by' => $staff['id'],
            'start_at' => $startValue,
            'end_at' => $endValue,
            'people_count' => $people,
            'status' => $bookingStatus,
            'checked_in_at' => $startNow ? $now->format('Y-m-d H:i:s') : null,
        ]);
        $bookingId = (int)$pdo->lastInsertId();
        record_activity($pdo, (int)$staff['id'], $startNow ? 'walk_in_booking_checked_in' : 'walk_in_booking_created', 'booking', $bookingId, [
            'booking_code' => $bookingCode,
            'start_at' => $startValue,
            'end_at' => $endValue,
        ]);
        $pdo->commit();
        respond(['ok' => true, 'booking_id' => $bookingId, 'booking_code' => $bookingCode, 'status' => $bookingStatus]);
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }
}

if ($action === 'report-data') {
    require_method('GET');
    require_role('pustakawan', 'manajemen');
    $startDate = trim((string)($_GET['start_date'] ?? ''));
    $endDate = trim((string)($_GET['end_date'] ?? ''));
    $datePattern = '/^\d{4}-\d{2}-\d{2}$/';
    $start = DateTimeImmutable::createFromFormat('!Y-m-d', $startDate, new DateTimeZone('Asia/Jakarta'));
    $end = DateTimeImmutable::createFromFormat('!Y-m-d', $endDate, new DateTimeZone('Asia/Jakarta'));
    if (!preg_match($datePattern, $startDate) || !preg_match($datePattern, $endDate)
        || !$start || !$end || $start->format('Y-m-d') !== $startDate || $end->format('Y-m-d') !== $endDate
        || $end < $start || $start->diff($end)->days > 366) {
        respond(['error' => 'Pilih rentang tanggal laporan yang valid (maksimal 367 hari).'], 422);
    }
    $pdo = smartlib_db();
    $metrics = $pdo->prepare(
        "SELECT
           (SELECT COUNT(*) FROM loan_requests
            WHERE picked_up_at>=:start_pickup AND picked_up_at<DATE_ADD(:end_pickup,INTERVAL 1 DAY)) AS loans_picked_up,
           (SELECT COUNT(*) FROM loan_requests
            WHERE returned_at>=:start_returned AND returned_at<DATE_ADD(:end_returned,INTERVAL 1 DAY)) AS loans_returned,
           (SELECT COUNT(*) FROM bookings
            WHERE start_at>=:start_booking AND start_at<DATE_ADD(:end_booking,INTERVAL 1 DAY)) AS bookings,
           (SELECT COUNT(*) FROM bookings
            WHERE start_at>=:start_used AND start_at<DATE_ADD(:end_used,INTERVAL 1 DAY)
              AND status IN ('check_in','selesai')) AS bookings_used,
           (SELECT COALESCE(SUM(amount),0) FROM payments
            WHERE paid_at>=:start_cash AND paid_at<DATE_ADD(:end_cash,INTERVAL 1 DAY)
              AND method='tunai' AND status='tercatat') AS cash_received,
           (SELECT COALESCE(SUM(amount),0) FROM payments
            WHERE paid_at>=:start_sandbox AND paid_at<DATE_ADD(:end_sandbox,INTERVAL 1 DAY)
              AND method IN ('qris_sandbox','transfer_sandbox') AND status='simulasi_berhasil') AS sandbox_simulated"
    );
    $metrics->execute([
        'start_pickup' => $startDate, 'end_pickup' => $endDate,
        'start_returned' => $startDate, 'end_returned' => $endDate,
        'start_booking' => $startDate, 'end_booking' => $endDate,
        'start_used' => $startDate, 'end_used' => $endDate,
        'start_cash' => $startDate, 'end_cash' => $endDate,
        'start_sandbox' => $startDate, 'end_sandbox' => $endDate,
    ]);
    $categories = $pdo->prepare(
        "SELECT c.name AS category,COUNT(l.id) AS loans
         FROM loan_requests l
         JOIN book_copies bc ON bc.id=l.book_copy_id
         JOIN books b ON b.id=bc.book_id
         LEFT JOIN categories c ON c.id=b.category_id
         WHERE l.picked_up_at>=:start_date AND l.picked_up_at<DATE_ADD(:end_date,INTERVAL 1 DAY)
         GROUP BY c.id,c.name ORDER BY loans DESC,c.name"
    );
    $categories->execute(['start_date' => $startDate, 'end_date' => $endDate]);
    respond([
        'start_date' => $startDate,
        'end_date' => $endDate,
        'generated_at' => (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d H:i:s'),
        'metrics' => $metrics->fetch(),
        'categories' => $categories->fetchAll(),
    ]);
}

if ($action === 'management-data') {
    require_method('GET');
    require_role('manajemen');
    $pdo = smartlib_db();
    $stats = $pdo->query(
        "SELECT
           (SELECT COUNT(*) FROM books) AS total_titles,
           (SELECT COUNT(*) FROM book_copies) AS total_copies,
           (SELECT COUNT(*) FROM users WHERE role = 'anggota' AND status = 'aktif') AS active_members,
           (SELECT COUNT(*) FROM loan_requests WHERE picked_up_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS monthly_loans,
           (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE status = 'lunas') AS paid_fines,
           (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE status = 'belum_lunas') AS unpaid_fines,
           (SELECT COUNT(*) FROM bookings WHERE start_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS monthly_bookings,
           (SELECT COUNT(*) FROM procurement_requests WHERE status = 'menunggu') AS pending_proposals"
    )->fetch();
    $proposals = $pdo->query(
        "SELECT p.id, p.title, p.author, p.publisher, p.isbn, p.category_id,
                p.publication_year, p.shelf_location, p.quantity, p.unit_price,
                p.reason, p.status, p.decision_reason, u.name AS proposer_name
         FROM procurement_requests p JOIN users u ON u.id = p.proposed_by
         ORDER BY p.created_at DESC LIMIT 200"
    )->fetchAll();
    $monthlyTrend = $pdo->query(
        "SELECT DATE_FORMAT(picked_up_at,'%Y-%m') AS period,COUNT(*) AS value
         FROM loan_requests
         WHERE picked_up_at >= DATE_SUB(DATE_FORMAT(CURDATE(),'%Y-%m-01'),INTERVAL 11 MONTH)
           AND picked_up_at < DATE_ADD(CURDATE(),INTERVAL 1 DAY)
         GROUP BY DATE_FORMAT(picked_up_at,'%Y-%m') ORDER BY period"
    )->fetchAll();
    $popularCategories = $pdo->query(
        "SELECT c.name AS label,COUNT(l.id) AS value
         FROM loan_requests l
         JOIN book_copies bc ON bc.id=l.book_copy_id
         JOIN books b ON b.id=bc.book_id
         LEFT JOIN categories c ON c.id=b.category_id
         WHERE l.picked_up_at IS NOT NULL
         GROUP BY c.id,c.name ORDER BY value DESC,c.name LIMIT 5"
    )->fetchAll();
    respond([
        'stats' => $stats,
        'proposals' => $proposals,
        'monthly_trend' => $monthlyTrend,
        'popular_categories' => $popularCategories,
    ]);
}

respond(['error' => 'Endpoint tidak ditemukan.'], 404);
