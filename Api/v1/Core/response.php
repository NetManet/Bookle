<?php
/**
 * Bookle - standard JSON responses and request helpers.
 * Needs: nothing.
 */
 
function jsonResponse($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    if ($status !== 204) {
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    exit;
}
 
/** Standard error format: {"error":{"code":"NOT_FOUND","message":"Book not found"}} */
function errorResponse(string $code, string $message, int $status = 400): void {
    jsonResponse(['error' => ['code' => $code, 'message' => $message]], $status);
}
 
/* ----- Request helpers used by the controllers ----- */
 
/** Read the JSON request body as an array ([] when empty). */
function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        errorResponse('INVALID_JSON', 'The request body must be valid JSON.', 400);
    }
    return $data;
}
 
/** The {id} from the URL as a positive integer. */
function routeId(array $params): int {
    $id = $params['id'] ?? '';
    if (!ctype_digit((string) $id) || (int) $id < 1) {
        errorResponse('VALIDATION', 'Invalid id.', 400);
    }
    return (int) $id;
}
 
/** Trimmed string from a decoded JSON body ('' when missing or not a scalar). */
function inputString(array $data, string $key): string {
    $v = $data[$key] ?? '';
    return is_scalar($v) ? trim((string) $v) : '';
}
 