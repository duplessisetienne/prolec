<?php
// General enquiry form handler for contact.html (runs on HostAfrica; GitHub Pages cannot run PHP).
// Sends the enquiry through authenticated SMTP from a mailbox on the domain. Settings live in
// enquiry-config.php, which the deploy workflow writes from GitHub secrets (never committed).

require __DIR__ . '/mail-lib.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    reply(405, 'Method not allowed.');
}
$cfg = loadConfig();

// Honeypot: pretend success so bots don't retry.
if (!empty($_POST['_gotcha'])) reply(200, 'Sent.');

$name    = oneLine(field('name', 100));
$phone   = oneLine(field('phone', 40));
$email   = oneLine(field('email', 150));
$type    = oneLine(field('enquiry_type', 60));
$message = field('message', 5000);

if ($name === '' || $phone === '' || $type === '' || $message === ''
    || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(422, 'Please complete all fields with a valid email address.');
}

rateLimit('enq', 30, 10);

$subject = "Website enquiry: $type - $name";
$body = "New enquiry from prolecconstruction.co.za\n\n"
      . "Name:    $name\n"
      . "Phone:   $phone\n"
      . "Email:   $email\n"
      . "Type:    $type\n"
      . "Sent:    " . date('Y-m-d H:i') . "\n\n"
      . "Message:\n" . $message . "\n";

$recipients = array_filter(array_map('trim', explode(',', $cfg['to'])));

try {
    smtpSend($cfg, $recipients, $email, $name, $subject, $body);
} catch (Throwable $e) {
    error_log('Pro-Lec enquiry mail failed: ' . $e->getMessage());
    reply(502, 'Message could not be sent.');
}
reply(200, 'Sent.');
