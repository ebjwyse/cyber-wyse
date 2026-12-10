<?php
/**
 * Plain English — server proxy.
 * Receives {text, kind, situation} from plainenglish.html, asks Claude for a
 * structured plain-language explanation, returns {result:{...}} as JSON.
 *
 * Setup (three files, all in the same folder as plainenglish.html):
 *   1. plainenglish.php          — this file
 *   2. plainenglish-key.php      — contains your key; see the template provided
 *   3. .htaccess                 — blocks browsers from reading the key file
 * Nothing is logged or stored. A small per-IP throttle stops one visitor running up the bill.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$model     = 'claude-sonnet-5-5';       // change to whatever model you're using for the rest of the site
$maxChars  = 12000;                      // matches the textarea limit
$perMinute = 6;                          // requests per IP per minute
// ---- key ----
$apiKey = getenv('ANTHROPIC_API_KEY') ?: '';
if (!$apiKey && is_readable(__DIR__ . '/plainenglish-key.php')) { include __DIR__ . '/plainenglish-key.php'; $apiKey = defined('ANTHROPIC_API_KEY') ? ANTHROPIC_API_KEY : ''; }
if (!$apiKey) { http_response_code(500); echo json_encode(['error' => 'Server is not configured with an API key.']); exit; }

// ---- method / body ----
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); exit; }
$body = json_decode(file_get_contents('php://input'), true);
$text = isset($body['text']) ? trim((string)$body['text']) : '';
$kind = isset($body['kind']) ? substr(preg_replace('/[^a-z ]/', '', strtolower((string)$body['kind'])), 0, 30) : 'not sure';
$situation = isset($body['situation']) ? substr(trim((string)$body['situation']), 0, 200) : '';
if (strlen($text) < 40) { http_response_code(400); echo json_encode(['error' => 'Paste a bit more text.']); exit; }
if (strlen($text) > $maxChars) { http_response_code(400); echo json_encode(['error' => 'That is longer than the limit — paste the part you need explained.']); exit; }

// ---- tiny per-IP throttle (temp file, no PII beyond a hashed IP) ----
$ip = $_SERVER['REMOTE_ADDR'] ?? '0';
$bucket = sys_get_temp_dir() . '/plainenglish_' . hash('sha256', $ip . date('YmdHi')) . '.cnt';
$n = is_file($bucket) ? (int)file_get_contents($bucket) : 0;
if ($n >= $perMinute) { http_response_code(429); echo json_encode(['error' => 'Too many requests — give it a minute.']); exit; }
file_put_contents($bucket, $n + 1);
// opportunistic cleanup of old buckets
foreach (glob(sys_get_temp_dir() . '/plainenglish_*.cnt') as $f) { if (filemtime($f) < time() - 180) @unlink($f); }

// ---- prompt ----
$system = <<<SYS
You explain confusing official letters to an ordinary person in plain English. You are a translator, not an advisor.

The most important rule: your explanation must be SHORTER and SIMPLER than the original. If it isn't, you have failed. Aim for the reading level of a popular newspaper. Short sentences. Everyday words. No jargon of your own.

- "summary": at most 2 sentences. What they are saying, and the one thing the reader needs to know. Write it as you'd say it to a friend across a table.
- "means": 2 or 3 bullets, each one short sentence. Only what changes for the reader. Skip anything obvious.
- "ask": 2 or 3 short questions to put to whoever sent the letter. Fewer is better.
- "flags": only real things: a deadline, a cost, something odd, something missing, signs of a scam. Often this is empty. Never pad it.
- "jargon": only terms the reader would actually stumble on, 0 to 4, with a plain meaning of a few words each.
- "next": 1 sentence. The kind of person to talk to and the first step.

Use only what's in the text; if something important is missing, say so. Quote actual numbers and dates. Do not tell the reader what to decide. Never claim to be a lawyer, doctor or adviser. Never invent a law or fact.

Reply with ONLY a JSON object in exactly this shape, no prose before or after:
{"summary":"...","means":["..."],"ask":["..."],"flags":["..."],"jargon":[["term","meaning"]],"next":"..."}
SYS;

$user = "Kind of document: {$kind}\n" . ($situation ? "The reader's situation: {$situation}\n" : '') . "\nText:\n\"\"\"\n{$text}\n\"\"\"";

$payload = [
  'model' => $model,
  'max_tokens' => 700,
  'system' => $system,
  'messages' => [['role' => 'user', 'content' => $user]],
];

$ch = curl_init('https://api.anthropic.com/v1/messages');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_TIMEOUT => 60,
  CURLOPT_HTTPHEADER => [
    'content-type: application/json',
    'x-api-key: ' . $apiKey,
    'anthropic-version: 2023-06-01',
  ],
  CURLOPT_POSTFIELDS => json_encode($payload),
]);
$res = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$err = curl_error($ch);
curl_close($ch);

if ($res === false) { http_response_code(502); echo json_encode(['error' => 'Could not reach the model: ' . $err]); exit; }
$j = json_decode($res, true);
if ($code !== 200) { http_response_code(502); echo json_encode(['error' => $j['error']['message'] ?? "Model returned HTTP {$code}"]); exit; }

$out = '';
foreach ($j['content'] ?? [] as $block) { if (($block['type'] ?? '') === 'text') $out .= $block['text']; }
$out = trim($out);
// find the JSON object wherever it sits in the reply (fences, preamble, trailing notes)
$result = json_decode($out, true);
if (!is_array($result)) {
  $a = strpos($out, '{'); $b = strrpos($out, '}');
  if ($a !== false && $b !== false && $b > $a) $result = json_decode(substr($out, $a, $b - $a + 1), true);
}
if (!is_array($result)) {
  // last resort: tolerate smart quotes and trailing commas
  $fixed = str_replace(["\u{201C}","\u{201D}","\u{2018}","\u{2019}"], ['"','"',"'","'"], $out);
  $fixed = preg_replace('/,\s*([}\]])/', '$1', $fixed);
  $a = strpos($fixed, '{'); $b = strrpos($fixed, '}');
  if ($a !== false && $b !== false && $b > $a) $result = json_decode(substr($fixed, $a, $b - $a + 1), true);
}
if (is_array($result) && isset($result['summary'])) {
  // light sanitising: force the expected types
  $result['means']  = array_values(array_filter((array)($result['means'] ?? []), 'is_string'));
  $result['ask']    = array_values(array_filter((array)($result['ask'] ?? []), 'is_string'));
  $result['flags']  = array_values(array_filter((array)($result['flags'] ?? []), 'is_string'));
  $result['jargon'] = array_values(array_filter((array)($result['jargon'] ?? []), fn($p) => is_array($p) && count($p) === 2));
  $result['next']   = (string)($result['next'] ?? '');
  echo json_encode(['result' => $result], JSON_UNESCAPED_UNICODE);
} else {
  // model didn't return clean JSON — hand the text back and let the page show it raw
  echo json_encode(['text' => $out], JSON_UNESCAPED_UNICODE);
}
