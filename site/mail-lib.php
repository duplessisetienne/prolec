<?php
// Shared helpers for the form handlers (send-enquiry.php, send-quote.php).
// Blocked from direct web access by .htaccess.

date_default_timezone_set('Africa/Johannesburg');

function reply(int $code, string $message, array $extra = []): void {
    http_response_code($code);
    echo json_encode(['ok' => $code === 200, 'message' => $message] + $extra);
    exit;
}

function loadConfig(): array {
    $file = __DIR__ . '/enquiry-config.php';
    if (!is_file($file)) reply(500, 'Form is not configured.');
    return require $file;
}

// Trimmed POST field, cut to $max characters (0 = no cap).
function field(string $name, int $max = 0): string {
    $v = trim((string)($_POST[$name] ?? ''));
    return $max > 0 ? mb_substr($v, 0, $max) : $v;
}

// Anything that goes into a header must be a single line.
function oneLine(string $v): string {
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}

// Normalise line endings to CRLF for email bodies.
function crlf(string $v): string {
    return str_replace("\n", "\r\n", str_replace(["\r\n", "\r"], "\n", $v));
}

// One request per IP per $seconds, plus a cap of $perHour per IP per hour.
function rateLimit(string $key, int $seconds, int $perHour): void {
    $file = sys_get_temp_dir() . '/prolec_' . $key . '_' . md5($_SERVER['REMOTE_ADDR'] ?? '');
    $now = time();
    $hits = is_file($file) ? array_filter(array_map('intval', explode(',', (string)@file_get_contents($file))), fn($t) => $t > $now - 3600) : [];
    if ($hits && $now - max($hits) < $seconds) reply(429, 'Please wait a moment before sending another request.');
    if (count($hits) >= $perHour) reply(429, 'Too many requests from this connection. Please call or WhatsApp us instead.');
    $hits[] = $now;
    @file_put_contents($file, implode(',', $hits), LOCK_EX);
}

/**
 * Send one email over authenticated SMTP (implicit TLS on 465, otherwise STARTTLS).
 * $attachments: list of ['path' => tmp file OR 'data' => string, 'name' => safe filename, 'type' => mime].
 * Attachments are read and encoded in chunks straight to the socket, never stored.
 */
function smtpSend(array $cfg, array $to, string $replyTo, string $replyName, string $subject, string $body, array $attachments = [], string $fromName = 'Pro-Lec Website'): void {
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
    stream_set_timeout($s, 60);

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
            throw new RuntimeException('SMTP ' . ($c === null ? 'reply' : strtok($c, ' ')) . ': ' . trim($r));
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
        'From: ' . $enc($fromName) . " <$from>",
        'To: ' . implode(', ', $to),
        'Reply-To: ' . $enc($replyName) . " <$replyTo>",
        'Subject: ' . $enc($subject),
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>',
        'MIME-Version: 1.0',
    ];
    // Body is base64-encoded: safe for any line length or character (SMTP caps lines at 998 bytes),
    // and base64 never produces a line starting with "." so no dot-stuffing is needed.
    $text = chunk_split(base64_encode(crlf($body)), 76, "\r\n");

    if (!$attachments) {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8';
        $headers[] = 'Content-Transfer-Encoding: base64';
        fwrite($s, implode("\r\n", $headers) . "\r\n\r\n" . $text . ".\r\n");
    } else {
        $b = 'b_' . bin2hex(random_bytes(12));
        $headers[] = "Content-Type: multipart/mixed; boundary=\"$b\"";
        fwrite($s, implode("\r\n", $headers) . "\r\n\r\nThis is a multi-part message in MIME format.\r\n"
            . "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . $text);
        foreach ($attachments as $a) {
            fwrite($s, "--$b\r\nContent-Type: {$a['type']}; name=\"{$a['name']}\"\r\n"
                . "Content-Transfer-Encoding: base64\r\n"
                . "Content-Disposition: attachment; filename=\"{$a['name']}\"\r\n\r\n");
            if (isset($a['data'])) {   // small generated attachment, e.g. a calendar file
                fwrite($s, chunk_split(base64_encode($a['data']), 76, "\r\n"));
                continue;
            }
            $fh = fopen($a['path'], 'rb');
            if (!$fh) throw new RuntimeException('cannot read upload');
            // 57 raw bytes -> one 76-char base64 line; read in multiples of 57.
            while (!feof($fh)) {
                $chunk = fread($fh, 57 * 1024);
                if ($chunk === '' || $chunk === false) break;
                fwrite($s, chunk_split(base64_encode($chunk), 76, "\r\n"));
            }
            fclose($fh);
        }
        fwrite($s, "--$b--\r\n.\r\n");
    }
    $cmd(null, 250);
    $cmd('QUIT', 221);
    fclose($s);
}
