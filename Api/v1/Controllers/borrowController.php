<?php
/**
 * Bookle - borrowing and returning books.
 * Needs: Models/borrow.php, Models/book.php, Models/user.php, Core/auth.php, Core/response.php.
 * Role rules are set in index.php when the routes are registered.
 */

/** Send the ['error' => [code, message, status]] answer that the Borrow model returns. */
function borrowFailure(array $result): void {
    if (isset($result['error'])) {
        errorResponse($result['error'][0], $result['error'][1], $result['error'][2]);
    }
}

/** GET /borrowings (Librarian, Admin): every loan, newest first. */
function listAll(array $params = []): void {
    jsonResponse(Borrow::getAll());
}

/** GET /borrowings/me (Member): only the logged-in member's own loans. */
function listMine(array $params = []): void {
    jsonResponse(Borrow::getByUser((int) getCurrentUser()['user_id']));
}

/**
 * POST /borrowings (Librarian)
 * Body: {"user_id":3, "book_id":5, "dueDate":"2026-12-25"}
 * "dueDate" is optional (defaults to today + LOAN_PERIOD_DAYS). "issued_by" in the body
 * is ignored: the issuing librarian is always the logged-in user.
 */
function issueBook(array $params = []): void {
    $in = getJsonBody();
    $userRaw = $in['user_id'] ?? '';
    $bookRaw = $in['book_id'] ?? '';
    if (!is_scalar($userRaw) || !is_scalar($bookRaw) || !ctype_digit((string) $userRaw) || !ctype_digit((string) $bookRaw)
        || (int) $userRaw < 1 || (int) $bookRaw < 1) {
        errorResponse('VALIDATION', 'Choose a member and a book.', 400);
    }
    $userId = (int) $userRaw;
    $bookId = (int) $bookRaw;

    $member = User::findMember($userId);
    if (!$member) {
        errorResponse('NOT_FOUND', 'Member not found.', 404);
    }
    if (strcasecmp($member['status'], 'Active') !== 0) {
        errorResponse('INACTIVE', 'This member account is inactive, so books cannot be issued to it.', 409);
    }
    if (!Book::getById($bookId)) {
        errorResponse('NOT_FOUND', 'Book not found.', 404);
    }

    $due = inputString($in, 'dueDate');
    if ($due === '') {
        $due = date('Y-m-d', strtotime('+' . LOAN_PERIOD_DAYS . ' days'));
    } else {
        $parsed = DateTime::createFromFormat('Y-m-d', $due);
        if (!$parsed || $parsed->format('Y-m-d') !== $due) {
            errorResponse('VALIDATION', 'The due date must look like 2026-12-25.', 400);
        }
        if ($due < date('Y-m-d')) {
            errorResponse('VALIDATION', 'The due date cannot be in the past.', 400);
        }
    }

    $me = getCurrentUser();
    
    $result = Borrow::issue($userId, $bookId, (int) $me['user_id'], $due);
    borrowFailure($result);
    User::logActivity((int) $me['user_id'], 'BOOK_ISSUED');

    $loan = Borrow::getById($result['id']);
    notifyBookIssued($loan);

    jsonResponse($loan, 201);
}

/** PATCH /borrowings/{id}/return (Librarian): the book goes back on the shelf. */
function returnBook(array $params = []): void {
    $id = routeId($params);
    $result = Borrow::giveBack($id);
    borrowFailure($result);
    User::logActivity((int) getCurrentUser()['user_id'], 'BOOK_RETURNED');
    jsonResponse(Borrow::getById($id));
}