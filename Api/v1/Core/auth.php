<?php
/**
 * Bookle - JWT creation/verification and role checks.
 * Needs: config.php (JWT_SECRET, JWT_EXPIRY), response.php, Models/user.php (User class).
 */
 
function b64urlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}
 
function b64urlDecode(string $data) {
    $b64 = strtr($data, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad) {
        $b64 .= str_repeat('=', 4 - $pad);
    }
    return base64_decode($b64, true);
}
 
/** Signed HS256 token holding user id, role and a 30-minute expiry (FR-02). */
function generateJWT(array $user): string {
    $now = time();
    $header  = b64urlEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload = b64urlEncode(json_encode([
        'sub'     => (int) $user['user_id'],
        'user_id' => (int) $user['user_id'],
        'role'    => $user['role'],
        'iat'     => $now,
        'exp'     => $now + JWT_EXPIRY,
    ]));
    $sig = b64urlEncode(hash_hmac('sha256', $header . '.' . $payload, JWT_SECRET, true));
    return $header . '.' . $payload . '.' . $sig;
}
 
/** Returns the payload when signature and expiry are valid, otherwise null. */
function verifyJWT(string $token): ?array {
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }
    list($h, $p, $s) = $parts;
    $header = json_decode((string) b64urlDecode($h), true);
    if (!is_array($header) || ($header['alg'] ?? '') !== 'HS256') {
        return null;
    }
    $expected = b64urlEncode(hash_hmac('sha256', $h . '.' . $p, JWT_SECRET, true));
    if (!hash_equals($expected, $s)) {
        return null;
    }
    $payload = json_decode((string) b64urlDecode($p), true);
    if (!is_array($payload) || !isset($payload['exp']) || (int) $payload['exp'] < time()) {
        return null;
    }
    return $payload;
}
 
function getBearerToken(): ?string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        foreach (apache_request_headers() as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                $header = $value;
                break;
            }
        }
    }
    if (preg_match('/^Bearer\s+(\S+)$/i', trim($header), $m)) {
        return $m[1];
    }
    return null;
}
 
/**
 * Verify the Bearer token and make sure the account still exists and is Active.
 * Sends 401 when anything is wrong (NFR-05). Returns the current user (no password).
 */
function authenticate(): array {
    $token = getBearerToken();
    if ($token === null) {
        errorResponse('UNAUTHORIZED', 'Please log in to continue.', 401);
    }
    $payload = verifyJWT($token);
    if ($payload === null) {
        errorResponse('UNAUTHORIZED', 'Your session has expired. Please log in again.', 401);
    }
    $user = User::findById((int) ($payload['user_id'] ?? 0));
    if (!$user || strcasecmp($user['status'], 'Active') !== 0) {
        errorResponse('UNAUTHORIZED', 'This account is no longer active.', 401);
    }
    $GLOBALS['CURRENT_USER'] = User::toPublic($user);
    return $GLOBALS['CURRENT_USER'];
}
 
/** 403 unless the logged-in user's role (read from the database) is allowed (NFR-04). */
function requireRole(array $roles): void {
    $user = getCurrentUser();
    if (!in_array($user['role'], $roles, true)) {
        errorResponse('FORBIDDEN', 'You do not have permission to do this.', 403);
    }
}
 
/** The verified user: user_id, fName, email, role, status, dateRegister. */
function getCurrentUser(): array {
    if (!isset($GLOBALS['CURRENT_USER'])) {
        authenticate();
    }
    return $GLOBALS['CURRENT_USER'];
}
 