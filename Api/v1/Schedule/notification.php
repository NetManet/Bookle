<?php

//successful notif
function notifyBookIssued(array $loan): bool {
    $subject = 'Bookle: "' . $loan['title'] . '" has been issued to you';
    $body = '<p>Hi ' . htmlspecialchars($loan['fName']) . ',</p>'
          . '<p>"' . htmlspecialchars($loan['title']) . '" by ' . htmlspecialchars($loan['author'])
          . ' has been issued to you. It is due back on ' . htmlspecialchars($loan['dueDate']) . '.</p>'
          . '<p>Enjoy the book!</p>';
    return sendEmail($loan['email'], $loan['fName'], $subject, $body);
}


//overdue
function getOverdueLoans(): array {
    $today = date('Y-m-d');
    $rows = array_filter(Borrow::getAll(), function ($r) use ($today) {
        return $r['status'] === 'Borrowed' && $r['dueDate'] < $today;
    });
    usort($rows, function ($a, $b) {
        return strcmp($a['dueDate'], $b['dueDate']); // oldest due date first
    });
    return array_values($rows);
}

function sendOverdueReminders(): array {
    $overdue = getOverdueLoans();
    $sent = 0;
    $failed = 0;

    foreach ($overdue as $loan) {
        $daysOverdue = (int) floor((strtotime(date('Y-m-d')) - strtotime($loan['dueDate'])) / 86400);
        $subject = 'Bookle: "' . $loan['title'] . '" is overdue';
        $body = '<p>Hi ' . htmlspecialchars($loan['fName']) . ',</p>'
              . '<p>"' . htmlspecialchars($loan['title']) . '" by ' . htmlspecialchars($loan['author'])
              . ' was due on ' . htmlspecialchars($loan['dueDate']) . ' and is now '
              . $daysOverdue . ' day(s) overdue.</p>'
              . '<p>Please return it to the library as soon as you can.</p>';

        if (sendEmail($loan['email'], $loan['fName'], $subject, $body)) {
            $sent++;
        } else {
            $failed++;
        }
    }

    return ['sent' => $sent, 'failed' => $failed, 'total' => count($overdue)];
}