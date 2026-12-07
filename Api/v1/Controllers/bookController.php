<?php
/**
 * Bookle - books, categories and ISBN lookup (FR-09 to FR-15).
 * Needs: Models/book.php, Models/user.php (logActivity), Core/auth.php, Core/response.php.
 * External: Open Library API (book details by ISBN).
 */
 
/* ----- Open Library ----- */
 
/** True for a 10 or 13 digit ISBN (the last digit of an ISBN-10 may be X). */
function isValidIsbn(string $isbn): bool {
    return (bool) preg_match('/^(\d{9}[\dXx]|\d{13})$/', $isbn);
}
 
/**
 * Ask Open Library about one ISBN.
 * Returns ['title', 'authors' => [...], 'publishers' => [...], 'publish_date'] or null
 * when the ISBN is unknown, the service is down or it is too slow.
 */
function openLibraryLookup(string $isbn): ?array {
    if (!isValidIsbn($isbn)) {
        return null;
    }
    $key = 'ISBN:' . $isbn;
    $url = 'https://openlibrary.org/api/books?bibkeys=' . rawurlencode($key) . '&format=json&jscmd=data';
 
    $body = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT        => 6,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_USERAGENT      => 'Bookle/1.0 (school project)',
        ]);
        $body = curl_exec($ch);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => 6, 'header' => "User-Agent: Bookle/1.0\r\n"]]);
        $body = @file_get_contents($url, false, $ctx);
    }
    if (!is_string($body) || $body === '') {
        return null;
    }
    $data = json_decode($body, true);
    if (!is_array($data) || empty($data[$key]) || empty($data[$key]['title'])) {
        return null;
    }
    $names = function ($list) {
        $out = [];
        foreach ((array) $list as $item) {
            if (is_array($item) && !empty($item['name'])) {
                $out[] = (string) $item['name'];
            }
        }
        return $out;
    };
    $book = $data[$key];
    return [
        'title'        => (string) $book['title'],
        'authors'      => $names($book['authors'] ?? []),
        'publishers'   => $names($book['publishers'] ?? []),
        'publish_date' => (string) ($book['publish_date'] ?? ''),
    ];
}
 
/** "August 1, 2008" or "2008" -> "2008-08-01" / "2008-01-01"; null when unreadable. */
function normalizePublishDate(string $text): ?string {
    $text = trim($text);
    if ($text === '') {
        return null;
    }
    if (preg_match('/^\d{4}$/', $text)) {
        return $text . '-01-01';
    }
    $time = strtotime($text);
    return $time ? date('Y-m-d', $time) : null;
}
 
/* ----- Reading ----- */
 
/** GET /books */
function listBooks(array $params = []): void {
    jsonResponse(Book::getAll());
}
 
/** GET /books/{id} */
function getBook(array $params = []): void {
    $book = Book::getById(routeId($params));
    if (!$book) {
        errorResponse('NOT_FOUND', 'Book not found.', 404);
    }
    jsonResponse($book);
}
 
/** GET /books/search?q=&category=&year=&available=true */
function searchBooks(array $params = []): void {
    $q        = isset($_GET['q']) ? trim((string) $_GET['q']) : '';
    $category = isset($_GET['category']) ? trim((string) $_GET['category']) : '';
    $year     = isset($_GET['year']) ? trim((string) $_GET['year']) : '';
    $avail    = isset($_GET['available']) && in_array(strtolower((string) $_GET['available']), ['true', '1'], true);
    jsonResponse(Book::search($q, $category, $year, $avail));
}
 
/** GET /categories */
function listCategories(array $params = []): void {
    jsonResponse(Book::getCategories());
}
 
/** GET /books/lookup?isbn=... (Librarian): details for the add-book form. */
function lookupIsbn(array $params = []): void {
    $isbn = preg_replace('/[\s-]/', '', (string) ($_GET['isbn'] ?? ''));
    if (!isValidIsbn($isbn)) {
        errorResponse('VALIDATION', 'An ISBN has 10 or 13 digits.', 400);
    }
    $found = openLibraryLookup($isbn);
    if (!$found) {
        errorResponse('NOT_FOUND', 'No book found for that ISBN.', 404);
    }
    jsonResponse($found);
}
 
/* ----- Writing ----- */
 
/**
 * Check and clean the book fields. Sends 400 on the first problem.
 * $d needs: title, author, publisher, datePublication, category_id, shelfLoc, status.
 */
