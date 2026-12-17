<?php

function listOverdue(array $params = []): void {
    jsonResponse(getOverdueLoans());
}

function sendReminders(array $params = []): void {
    $result = sendOverdueReminders();
    User::logActivity((int) getCurrentUser()['user_id'], 'REMINDERS_SENT');
    jsonResponse($result);
}