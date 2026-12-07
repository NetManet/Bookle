<?php
/**
 * Bookle - users and activity_logs database operations.
 * Needs: database.php (getDB).
 *
 * Written as a class with static methods so create(), findById() etc. do not
 * clash with the same names in book.php and borrow.php.
 */
class User {
    const ROLES = ['Member', 'Librarian', 'Admin'];
 
    /** Remove the password hash before a user row leaves the API. */
    public static function toPublic(?array $row): ?array {
        if ($row === null) {
            return null;
        }
        return [
            'user_id'      => (int) $row['user_id'],
            'fName'        => $row['fName'],
            'email'        => $row['email'],
            'role'         => $row['role'],
            'status'       => $row['status'],
            'dateRegister' => $row['dateRegister'],
        ];
    }
 
    public static function findByEmail(string $email): ?array {
        $st = getDB()->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
        $st->execute([$email]);
        $row = $st->fetch();
        return $row ?: null;
    }
 
    public static function findById(int $id): ?array {
        $st = getDB()->prepare('SELECT * FROM users WHERE user_id = ? LIMIT 1');
        $st->execute([$id]);
        $row = $st->fetch();
        return $row ?: null;
    }
 
    /** Is the email used by a different account? */
    public static function emailTaken(string $email, int $exceptId = 0): bool {
        $st = getDB()->prepare('SELECT 1 FROM users WHERE email = ? AND user_id <> ? LIMIT 1');
        $st->execute([$email, $exceptId]);
        return (bool) $st->fetchColumn();
    }
 
    /** Create an account (bcrypt hash, NFR-03). Returns the new user_id. */
    public static function create(string $fName, string $email, string $password, string $role = 'Member'): int {
        $st = getDB()->prepare('INSERT INTO users (fName, email, password, role, status) VALUES (?, ?, ?, ?, ?)');
        $st->execute([$fName, $email, password_hash($password, PASSWORD_BCRYPT), $role, 'Active']);
        return (int) getDB()->lastInsertId();
    }
 
    /** All accounts, no passwords. */
    public static function listUsers(): array {
        $rows = getDB()->query('SELECT user_id, fName, email, role, status, dateRegister FROM users ORDER BY user_id')->fetchAll();
        return array_map(function ($r) { return self::toPublic($r); }, $rows);
    }
 
    public static function listMembers(): array {
        $rows = getDB()->query("SELECT user_id, fName, email, role, status, dateRegister FROM users WHERE role = 'Member' ORDER BY fName")->fetchAll();
        return array_map(function ($r) { return self::toPublic($r); }, $rows);
    }
 
    /** One account, only if it is a Member. */
    public static function findMember(int $id): ?array {
        $row = self::findById($id);
        return ($row && $row['role'] === 'Member') ? $row : null;
    }
 
    public static function updateMember(int $id, string $fName, string $email): void {
        $st = getDB()->prepare("UPDATE users SET fName = ?, email = ? WHERE user_id = ? AND role = 'Member'");
        $st->execute([$fName, $email, $id]);
    }
 
    /** Throws PDOException (SQLSTATE 23000) when other tables still reference the member. */
    public static function deleteMember(int $id): void {
        $st = getDB()->prepare("DELETE FROM users WHERE user_id = ? AND role = 'Member'");
        $st->execute([$id]);
    }
 
    /** $status is 'Active' or 'Inactive'. */
    public static function setStatus(int $id, string $status): void {
        $st = getDB()->prepare('UPDATE users SET status = ? WHERE user_id = ?');
        $st->execute([$status, $id]);
    }
 
    public static function resetPassword(int $id, string $newPassword): void {
        $st = getDB()->prepare('UPDATE users SET password = ? WHERE user_id = ?');
        $st->execute([password_hash($newPassword, PASSWORD_BCRYPT), $id]);
    }
 
    public static function changeRole(int $id, string $role): void {
        $st = getDB()->prepare('UPDATE users SET role = ? WHERE user_id = ?');
        $st->execute([$role, $id]);
    }
 
    /** Write one row to activity_logs. A logging problem never breaks the real action. */
    public static function logActivity(?int $userId, string $actionType): void {
        try {
            $st = getDB()->prepare('INSERT INTO activity_logs (user_id, action_type) VALUES (?, ?)');
            $st->execute([$userId, $actionType]);
        } catch (Throwable $e) {
            error_log('Bookle logActivity failed: ' . $e->getMessage());
        }
    }
 
    /** Activity log, newest first, with the user's name. */
    public static function getLogs(): array {
        $sql = "SELECT l.log_id, l.user_id, COALESCE(u.fName, 'Deleted account') AS fName, u.email,
                       l.action_type, l.timestamp
                FROM activity_logs l
                LEFT JOIN users u ON u.user_id = l.user_id
                ORDER BY l.timestamp DESC, l.log_id DESC";
        return getDB()->query($sql)->fetchAll();
    }
}
 