function validateBook(array $d): array {
    $title     = trim((string) ($d['title'] ?? ''));
    $author    = trim((string) ($d['author'] ?? ''));
    $publisher = trim((string) ($d['publisher'] ?? ''));
    $shelf     = trim((string) ($d['shelfLoc'] ?? ''));
    $date      = trim((string) ($d['datePublication'] ?? ''));
    $catRaw    = $d['category_id'] ?? '';
    $status    = (string) ($d['status'] ?? 'Available');
 
    if ($title === '' || $author === '' || $shelf === '' || $catRaw === '' || $catRaw === null) {
        errorResponse('VALIDATION', 'Title, author, category and shelf location are required.', 400);
    }
    if (mb_strlen($title) > 255 || mb_strlen($author) > 150 || mb_strlen($publisher) > 150 || mb_strlen($shelf) > 30) {
        errorResponse('VALIDATION', 'One of the fields is too long.', 400);
    }
    if (!ctype_digit((string) $catRaw) || !Book::categoryExists((int) $catRaw)) {
        errorResponse('VALIDATION', 'Choose a valid category.', 400);
    }
    if ($date === '') {
        $date = null;
    } else {
        $parsed = DateTime::createFromFormat('Y-m-d', $date);
        if (!$parsed || $parsed->format('Y-m-d') !== $date) {
            errorResponse('VALIDATION', 'The publication date must look like 2008-08-01.', 400);
        }
    }
    if (!in_array($status, Book::STATUSES, true)) {
        errorResponse('VALIDATION', 'The status must be Available or Borrowed.', 400);
    }
    return [
        'title'           => $title,
        'author'          => $author,
        'publisher'       => $publisher === '' ? null : $publisher,
        'datePublication' => $date,
        'category_id'     => (int) $catRaw,
        'shelfLoc'        => $shelf,
        'status'          => $status,
    ];
}
 
/**
 * POST /books (Librarian). Saved as "Available" (FR-09).
 * If an "isbn" is sent, Open Library fills the fields left empty. When the service
 * is down or does not know the ISBN, the details typed by hand are used instead.
 */
function createBook(array $params = []): void {
    $in = getJsonBody();
 
    $isbn = preg_replace('/[\s-]/', '', (string) ($in['isbn'] ?? ''));
    if ($isbn !== '') {
        $found = openLibraryLookup($isbn);
        if ($found) {
            if (trim((string) ($in['title'] ?? '')) === '')     $in['title'] = $found['title'];
            if (trim((string) ($in['author'] ?? '')) === '')    $in['author'] = implode(', ', $found['authors']);
            if (trim((string) ($in['publisher'] ?? '')) === '') $in['publisher'] = implode(', ', $found['publishers']);
            if (trim((string) ($in['datePublication'] ?? '')) === '') {
                $in['datePublication'] = (string) normalizePublishDate($found['publish_date']);
            }
        }
    }
 
    $in['status'] = 'Available';
    $clean = validateBook($in);
    $id = Book::create($clean);
    User::logActivity((int) getCurrentUser()['user_id'], 'BOOK_ADDED');
    jsonResponse(Book::getById($id), 201);
}
 
/** PUT /books/{id} (Librarian). Fields that are not sent keep their old value (FR-10). */
function updateBook(array $params = []): void {
    $id = routeId($params);
    $existing = Book::getById($id);
    if (!$existing) {
        errorResponse('NOT_FOUND', 'Book not found.', 404);
    }
    $in = getJsonBody();
    $merged = [];
    foreach (['title', 'author', 'publisher', 'datePublication', 'category_id', 'shelfLoc', 'status'] as $field) {
        $merged[$field] = array_key_exists($field, $in) ? $in[$field] : $existing[$field];
    }
    $clean = validateBook($merged);
    Book::update($id, $clean);
    User::logActivity((int) getCurrentUser()['user_id'], 'BOOK_UPDATED');
    jsonResponse(Book::getById($id));
}
 
/** DELETE /books/{id} (Librarian). Not allowed while a copy is borrowed (FR-11). */
function deleteBook(array $params = []): void {
    $id = routeId($params);
    $book = Book::getById($id);
    if (!$book) {
        errorResponse('NOT_FOUND', 'Book not found.', 404);
    }
    if ($book['status'] === 'Borrowed') {
        errorResponse('IN_USE', 'This book is borrowed right now, so it cannot be deleted.', 409);
    }
    try {
        Book::delete($id);
    } catch (PDOException $e) {
        // Old borrowing records still point to this book.
        if ($e->getCode() === '23000') {
            errorResponse('IN_USE', 'This book has borrowing records, so it cannot be deleted.', 409);
        }
        throw $e;
    }
    User::logActivity((int) getCurrentUser()['user_id'], 'BOOK_DELETED');
    jsonResponse(['ok' => true]);
}
 