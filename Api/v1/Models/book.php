<?php
/**
 * Bookle - books and categories database operations.
 * Needs: database.php (getDB).
 */
class Book {
    const STATUSES = ['Available', 'Borrowed'];
 
    // Every book comes back with its genre name too (bookGenre).
    const SELECT = 'SELECT b.book_id, b.title, b.author, b.publisher, b.datePublication,
                           b.category_id, c.bookGenre, b.shelfLoc, b.status
                    FROM books b
                    LEFT JOIN categories c ON c.category_id = b.category_id';
 
    public static function getAll(): array {
        return getDB()->query(self::SELECT . ' ORDER BY b.title')->fetchAll();
    }
 
    public static function getById(int $id): ?array {
        $st = getDB()->prepare(self::SELECT . ' WHERE b.book_id = ? LIMIT 1');
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ?: null;
    }
 
    /**
     * Search by keyword (title, author, publisher) and filter by category,
     * 4-digit publication year and availability (FR-15).
     */
    public static function search(string $q, string $category, string $year, bool $availableOnly): array {
        $where = [];
        $args = [];
 
        if ($q !== '') {
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $where[] = '(b.title LIKE ? OR b.author LIKE ? OR b.publisher LIKE ?)';
            array_push($args, $like, $like, $like);
        }
        if ($category !== '' && ctype_digit($category)) {
            $where[] = 'b.category_id = ?';
            $args[] = (int) $category;
        }
        if (preg_match('/^\d{4}$/', $year)) {
            $where[] = 'b.datePublication >= ? AND b.datePublication <= ?';
            array_push($args, $year . '-01-01', $year . '-12-31');
        }
        if ($availableOnly) {
            $where[] = "b.status = 'Available'";
        }
 
        $sql = self::SELECT . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY b.title';
        $st = getDB()->prepare($sql);
        $st->execute($args);
        return $st->fetchAll();
    }
 
    /** $d: title, author, publisher, datePublication (Y-m-d or null), category_id, shelfLoc. Returns the new book_id. */
    public static function create(array $d): int {
        $st = getDB()->prepare(
            "INSERT INTO books (title, author, publisher, datePublication, category_id, shelfLoc, status)
             VALUES (?, ?, ?, ?, ?, ?, 'Available')"
        );
        $st->execute([$d['title'], $d['author'], $d['publisher'], $d['datePublication'], $d['category_id'], $d['shelfLoc']]);
        return (int) getDB()->lastInsertId();
    }
 
    /** $d has the same keys as create() plus status. */
    public static function update(int $id, array $d): void {
        $st = getDB()->prepare(
            'UPDATE books SET title = ?, author = ?, publisher = ?, datePublication = ?,
                              category_id = ?, shelfLoc = ?, status = ?
             WHERE book_id = ?'
        );
        $st->execute([$d['title'], $d['author'], $d['publisher'], $d['datePublication'],
                      $d['category_id'], $d['shelfLoc'], $d['status'], $id]);
    }
 
    /** Throws PDOException (SQLSTATE 23000) when borrowing records still reference the book. */
    public static function delete(int $id): void {
        $st = getDB()->prepare('DELETE FROM books WHERE book_id = ?');
        $st->execute([$id]);
    }
 
    /** 'Available' or 'Borrowed'. Used by the borrowing model too. */
    public static function setStatus(int $id, string $status): void {
        $st = getDB()->prepare('UPDATE books SET status = ? WHERE book_id = ?');
        $st->execute([$status, $id]);
    }
 
    public static function getCategories(): array {
        return getDB()->query('SELECT category_id, bookGenre FROM categories ORDER BY bookGenre')->fetchAll();
    }
 
    public static function categoryExists(int $id): bool {
        $st = getDB()->prepare('SELECT 1 FROM categories WHERE category_id = ? LIMIT 1');
        $st->execute([$id]);
        return (bool) $st->fetchColumn();
    }
}
 