<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/mail.php';

$ok = sendEmail('your-own-email@example.com', 'Test', 'Bookle test', '<p>It works.</p>');
var_dump($ok);