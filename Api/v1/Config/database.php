<?php
/**
 * Bookle - database connection (one shared PDO).
 * Needs: config.php (TIMEZONE), response.php (errorResponse).
 */

define('DB_HOST', 'localhost');
define('DB_PORT', '3306');
define('DB_NAME', 'bookle');
define('DB_USER', 'root');
define('DB_PASS', '');   // XAMPP default is an empty password

function getDB(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    try {
        // Make MySQL timestamps use the same timezone as PHP.
        $offset = (new DateTime('now', new DateTimeZone(TIMEZONE)))->format('P');
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [
                PDO::ATTR_ERRMODE             => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE  => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES    => false,
                PDO::MYSQL_ATTR_INIT_COMMAND  => "SET NAMES utf8mb4, time_zone = '" . $offset . "'",
            ]
        );
    } catch (PDOException $e) {
        error_log('Bookle DB connection failed: ' . $e->getMessage());
        errorResponse('DB_ERROR', 'Cannot connect to the database. Check that MySQL is running in XAMPP and that the "bookle" database is imported.', 500);
    }
    return $pdo;
}

/**
 * Run a callback inside one DB transaction (NFR-07).
 * Commits on success, rolls back and rethrows on any error.
 */
function withTransaction(callable $fn) {
    $db = getDB();
    $db->beginTransaction();
    try {
        $result = $fn($db);
        $db->commit();
        return $result;
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $e;
    }
}