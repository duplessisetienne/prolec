<?php
// Quote request handler for quote.html (runs on HostAfrica; GitHub Pages cannot run PHP).
// Emails the full brief, with any plans/photos and a calendar file for the requested site visit,
// to the Pro-Lec inbox, and sends the customer a receipt with the lead reference.
// Uploaded files are validated and attached straight from PHP's temporary upload area;
// they are never saved on the website (POPIA).

require __DIR__ . '/mail-lib.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');

const MAX_FILES      = 10;
const MAX_FILE_BYTES = 15 * 1024 * 1024;   // per file
const MAX_TOTAL      = 40 * 1024 * 1024;   // all files together
const MAX_TEXT       = 20000;              // sanity cap on the description (about 3,500 words)
// Allowed: extension => detected MIME type
const ALLOWED = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png'];
// Site visit time slots: value => [label, start hour, end hour, allowed weekdays (ISO 1=Mon..7=Sun)]
const SLOTS = [
    'morning'   => ['Morning (08:00-12:00)', 8, 12, [1, 2, 3, 4, 5]],
    'afternoon' => ['Afternoon (12:00-17:00)', 12, 17, [1, 2, 3, 4, 5]],
    'saturday'  => ['Saturday morning (08:00-12:00)', 8, 12, [6]],
];

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    reply(405, 'Method not allowed.');
}

// If the upload is bigger than PHP's post_max_size, PHP silently drops all fields.
function iniBytes(string $v): int {
    $n = (int)$v; $u = strtolower(substr(trim($v), -1));
    return $u === 'g' ? $n << 30 : ($u === 'm' ? $n << 20 : ($u === 'k' ? $n << 10 : $n));
}
$len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
$postMax = iniBytes((string)ini_get('post_max_size'));   // 0 means no limit
if (($postMax > 0 && $len > $postMax) || ($len > 0 && !$_POST && !$_FILES)) {
    reply(413, 'Your files are too large to send together. Please send up to 40 MB in total, or paste a link instead.');
}

$cfg = loadConfig();

// Honeypot: pretend success so bots don't retry.
if (!empty($_POST['_gotcha'])) reply(200, 'Sent.', ['reference' => 'PL-000000-0000']);

// ---- Fields -------------------------------------------------------------------------------
$name        = oneLine(field('name', 100));
$address     = oneLine(field('address', 300));
// Optional map pin (decimal degrees). Ignored unless it is a valid point in or near South Africa.
$lat = field('lat', 20); $lng = field('lng', 20);
$pin = null;
if (is_numeric($lat) && is_numeric($lng) && (float)$lat >= -35.5 && (float)$lat <= -21.5
    && (float)$lng >= 15.5 && (float)$lng <= 33.5) {
    $pin = [round((float)$lat, 6), round((float)$lng, 6)];
}
$mapUrl = 'https://www.google.com/maps/search/?api=1&query='
        . ($pin ? $pin[0] . ',' . $pin[1] : rawurlencode($address));
// Short place name for subjects: the address up to the second comma (e.g. "12 Main Rd, Somerset West")
$place = implode(',', array_slice(explode(',', $address), 0, 2));
if (mb_strlen($place) > 60) $place = mb_substr($place, 0, 57) . '...';
$phone       = oneLine(field('phone', 40));
$email       = oneLine(field('email', 150));
$description = field('description');
$workType    = oneLine(field('work_type', 60));
$start       = oneLine(field('start', 60));
$areas       = field('areas', 1000);
$dimensions  = field('dimensions', 2000);
$finishes    = field('finishes', 1000);
$link        = oneLine(field('files_link', 500));

if ($name === '' || $address === '' || $phone === '' || $description === ''
    || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(422, 'Please complete all required fields with a valid email address.');
}
if (mb_strlen($description) > MAX_TEXT) {
    reply(422, 'Your project description is very long. Please shorten it or attach it as a PDF.');
}
if ($link !== '' && (!filter_var($link, FILTER_VALIDATE_URL) || !preg_match('#^https?://#i', $link))) {
    reply(422, 'Please paste a full link to your files, starting with https://');
}

