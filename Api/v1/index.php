<?php
/**
 * Bookle API entry point.
 * Loads everything, registers every route from the SRS endpoint table, then dispatches.
 */

ini_set('display_errors', '0');
error_reporting(E_ALL);

require_once __DIR__ . '/Config/config.php';
date_default_timezone_set(TIMEZONE);

require_once __DIR__ . '/Core/response.php';
require_once __DIR__ . '/Config/database.php';
require_once __DIR__ . '/Core/auth.php';
require_once __DIR__ . '/Core/router.php';

// JSON + CORS headers (the JWT is sent in a header, not a cookie, so "*" is safe)
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Any uncaught error becomes a clean 500 JSON response.
set_exception_handler(function (Throwable $e) {
    error_log('Bookle uncaught: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    errorResponse('SERVER_ERROR', 'Something went wrong on the server.', 500);
});

// Models and controllers. Files owned by other members are loaded only if they exist,
// so the API keeps working while they are still being written.
$files = [
    'Models/user.php', 'Models/book.php', 'Models/borrow.php',
    'Config/mail.php',
    'Schedule/notification.php',
    'Controllers/authController.php', 'Controllers/userController.php',
    'Controllers/bookController.php', 'Controllers/borrowController.php',
    'Controllers/analyticController.php',
    'Controllers/notificationController.php',
];

foreach ($files as $file) {
    if (is_file(__DIR__ . '/' . $file)) {
        require_once __DIR__ . '/' . $file;
    }
}

$any       = [];                               // any logged-in user
$staff     = ['Librarian', 'Admin'];
$librarian = ['Librarian'];
$admin     = ['Admin'];

/* Auth */
addRoute('POST', '/auth/register', 'register', null);
addRoute('POST', '/auth/login',    'login',    null);
addRoute('POST', '/auth/logout',   'logout',   $any);

/* Members */
addRoute('GET',    '/members',      'listMembers',  $staff);
addRoute('PUT',    '/members/{id}', 'updateMember', $librarian);
addRoute('DELETE', '/members/{id}', 'deleteMember', $staff);

/* Users (Admin) */
addRoute('GET',   '/users',      'listUsers',  $admin);
addRoute('POST',  '/users',      'createUser', $admin);
addRoute('PATCH', '/users/{id}', 'patchUser',  $admin);

/* Books and categories */
addRoute('GET',    '/categories',   'listCategories', $any);
addRoute('GET',    '/books',        'listBooks',      $any);
addRoute('GET',    '/books/search', 'searchBooks',    $any);
addRoute('GET',    '/books/lookup', 'lookupIsbn',     $librarian);
addRoute('GET',    '/books/{id}',   'getBook',        $any);
addRoute('POST',   '/books',        'createBook',     $librarian);
addRoute('PUT',    '/books/{id}',   'updateBook',     $librarian);
addRoute('DELETE', '/books/{id}',   'deleteBook',     $librarian);

/* Borrowings (Member 3) */
addRoute('GET',   '/borrowings',               'listAll',    $staff);
addRoute('GET',   '/borrowings/me',            'listMine',   ['Member']);
addRoute('POST',  '/borrowings',               'issueBook',  $librarian);
addRoute('PATCH', '/borrowings/{id}/return',   'returnBook', $librarian);

/* Analytics and logs (Member 5) */
addRoute('GET', '/analytics/most-borrowed',  'mostBorrowed',  $librarian);
addRoute('GET', '/analytics/active-members', 'activeMembers', $librarian);
addRoute('GET', '/analytics/stats',          'stats',         $librarian);
addRoute('GET', '/logs',                     'logs',          $admin);

addRoute('GET',  '/borrowings/overdue',           'listOverdue',   $staff);
addRoute('POST', '/notifications/send-reminders', 'sendReminders', $librarian);
dispatch();