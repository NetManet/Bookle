<?php
/**
 * Bookle - analytics and the activity log.
 * Needs: Models/borrow.php, Models/user.php (getLogs), Core/response.php.
 * Role rules are set in index.php when the routes are registered.
 */

/** GET /analytics/most-borrowed (Librarian): top 10 books by number of loans. */
function mostBorrowed(array $params = []): void {
    jsonResponse(Borrow::mostBorrowed(10));
}

/** GET /analytics/active-members (Librarian): top 10 members by number of loans. */
function activeMembers(array $params = []): void {
    jsonResponse(Borrow::activeMembers(10));
}

/** GET /analytics/stats?period=daily|monthly|yearly (Librarian): loans per period. */
function stats(array $params = []): void {
    $period = strtolower(trim((string) ($_GET['period'] ?? 'daily')));
    if (!in_array($period, ['daily', 'monthly', 'yearly'], true)) {
        errorResponse('VALIDATION', 'The period must be daily, monthly or yearly.', 400);
    }
    jsonResponse(Borrow::stats($period));
}

/** GET /logs (Admin): the activity log, newest first. */
function logs(array $params = []): void {
    jsonResponse(User::getLogs());
}