// ---- Preferred site visit -----------------------------------------------------------------
// Returns null when not given; replies 422 when invalid.
function visit(string $dateField, string $slotField, string $label): ?array {
    $d = field($dateField, 10);
    $s = field($slotField, 20);
    if ($d === '' && $s === '') return null;
    if ($d === '' || !isset(SLOTS[$s])) reply(422, "Please choose both a date and a time slot for your $label, or leave both empty.");
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $d, new DateTimeZone('Africa/Johannesburg'));
    if (!$date || $date->format('Y-m-d') !== $d) reply(422, "Please choose a valid date for your $label.");
    $today = new DateTimeImmutable('today', new DateTimeZone('Africa/Johannesburg'));
    if ($date <= $today) reply(422, "Please choose a date from tomorrow onwards for your $label.");
    if ($date > $today->modify('+6 months')) reply(422, "Please choose a date within the next 6 months for your $label.");
    [$slotLabel, $from, $to, $days] = SLOTS[$s];
    if (!in_array((int)$date->format('N'), $days, true)) {
        reply(422, $s === 'saturday'
            ? "The Saturday morning slot is only available on Saturdays ($label)."
            : "Weekday slots are Monday to Friday. For Saturdays choose Saturday morning; we don't do visits on Sundays ($label).");
    }
    return [
        'text'  => $date->format('D j M Y') . ', ' . $slotLabel,
        'start' => $date->setTime($from, 0),
        'end'   => $date->setTime($to, 0),
    ];
}
$visit1 = visit('visit_date', 'visit_slot', 'preferred site visit');
$visit2 = visit('visit2_date', 'visit2_slot', 'second choice');
if (!$visit1 && $visit2) { $visit1 = $visit2; $visit2 = null; }

// ---- Files --------------------------------------------------------------------------------
$files = [];
$up = $_FILES['files'] ?? null;
if ($up && is_array($up['name'])) {
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $total = 0;
    foreach ($up['name'] as $i => $orig) {
        $err = $up['error'][$i];
        if ($err === UPLOAD_ERR_NO_FILE) continue;
        $label = '"' . mb_substr(oneLine((string)$orig), 0, 60) . '"';
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            reply(413, "$label is too large. Each file can be up to 15 MB.");
        }
        if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($up['tmp_name'][$i])) {
            reply(400, "$label could not be uploaded. Please try again.");
        }
        if (count($files) >= MAX_FILES) reply(413, 'Please attach no more than ' . MAX_FILES . ' files.');

        $tmp  = $up['tmp_name'][$i];
        $size = (int)filesize($tmp);
        $ext  = strtolower(pathinfo((string)$orig, PATHINFO_EXTENSION));
        $mime = $finfo->file($tmp);

        if ($size <= 0) reply(400, "$label is empty.");
        if ($size > MAX_FILE_BYTES) reply(413, "$label is too large. Each file can be up to 15 MB.");
        $total += $size;
        if ($total > MAX_TOTAL) reply(413, 'Your files add up to more than 40 MB. Please send fewer files, or paste a link instead.');

        // Extension, detected content type and actual content must all agree.
        $ok = isset(ALLOWED[$ext]) && ALLOWED[$ext] === $mime;
        if ($ok && $mime === 'application/pdf') {
            $ok = file_get_contents($tmp, false, null, 0, 5) === '%PDF-';
        } elseif ($ok) {
            $img = @getimagesize($tmp);
            $ok = $img && $img['mime'] === $mime && $img[0] > 0 && $img[1] > 0;
        }
        if (!$ok) reply(415, "$label is not an accepted file. Please attach PDF, JPG or PNG files only.");

        $files[] = ['path' => $tmp, 'ext' => $ext === 'jpeg' ? 'jpg' : $ext, 'type' => $mime, 'orig' => (string)$orig, 'size' => $size];
    }
}

