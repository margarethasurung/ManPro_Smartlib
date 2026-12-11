<?php
declare(strict_types=1);
session_set_cookie_params([
  'httponly' => true,
  'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
  'samesite' => 'Lax',
]);
session_start();
$pageTitle = 'SmartLib — Ruang Tumbuh Bersama';
if (empty($_SESSION['csrf_token'])) {
  $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}
$bootstrap = [
  'user' => $_SESSION['smartlib_user'] ?? null,
  'csrfToken' => $_SESSION['csrf_token'],
];
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#173f35">
  <meta name="description" content="SmartLib — sistem perpustakaan yang memberi ruang untuk tumbuh bersama.">
  <title><?= htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8') ?></title>
  <link rel="icon" type="image/png" href="assets/brand/smartlib_icon_only.png">
  <link rel="stylesheet" href="style.css?v=uas-final-3">
  <script src="https://unpkg.com/lucide@latest" defer></script>
  <script>window.SMARTLIB_BOOTSTRAP = <?= json_encode($bootstrap, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;</script>
  <script src="app.js?v=uas-final-3" defer></script>
</head>
<body>
  <div id="app"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
</body>
</html>
