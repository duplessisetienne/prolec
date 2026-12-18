<?php
// Enquiry form handler for contact.html (runs on HostAfrica; GitHub Pages cannot run PHP).
// Sends the enquiry through authenticated SMTP from a mailbox on the domain, so Gmail
// and others accept it. Settings live in enquiry-config.php, which the deploy workflow
// writes from GitHub secrets; it is never committed (the repo is public).

date_default_timezone_set('Africa/Johannesburg');
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');

function reply(int $code, string $message): void {
    http_response_code($code);
    echo json_encode(['ok' => $code === 200, 'message' => $message]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    reply(405, 'Method not allowed.');
}

$configFile = __DIR__ . '/enquiry-config.php';
if (!is_file($configFile)) reply(500, 'Form is not configured.');
$cfg = require $configFile;

// Honeypot: pretend success so bots don't retry.
if (!empty($_POST['_gotcha'])) reply(200, 'Sent.');

function field(string $name, int $max): string {
    $v = trim((string)($_POST[$name] ?? ''));
    return mb_substr($v, 0, $max);
}
// Anything that goes into a header must be a single line.
function oneLine(string $v): string {
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}

$name    = oneLine(field('name', 100));
$phone   = oneLine(field('phone', 40));
$email   = oneLine(field('email', 150));
$type    = oneLine(field('enquiry_type', 60));
$message = field('message', 5000);

if ($name === '' || $phone === '' || $type === '' || $message === ''
    || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(422, 'Please complete all fields with a valid email address.');
}

// Basic rate limit: one enquiry per IP every 30 seconds.
$ipKey = sys_get_temp_dir() . '/prolec_enq_' . md5($_SERVER['REMOTE_ADDR'] ?? '');
if (is_file($ipKey) && time() - filemtime($ipKey) < 30) {
    reply(429, 'Please wait a moment before sending another message.');
}
@touch($ipKey);

$subject = "Website enquiry: $type - $name";
$body = "New enquiry from prolecconstruction.co.za\r\n\r\n"
      . "Name:    $name\r\n"
      . "Phone:   $phone\r\n"
      . "Email:   $email\r\n"
      . "Type:    $type\r\n"
      . "Sent:    " . date('Y-m-d H:i') . "\r\n\r\n"
      . "Message:\r\n" . str_replace(["\r\n", "\r"], "\n", $message) . "\r\n";
$body = str_replace("\n", "\r\n", str_replace("\r\n", "\n", $body));

$recipients = array_filter(array_map('trim', explode(',', $cfg['to'])));

try {
    smtpSend($cfg, $recipients, $email, $name, $subject, $body);
} catch (Throwable $e) {
    error_log('Pro-Lec enquiry mail failed: ' . $e->getMessage());
    reply(502, 'Message could not be sent.');
}
reply(200, 'Sent.');

// Minimal SMTP client: implicit TLS on 465 (or STARTTLS on 587), AUTH LOGIN.
function smtpSend(array $cfg, array $to, string $replyTo, string $replyName, string $subject, string $body): void {
    $port = (int)($cfg['smtp_port'] ?? 465);
    $host = $cfg['smtp_host'];
    $remote = ($port === 465 ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    // smtp_insecure is only for local testing against a self-signed test server.
    $verify = empty($cfg['smtp_insecure']);
    $ctx = stream_context_create(['ssl' => [
        'peer_name' => $host, 'verify_peer' => $verify, 'verify_peer_name' => $verify,
    ]]);
    $s = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$s) throw new RuntimeException("connect $remote: $errstr");
    stream_set_timeout($s, 15);

    $read = function () use ($s): string {
        $data = '';
        while (($line = fgets($s, 515)) !== false) {
            $data .= $line;
            if (isset($line[3]) && $line[3] === ' ') break;
        }
        return $data;
    };
    $cmd = function (?string $c, int $expect) use ($s, $read): string {
        if ($c !== null) fwrite($s, $c . "\r\n");
        $r = $read();
        if ((int)substr($r, 0, 3) !== $expect) {
            throw new RuntimeException('SMTP ' . ($c === null ? 'greeting' : strtok($c, ' ')) . ': ' . trim($r));
        }
        return $r;
    };

    $helo = $_SERVER['SERVER_NAME'] ?? 'localhost';
    $cmd(null, 220);
    $cmd("EHLO $helo", 250);
    if ($port !== 465) {
        $cmd('STARTTLS', 220);
        if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            throw new RuntimeException('STARTTLS failed');
        }
        $cmd("EHLO $helo", 250);
    }
    $cmd('AUTH LOGIN', 334);
    $cmd(base64_encode($cfg['smtp_user']), 334);
    $cmd(base64_encode($cfg['smtp_pass']), 235);

    $from = $cfg['smtp_user'];
    $cmd("MAIL FROM:<$from>", 250);
    foreach ($to as $rcpt) $cmd("RCPT TO:<$rcpt>", 250);
    $cmd('DATA', 354);

    $enc = fn(string $t) => '=?UTF-8?B?' . base64_encode($t) . '?=';
    $headers = [
        'Date: ' . date('r'),
        'From: ' . $enc('Pro-Lec Website') . " <$from>",
        'To: ' . implode(', ', $to),
        'Reply-To: ' . $enc($replyName) . " <$replyTo>",
        'Subject: ' . $enc($subject),
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ];
    // Dot-stuffing: a line starting with "." must be doubled.
    $data = implode("\r\n", $headers) . "\r\n\r\n" . preg_replace('/^\./m', '..', $body);
    fwrite($s, $data . "\r\n.\r\n");
    $cmd(null, 250);
    $cmd('QUIT', 221);
    fclose($s);
}
