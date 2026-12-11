<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');

function smartlib_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('SMARTLIB_DB_HOST') ?: '127.0.0.1';
    $database = getenv('SMARTLIB_DB_NAME') ?: 'smartlib';
    $username = getenv('SMARTLIB_DB_USER') ?: 'root';
    $password = getenv('SMARTLIB_DB_PASSWORD') ?: '';
    $dsn = "mysql:host={$host};dbname={$database};charset=utf8mb4";

    $pdo = new PDO($dsn, $username, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+07:00'");

    return $pdo;
}