rateLimit('quote', 60, 5);

// ---- Lead reference and safe attachment names ---------------------------------------------
$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I to avoid misreading
$code = '';
for ($i = 0; $i < 4; $i++) $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
$ref = 'PL-' . date('ymd') . '-' . $code;

$attachments = [];
$fileLines = [];
foreach ($files as $n => $f) {
    $slug = strtolower(preg_replace('/[^A-Za-z0-9]+/', '-', pathinfo($f['orig'], PATHINFO_FILENAME)));
    $slug = trim(substr($slug, 0, 40), '-') ?: 'file';
    $safe = sprintf('%s-%d-%s.%s', $ref, $n + 1, $slug, $f['ext']);
    $attachments[] = ['path' => $f['path'], 'name' => $safe, 'type' => $f['type']];
    $fileLines[] = sprintf('  %d. %s (%s)', $n + 1, $safe, $f['size'] < 1048576 ? max(1, (int)ceil($f['size'] / 1024)) . ' KB' : number_format($f['size'] / 1048576, 1) . ' MB');
}

// ---- Calendar file for the requested site visit (tentative, for Pro-Lec only) -------------
function icsText(string $v): string {
    return str_replace(["\\", ";", ",", "\r\n", "\n", "\r"], ["\\\\", "\\;", "\\,", "\\n", "\\n", "\\n"], $v);
}
function icsFold(string $line): string {   // lines over 75 octets are folded
    $out = '';
    while (strlen($line) > 75) {
        $cut = 75;
        while ($cut > 0 && (ord($line[$cut]) & 0xC0) === 0x80) $cut--;   // don't split a UTF-8 character
        $out .= substr($line, 0, $cut) . "\r\n ";
        $line = substr($line, $cut);
    }
    return $out . $line . "\r\n";
}
if ($visit1) {
    $utc = new DateTimeZone('UTC');
    $notes = "Customer: $name\nPhone: $phone\nEmail: $email\nAddress: $address\nMap: $mapUrl\n"
           . ($workType !== '' ? "Type of work: $workType\n" : '')
           . "\nRequested by the customer on the website. NOT CONFIRMED: contact the customer to confirm.\nFull brief: see the email for $ref.";
    $lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pro-Lec//Website quote form//EN', 'METHOD:PUBLISH', 'CALSCALE:GREGORIAN'];
    foreach (array_filter([1 => $visit1, 2 => $visit2]) as $n => $v) {
        $summary = "Site visit request $ref" . ($n === 2 ? ' (2nd choice)' : '') . " - $place - $name";
        $lines = array_merge($lines, [
            'BEGIN:VEVENT',
            "UID:$ref-$n@prolecconstruction.co.za",
            'DTSTAMP:' . gmdate('Ymd\THis\Z'),
            'DTSTART:' . $v['start']->setTimezone($utc)->format('Ymd\THis\Z'),
            'DTEND:' . $v['end']->setTimezone($utc)->format('Ymd\THis\Z'),
            'SUMMARY:' . icsText($summary),
            'LOCATION:' . icsText($address),
            ...($pin ? ['GEO:' . $pin[0] . ';' . $pin[1]] : []),
            'DESCRIPTION:' . icsText($notes),
            'STATUS:TENTATIVE',
            'TRANSP:TRANSPARENT',
            'END:VEVENT',
        ]);
    }
    $lines[] = 'END:VCALENDAR';
    $attachments[] = [
        'data' => implode('', array_map('icsFold', $lines)),
        'name' => "$ref-site-visit.ics",
        'type' => 'text/calendar; charset=UTF-8; method=PUBLISH',
    ];
}

// ---- Lead email to Pro-Lec (fixed layout so it is easy to read and parse) -----------------
$opt = fn(string $v) => $v === '' ? '(not given)' : $v;
$block = fn(string $v) => $v === '' ? "(not given)\n" : $v . "\n";

