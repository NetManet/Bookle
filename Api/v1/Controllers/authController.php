<?php
/**
 * Bookle - register, login, logout (FR-01 to FR-04).
 * Needs: Models/user.php, Core/auth.php, Core/response.php.
 */
 
/** POST /auth/register (public): creates a Member with status Active. */
function register(array $params = []): void {
    $in = getJsonBody();
    $fName   = inputString($in, 'fName');
    $email   = inputString($in, 'email');
    $pass    = is_string($in['password'] ?? null) ? $in['password'] : '';
    $confirm = is_string($in['confirmPassword'] ?? null) ? $in['confirmPassword'] : '';
 
    if ($fName === '' || $email === '' || $pass === '' || $confirm === '') {
        errorResponse('VALIDATION', 'Please fill in every field.', 400);
    }
    if (mb_strlen($fName) > 100 || strlen($email) > 150) {
        errorResponse('VALIDATION', 'The name or email is too long.', 400);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        errorResponse('VALIDATION', 'Enter a valid email address.', 400);
    }
    if (strlen($pass) < 8) {
        errorResponse('VALIDATION', 'Use a password with at least 8 characters.', 400);
    }
    if (strlen($pass) > 72) {
        errorResponse('VALIDATION', 'The password can have at most 72 characters.', 400);
    }
    if ($pass !== $confirm) {
        errorResponse('VALIDATION', "The passwords don't match.", 400);
    }
    if (User::findByEmail($email)) {
        errorResponse('EMAIL_TAKEN', 'That email is already registered.', 409);
    }
 
    try {
        $id = User::create($fName, $email, $pass, 'Member');
    } catch (PDOException $e) {
        // Two sign-ups with the same email at the same moment hit the UNIQUE index.
        if ($e->getCode() === '23000') {
            errorResponse('EMAIL_TAKEN', 'That email is already registered.', 409);
        }
        throw $e;
    }
    User::logActivity($id, 'REGISTER');
    jsonResponse(User::toPublic(User::findById($id)), 201);
}
 
/** POST /auth/login (public): returns {token, user}. */
function login(array $params = []): void {
    $in = getJsonBody();
    $email = inputString($in, 'email');
    $pass  = is_string($in['password'] ?? null) ? $in['password'] : '';
 
    if ($email === '' || $pass === '') {
        errorResponse('VALIDATION', 'Enter your email and password.', 400);
    }
 
    $user = User::findByEmail($email);
    // Always run one hash check so a wrong email takes as long as a wrong password.
    $hash = $user ? $user['password'] : '$2y$10$EK2PeUkQF2ehkGw4zeegZuxKyUMe4IT5/vVJgbPBxaBr658yoF23i';
    $ok = password_verify($pass, $hash);
 
    if (!$user || !$ok) {
        errorResponse('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
    }
    if (strcasecmp($user['status'], 'Active') !== 0) {
        errorResponse('INACTIVE', 'This account is inactive. Please ask an administrator to restore it.', 403);
    }
 
    User::logActivity((int) $user['user_id'], 'LOGIN');
    jsonResponse([
        'token' => generateJWT($user),
        'user'  => User::toPublic($user),
    ]);
}
 
/** POST /auth/logout: records the action; the client throws the token away. */
function logout(array $params = []): void {
    $me = getCurrentUser();
    User::logActivity((int) $me['user_id'], 'LOGOUT');
    jsonResponse(['ok' => true]);
}
 