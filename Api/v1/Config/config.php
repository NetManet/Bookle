<?php
/**
 * Bookle - system constants only (no functions).
 * Database connection settings live in database.php.
 */
 
// CHANGE THIS before deploying: use a long random string.
define('JWT_SECRET', 'change-this-to-a-long-random-string-before-deploying');
define('JWT_EXPIRY', 1800);          // 30 minutes (NFR-05)
 
define('BORROW_LIMIT', 3);           // max books a member may hold at once
define('LOAN_PERIOD_DAYS', 14);      // default loan period
define('REMINDER_DAYS_BEFORE', 1);   // due-date reminder window
 
define('TIMEZONE', 'Asia/Manila');
define('API_BASE', '/api/v1');
 
//this is for the mail api
//insert key sent to our gc
define('BREVO_API_KEY', '');
define('BREVO_SENDER_EMAIL', 'kyrinefabad@gmail.com');
define('BREVO_SENDER_NAME', 'Bookle');