$summary = $workType !== '' ? $workType : 'Project';
$subject = "Quote request $ref: $summary in $place - $name";
$body = "PRO-LEC QUOTE REQUEST\n"
      . "Reference:    $ref\n"
      . "Received:     " . date('Y-m-d H:i') . "\n"
      . "Source:       prolecconstruction.co.za/quote.html\n\n"
      . "SITE VISIT REQUESTED (not confirmed)\n"
      . "1st choice:   " . ($visit1 ? $visit1['text'] : '(not given)') . "\n"
      . "2nd choice:   " . ($visit2 ? $visit2['text'] : '(not given)') . "\n"
      . ($visit1 ? "Calendar:     $ref-site-visit.ics attached (tentative)\n" : '') . "\n"
      . "CUSTOMER\n"
      . "Name:         $name\n"
      . "Phone:        $phone\n"
      . "Email:        $email\n"
      . "Address:      $address\n"
      . "Map:          $mapUrl" . ($pin ? " (pinned on the map by the customer)" : " (address search)") . "\n\n"
      . "PROJECT\n"
      . "Type of work: " . $opt($workType) . "\n"
      . "Start:        " . $opt($start) . "\n\n"
      . "Description:\n" . $description . "\n\n"
      . "Rooms / areas:\n" . $block($areas) . "\n"
      . "Known dimensions:\n" . $block($dimensions) . "\n"
      . "Preferred finishes:\n" . $block($finishes) . "\n"
      . "FILES (" . count($files) . " attached)\n"
      . ($fileLines ? implode("\n", $fileLines) : '  none') . "\n"
      . "Link to files: " . $opt($link) . "\n\n"
      . "No estimate or quote has been sent to the customer. They received an automatic receipt with the reference only.\n";

$recipients = array_filter(array_map('trim', explode(',', $cfg['to'])));
try {
    smtpSend($cfg, $recipients, $email, $name, $subject, $body, $attachments);
} catch (Throwable $e) {
    error_log("Pro-Lec quote mail $ref failed: " . $e->getMessage());
    reply(502, 'Your request could not be sent. Please try again, or call or WhatsApp us.');
}

// ---- Receipt to the customer ---------------------------------------------------------------
// Only the reference, a cleaned first name and the chosen visit slot go back, so the form
// can't be used to send arbitrary text to arbitrary addresses. A failed receipt does not fail
// the request.
$first = preg_replace("/[^\\p{L} '\\-]/u", '', explode(' ', $name)[0] ?? '');
$first = mb_substr(trim($first), 0, 30);
$receipt = "Hi" . ($first !== '' ? " $first" : '') . ",\n\n"
    . "Thank you for your quote request. We've received it, along with any files you sent.\n\n"
    . "Your reference: $ref\n\n"
    . ($visit1
        ? "Requested site visit: " . $visit1['text'] . ($visit2 ? "\nSecond choice: " . $visit2['text'] : '') . "\n"
          . "This is a request. We'll contact you to confirm the visit.\n\n"
        : '')
    . "Our team will review your project and contact you during business hours "
    . "(Mon-Sat 07:00-17:30) to discuss the next steps.\n\n"
    . "This is an automatic receipt, not a quotation.\n\n"
    . "Need us urgently? Call 063 804 8504 (24-hour emergency standby) or WhatsApp us on the same number.\n\n"
    . "Pro-Lec Electrical & Construction\n"
    . "050 215 6726 | https://prolecconstruction.co.za\n";
try {
    smtpSend($cfg, [$email], $cfg['smtp_user'], 'Pro-Lec Electrical & Construction',
        "We've received your quote request ($ref)", $receipt, [], 'Pro-Lec Electrical & Construction');
} catch (Throwable $e) {
    error_log("Pro-Lec quote receipt $ref failed: " . $e->getMessage());
}

reply(200, 'Sent.', ['reference' => $ref, 'visit' => $visit1 ? $visit1['text'] : null]);
