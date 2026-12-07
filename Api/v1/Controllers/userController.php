<?php
/**
 * Bookle - member and account management (FR-05 to FR-08).
 * Needs: Models/user.php, Core/auth.php (getCurrentUser), Core/response.php.
 * Role rules are set in index.php when the routes are registered.
 */
 
/** Shared name + email check. Returns [fName, email] or sends a 400. */
function validateNameAndEmail(array $in): array {
    $fName = inputString($in, 'fName');
    $email = inputString($in, 'email');
    if ($fName === '' || $email === '') {
        errorResponse('VALIDATION', 'The name and email are required.', 400);
    }
    if (mb_strlen($fName) > 100 || strlen($email) > 150) {
        errorResponse('VALIDATION', 'The name or email is too long.', 400);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        errorResponse('VALIDATION', 'Enter a valid email address.', 400);
    }
    return [$fName, $email];
}
 
/** Shared password check (8 to 72 characters; bcrypt ignores anything past 72). */
function validateNewPassword(array $in): string {
    $pass = is_string($in['password'] ?? null) ? $in['password'] : '';
    if (strlen($pass) < 8) {
        errorResponse('VALIDATION', 'The password needs at least 8 characters.', 400);
    }
    if (strlen($pass) > 72) {
        errorResponse('VALIDATION', 'The password can have at most 72 characters.', 400);
    }
    return $pass;
}
 
/* ----- Members ----- */
 
/** GET /members (Librarian, Admin) */
function listMembers(array $params = []): void {
    jsonResponse(User::listMembers());
}
 
/** PUT /members/{id} (Librarian): edit name and email. */
function updateMember(array $params = []): void {
    $id = routeId($params);
    if (!User::findMember($id)) {
        errorResponse('NOT_FOUND', 'Member not found.', 404);
    }
    list($fName, $email) = validateNameAndEmail(getJsonBody());
    if (User::emailTaken($email, $id)) {
        errorResponse('EMAIL_TAKEN', 'Another account already uses that email.', 409);
    }
    try {
        User::updateMember($id, $fName, $email);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            errorResponse('EMAIL_TAKEN', 'Another account already uses that email.', 409);
        }
        throw $e;
    }
    User::logActivity((int) getCurrentUser()['user_id'], 'MEMBER_UPDATED');
    jsonResponse(User::toPublic(User::findById($id)));
}
 
/** DELETE /members/{id} (Librarian, Admin) */
function deleteMember(array $params = []): void {
    $id = routeId($params);
    if (!User::findMember($id)) {
        errorResponse('NOT_FOUND', 'Member not found.', 404);
    }
    try {
        User::deleteMember($id);
    } catch (PDOException $e) {
        // Borrowing records still point to this member.
        if ($e->getCode() === '23000') {
            errorResponse('IN_USE', 'This member still has borrowing records, so the account cannot be deleted.', 409);
        }
        throw $e;
    }
    User::logActivity((int) getCurrentUser()['user_id'], 'MEMBER_DELETED');
    jsonResponse(['ok' => true]);
}
 
/* ----- Accounts (Admin) ----- */
 
/** GET /users (Admin) */
function listUsers(array $params = []): void {
    jsonResponse(User::listUsers());
}
 
/** POST /users (Admin): create a Member, Librarian or Admin account. */
function createUser(array $params = []): void {
    $in = getJsonBody();
    list($fName, $email) = validateNameAndEmail($in);
    $pass = validateNewPassword($in);
    $role = inputString($in, 'role');
    if (!in_array($role, User::ROLES, true)) {
        errorResponse('VALIDATION', 'Choose a valid role.', 400);
    }
    if (User::findByEmail($email)) {
        errorResponse('EMAIL_TAKEN', 'That email is already registered.', 409);
    }
    try {
        $id = User::create($fName, $email, $pass, $role);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            errorResponse('EMAIL_TAKEN', 'That email is already registered.', 409);
        }
        throw $e;
    }
    User::logActivity((int) getCurrentUser()['user_id'], 'USER_CREATED');
    jsonResponse(User::toPublic(User::findById($id)), 201);
}
 
/**
 * PATCH /users/{id} (Admin)
 * Body: {"action":"change_role","role":"..."} | {"action":"reset","password":"..."}
 *       | {"action":"deactivate"} | {"action":"activate"}
 */
function patchUser(array $params = []): void {
    $id = routeId($params);
    $target = User::findById($id);
    if (!$target) {
        errorResponse('NOT_FOUND', 'User not found.', 404);
    }
    $me = getCurrentUser();
    $in = getJsonBody();
    $action = inputString($in, 'action');
    $isSelf = ((int) $me['user_id'] === $id);
 
    switch ($action) {
        case 'change_role':
            $role = inputString($in, 'role');
            if (!in_array($role, User::ROLES, true)) {
                errorResponse('VALIDATION', 'Choose a valid role.', 400);
            }
            if ($isSelf) {
                errorResponse('FORBIDDEN', 'You cannot change your own role.', 403);
            }
            User::changeRole($id, $role);
            break;
 
        case 'reset':
            User::resetPassword($id, validateNewPassword($in));
            break;
 
        case 'deactivate':
            if ($isSelf) {
                errorResponse('FORBIDDEN', 'You cannot deactivate your own account.', 403);
            }
            User::setStatus($id, 'Inactive');
            break;
 
        case 'activate':
            User::setStatus($id, 'Active');
            break;
 
        default:
            errorResponse('VALIDATION', 'Unknown action.', 400);
    }
 
    User::logActivity((int) $me['user_id'], 'USER_' . strtoupper($action));
    jsonResponse(User::toPublic(User::findById($id)));
}
 