<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/config.php';
date_default_timezone_set('Asia/Jakarta');

$pdo = smartlib_db();
$configuredNoShowMinutes = $pdo->query(
    "SELECT setting_value FROM settings WHERE setting_key='booking_no_show_minutes' LIMIT 1"
)->fetchColumn();
$noShowMinutes = max(0, min(1440, $configuredNoShowMinutes === false ? 15 : (int)$configuredNoShowMinutes));

$pdo->beginTransaction();
try {
    $expiredLoans = $pdo->query(
        "SELECT id,book_copy_id FROM loan_requests
         WHERE status='dikonfirmasi' AND pickup_deadline_at IS NOT NULL
           AND pickup_deadline_at < NOW() FOR UPDATE"
    )->fetchAll();
    $expireLoan = $pdo->prepare(
        "UPDATE loan_requests SET status='hangus' WHERE id=:id AND status='dikonfirmasi'"
    );
    $releaseCopy = $pdo->prepare(
        "UPDATE book_copies SET status='tersedia' WHERE id=:id AND status='diajukan'"
    );
    foreach ($expiredLoans as $loan) {
        $expireLoan->execute(['id' => $loan['id']]);
        if ($expireLoan->rowCount() > 0) {
            $releaseCopy->execute(['id' => $loan['book_copy_id']]);
        }
    }

    $noShow = $pdo->prepare(
        "UPDATE bookings SET status='no_show'
         WHERE status='dikonfirmasi'
           AND DATE_ADD(start_at, INTERVAL {$noShowMinutes} MINUTE) < NOW()"
    );
    $noShow->execute();
    $noShowCount = $noShow->rowCount();
    $finished = $pdo->exec(
        "UPDATE bookings SET status='selesai' WHERE status='check_in' AND end_at <= NOW()"
    );
    $pdo->commit();
    printf(
        "SmartLib maintenance complete: %d expired loans, %d no-shows, %d completed bookings.\n",
        count($expiredLoans),
        $noShowCount,
        $finished
    );
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'SmartLib maintenance failed: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
