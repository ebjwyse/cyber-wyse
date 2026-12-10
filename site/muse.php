<?php
/* cyber-wyse — model relay.
   The page posts { model: "muse"|"claude"|"gpt"|"haiku", messages: [...], tools?: [...], tool_choice?, max_tokens?, temperature?, response_format? }
   This adds the key (kept in muse-key.php, never sent to the browser), maps the short name to a real model id,
   forwards to OpenRouter's OpenAI-compatible endpoint, and returns the response as-is. Nothing is logged. */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['error' => 'POST only']); exit; }
$keyFile = __DIR__ . '/muse-key.php';
if (!file_exists($keyFile)) { http_response_code(503); echo json_encode(['error' => 'muse-key.php is missing']); exit; }
require $keyFile;
if (empty($OR_KEY) || strpos($OR_KEY, 'PASTE-YOUR') === 0) { http_response_code(503); echo json_encode(['error' => 'no key in muse-key.php']); exit; }

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in) || empty($in['messages']) || !is_array($in['messages'])) { http_response_code(400); echo json_encode(['error' => 'messages needed']); exit; }
$short = $in['model'] ?? 'muse';
if (!isset($MODELS[$short])) { http_response_code(400); echo json_encode(['error' => 'unknown model', 'allowed' => array_keys($MODELS)]); exit; }

// daily cap: a counter file in the temp dir
if (!empty($DAILY_CAP)) {
  $cf = sys_get_temp_dir() . '/cw-relay-' . date('Y-m-d') . '.cnt';
  $n = is_file($cf) ? intval(file_get_contents($cf)) : 0;
  if ($n >= $DAILY_CAP) { http_response_code(429); echo json_encode(['error' => 'daily cap reached — try tomorrow']); exit; }
  @file_put_contents($cf, $n + 1);
}

$body = [
  'model' => $MODELS[$short],
  'messages' => array_slice($in['messages'], -60),          // keep requests bounded
  'max_tokens' => min(2000, intval($in['max_tokens'] ?? 800)),
  'temperature' => isset($in['temperature']) ? floatval($in['temperature']) : 0.2,
];
if (!empty($in['tools']) && is_array($in['tools'])) { $body['tools'] = array_slice($in['tools'], 0, 16); if (!empty($in['tool_choice'])) $body['tool_choice'] = $in['tool_choice']; }
if (!empty($in['response_format'])) $body['response_format'] = $in['response_format'];

$ch = curl_init('https://openrouter.ai/api/v1/chat/completions');
curl_setopt_array($ch, [
  CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60,
  CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $OR_KEY, 'HTTP-Referer: https://cyber-wyse.com', 'X-Title: cyber-wyse tools'],
  CURLOPT_POSTFIELDS => json_encode($body),
]);
$raw = curl_exec($ch); $status = curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
if ($raw === false) { http_response_code(502); echo json_encode(['error' => 'relay could not reach the model host', 'detail' => $err]); exit; }
http_response_code($status >= 400 ? $status : 200);
echo $raw;
