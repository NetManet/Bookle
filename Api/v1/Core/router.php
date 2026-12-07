<?php
/**
 * Bookle - route table and dispatcher.
 * Needs: config.php (API_BASE), response.php, auth.php.
 *
 * addRoute($method, $path, $handler, $roles):
 *   $roles = null        -> public (register, login)
 *   $roles = []          -> any logged-in user
 *   $roles = ['Admin']   -> only those roles
 * Handlers are called as handler(array $params) with the {id} etc. from the path.
 */
 
$GLOBALS['BOOKLE_ROUTES'] = [];
 
function addRoute(string $method, string $path, $handler, ?array $roles = null): void {
    $segments = explode('/', trim($path, '/'));
    $regexParts = [];
    $dynamic = false;
    foreach ($segments as $seg) {
        if (preg_match('/^\{([a-zA-Z_]+)\}$/', $seg, $m)) {
            $regexParts[] = '(?P<' . $m[1] . '>[^/]+)';
            $dynamic = true;
        } else {
            $regexParts[] = preg_quote($seg, '#');
        }
    }
    $GLOBALS['BOOKLE_ROUTES'][] = [
        'method'  => strtoupper($method),
        'regex'   => '#^/' . implode('/', $regexParts) . '$#',
        'handler' => $handler,
        'roles'   => $roles,
        'dynamic' => $dynamic,
    ];
}
 
/** The part of the URL after /api/v1, e.g. "/books/5". */
function getRequestPath(): ?string {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    if (!is_string($path)) {
        return null;
    }
    $pos = stripos($path, API_BASE);
    if ($pos === false) {
        return null;
    }
    $rest = trim(substr($path, $pos + strlen(API_BASE)), '/');
    return '/' . $rest;
}
 
function dispatch(): void {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $path = getRequestPath();
    if ($path === null) {
        errorResponse('NOT_FOUND', 'Route not found.', 404);
    }
 
    // Fixed paths (/books/search) are tried before /books/{id}.
    $routes = $GLOBALS['BOOKLE_ROUTES'];
    $ordered = array_merge(
        array_filter($routes, function ($r) { return !$r['dynamic']; }),
        array_filter($routes, function ($r) { return $r['dynamic']; })
    );
 
    $allowed = [];
    foreach ($ordered as $route) {
        if (!preg_match($route['regex'], $path, $m)) {
            continue;
        }
        if ($route['method'] !== $method) {
            $allowed[] = $route['method'];
            continue;
        }
        $params = [];
        foreach ($m as $key => $value) {
            if (is_string($key)) {
                $params[$key] = rawurldecode($value);
            }
        }
        // Verify JWT and role before running the handler (NFR-04)
        if ($route['roles'] !== null) {
            authenticate();
            if (count($route['roles']) > 0) {
                requireRole($route['roles']);
            }
        }
        if (!is_callable($route['handler'])) {
            errorResponse('NOT_IMPLEMENTED', 'This endpoint is not available yet.', 501);
        }
        call_user_func($route['handler'], $params);
        return;
    }
 
    if ($allowed) {
        header('Allow: ' . implode(', ', array_unique($allowed)));
        errorResponse('METHOD_NOT_ALLOWED', 'Method not allowed for this route.', 405);
    }
    errorResponse('NOT_FOUND', 'No such endpoint: ' . $method . ' ' . $path, 404);
}
 