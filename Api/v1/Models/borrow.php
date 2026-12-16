<?php
/**
 * Bookle - borrowings database operations.
 * Needs: database.php (getDB), Models/book.php (Book::setStatus).
 *
 * Every read returns the book title and the member's name/email too, so the website
 * does not need extra requests to show a readable table.
 */
class Borrow {
    const STATUSES = ['Borrowed', 'Returned'];

    const SELECT = 'SELECT br.borrowing_id, br.user_id, br.book_id, br.issued_by,
                           br.dateBorrowed, br.dueDate, br.dateReturned, br.status,
                           b.title, b.author, u.fName, u.email
                    FROM borrowings br
                    JOIN books b ON b.book_id = br.book_id
                    JOIN users u ON u.user_id = br.user_id';

    public static function getAll(): array {
        return getDB()->query(self::SELECT . ' ORDER BY br.dateBorrowed DESC, br.borrowing_id DESC')->fetchAll();
    }

    public static function getByUser(int $userId): array {
        $st = getDB()->prepare(self::SELECT . ' WHERE br.user_id = ? ORDER BY br.dateBorrowed DESC, br.borrowing_id DESC');
        $st->execute([$userId]);
        return $st->fetchAll();
    }

    public static function getById(int $id): ?array {
        $st = getDB()->prepare(self::SELECT . ' WHERE br.borrowing_id = ? LIMIT 1');
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ?: null;
    }

    /** How many books the member still holds (not yet returned). */
    public static function countOpenForUser(int $userId): int {
        $st = getDB()->prepare("SELECT COUNT(*) FROM borrowings WHERE user_id = ? AND status = 'Borrowed'");
        $st->execute([$userId]);
        return (int) $st->fetchColumn();
    }

    /**
     * Issue a book inside ONE transaction (NFR-07): the book row is locked, checked,
     * the loan is saved and the book is marked Borrowed together or not at all.
     * Returns ['id' => new borrowing_id] or ['error' => [code, message, http status]].
     */
    public static function issue(int $userId, int $bookId, int $issuedBy, string $dueDate): array {
        return withTransaction(function (PDO $db) use ($userId, $bookId, $issuedBy, $dueDate) {
            $st = $db->prepare('SELECT status FROM books WHERE book_id = ? FOR UPDATE');
            $st->execute([$bookId]);
            $status = $st->fetchColumn();
            if ($status === false) {
                return ['error' => ['NOT_FOUND', 'Book not found.', 404]];
            }
            if ($status !== 'Available') {
                return ['error' => ['UNAVAILABLE', 'That book is already borrowed.', 409]];
            }

            // Lock the member's open loans so two librarians cannot both pass the limit check.
            $st = $db->prepare("SELECT COUNT(*) FROM borrowings WHERE user_id = ? AND status = 'Borrowed' FOR UPDATE");
            $st->execute([$userId]);
            if ((int) $st->fetchColumn() >= BORROW_LIMIT) {
                return ['error' => ['LIMIT_REACHED', 'This member already has ' . BORROW_LIMIT . ' borrowed books, which is the limit.', 409]];
            }

            $st = $db->prepare(
                "INSERT INTO borrowings (user_id, book_id, issued_by, dateBorrowed, dueDate, status)
                 VALUES (?, ?, ?, CURDATE(), ?, 'Borrowed')"
            );
            $st->execute([$userId, $bookId, $issuedBy, $dueDate]);
            $id = (int) $db->lastInsertId();
            Book::setStatus($bookId, 'Borrowed');
            return ['id' => $id];
        });
    }

    /**
     * Mark a loan as returned and put the book back on the shelf, in one transaction.
     * Returns ['ok' => true] or ['error' => [code, message, http status]].
     */
    public static function giveBack(int $id): array {
        return withTransaction(function (PDO $db) use ($id) {
            $st = $db->prepare('SELECT book_id, status FROM borrowings WHERE borrowing_id = ? FOR UPDATE');
            $st->execute([$id]);
            $row = $st->fetch();
            if (!$row) {
                return ['error' => ['NOT_FOUND', 'Borrowing record not found.', 404]];
            }
            if ($row['status'] === 'Returned') {
                return ['error' => ['ALREADY_RETURNED', 'This book was already returned.', 409]];
            }
            $st = $db->prepare("UPDATE borrowings SET status = 'Returned', dateReturned = CURDATE() WHERE borrowing_id = ?");
            $st->execute([$id]);
            Book::setStatus((int) $row['book_id'], 'Available');
            return ['ok' => true];
        });
    }

    /* ----- Analytics (FR analytics) ----- */

    /** Most borrowed books: [{book_id, title, author, count}], biggest first. */
    public static function mostBorrowed(int $limit = 10): array {
        $sql = 'SELECT b.book_id, b.title, b.author, COUNT(*) AS count
                FROM borrowings br JOIN books b ON b.book_id = br.book_id
                GROUP BY b.book_id, b.title, b.author
                ORDER BY count DESC, b.title ASC
                LIMIT ' . (int) $limit;
        $rows = getDB()->query($sql)->fetchAll();
        foreach ($rows as &$r) { $r['count'] = (int) $r['count']; }
        return $rows;
    }

    /** Most active members: [{user_id, fName, email, count}], biggest first. */
    public static function activeMembers(int $limit = 10): array {
        $sql = 'SELECT u.user_id, u.fName, u.email, COUNT(*) AS count
                FROM borrowings br JOIN users u ON u.user_id = br.user_id
                GROUP BY u.user_id, u.fName, u.email
                ORDER BY count DESC, u.fName ASC
                LIMIT ' . (int) $limit;
        $rows = getDB()->query($sql)->fetchAll();
        foreach ($rows as &$r) { $r['count'] = (int) $r['count']; }
        return $rows;
    }

    /**
     * Borrowings per day, month or year: [{label, count}] oldest first (latest 10 buckets).
     * $period is 'daily', 'monthly' or 'yearly'.
     */
    public static function stats(string $period): array {
        $formats = ['daily' => '%Y-%m-%d', 'monthly' => '%Y-%m', 'yearly' => '%Y'];
        $fmt = $formats[$period] ?? $formats['daily'];
        $sql = "SELECT DATE_FORMAT(dateBorrowed, '$fmt') AS label, COUNT(*) AS count
                FROM borrowings
                GROUP BY label
                ORDER BY label DESC
                LIMIT 10";
        $rows = array_reverse(getDB()->query($sql)->fetchAll());
        foreach ($rows as &$r) { $r['count'] = (int) $r['count']; }
        return $rows;
    }
}