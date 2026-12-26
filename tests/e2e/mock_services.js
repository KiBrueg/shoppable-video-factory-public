// Моки внешних API для e2e-стенда: Telegram Bot API, OpenAI-совместимый LLM,
// Shlink REST, Pinterest API v5 (+ S3 upload), раздача тестовых медиа.
// Все вызовы пишутся в журнал: GET /__calls, POST /__reset.
// Запуск: node tests/e2e/mock_services.js [port] [mediaDir]
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2] || 8999);
const MEDIA = process.argv[3] || path.join(__dirname, '.media');
let calls = [];
let msgId = 100;
const mediaPolls = {};
const mode = { llm: 'ok', webhookInfo: 'ok' };   // POST /__mode {"llm":"garbage"} — сломанный ответ LLM; {"webhookInfo":"fail"} — сбой getWebhookInfo
let webhook = { url: '', allowed_updates: [] };  // как у Telegram: один webhook на бота

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const tgOk = result => ({ ok: true, result });

function handle(req, res, body) {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = u.pathname;
  const text = body.toString('utf8');
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  if (!p.startsWith('/__')) calls.push({ method: req.method, path: p, query: u.search, body: parsed ?? (text.length < 4000 ? text : `<${body.length} bytes>`) });

  if (p === '/__calls') return json(res, 200, calls);
  if (p === '/__reset') { calls = []; return json(res, 200, { ok: true }); }
  if (p === '/__mode') { Object.assign(mode, parsed || {}); return json(res, 200, mode); }

  // ---- Telegram Bot API ----
  let m = p.match(/^\/bot[^/]+\/(\w+)$/);
  if (m) {
    const method = m[1];
    if (method === 'setWebhook') { webhook = { url: parsed?.url ?? '', allowed_updates: parsed?.allowed_updates ?? [] }; return json(res, 200, tgOk(true)); }
    if (method === 'deleteWebhook') { webhook = { url: '', allowed_updates: [] }; return json(res, 200, tgOk(true)); }
    if (method === 'getWebhookInfo') return mode.webhookInfo === 'fail' ? json(res, 500, { ok: false, error_code: 500, description: 'mock failure' }) : json(res, 200, tgOk(webhook));
    if (['answerCallbackQuery', 'editMessageText', 'editMessageReplyMarkup'].includes(method)) return json(res, 200, tgOk(true));
    if (method === 'getMe') return json(res, 200, tgOk({ id: 1, is_bot: true, username: 'svf_test_bot' }));
    if (method === 'getFile') {
      const broken = parsed?.file_id === 'broken' || u.searchParams.get('file_id') === 'broken';
      return json(res, 200, tgOk({ file_id: parsed?.file_id, file_path: broken ? 'videos/broken.mp4' : 'videos/input.mp4', file_size: 1000 }));
    }
    return json(res, 200, tgOk({ message_id: ++msgId, chat: { id: 111 }, date: Math.floor(Date.now() / 1000), text: parsed?.text }));
  }
  if (/^\/file\/bot[^/]+\/videos\/broken\.mp4$/.test(p)) { res.writeHead(200, { 'content-type': 'video/mp4' }); return res.end(Buffer.alloc(4096, 7)); }
  m = p.match(/^\/file\/bot[^/]+\/videos\/input\.mp4$/);
  if (m) { res.writeHead(200, { 'content-type': 'video/mp4' }); return fs.createReadStream(path.join(MEDIA, 'input.mp4')).pipe(res); }
  if (p === '/img/product.jpg') { res.writeHead(200, { 'content-type': 'image/jpeg' }); return fs.createReadStream(path.join(MEDIA, 'product.jpg')).pipe(res); }

  // ---- LLM (OpenAI-compatible) ----
  if (p === '/v1/models') return json(res, 200, { object: 'list', data: [{ id: 'mock-model', object: 'model' }] });
  if (p === '/v1/chat/completions' && mode.llm === 'garbage') {
    return json(res, 200, { choices: [{ message: { role: 'assistant', content: 'Sorry, I cannot help with that.' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  }
  if (p === '/v1/chat/completions') {
    const content = JSON.stringify({
      hook: 'Dieser Look rockt jede Nacht',
      script: ['Szene 1: Neonlicht, Close-up', 'Szene 2: Drehung', 'Szene 3: Produkt im Fokus'],
      image_prompt: 'photorealistic fictional adult woman in a neon night club wearing the product, 9:16',
      video_prompt: 'slow hip sway, camera pans gently, product stays visible, 8 seconds',
      pin_title: 'Neon Party Look mit E2E Produkt',
      pin_description: 'Werbung | KI-Video | Dein Look für die Nacht. #party #outfit #neon',
    });
    return json(res, 200, { id: 'cmpl-1', choices: [{ index: 0, message: { role: 'assistant', content } }], usage: { prompt_tokens: 812, completion_tokens: 236, total_tokens: 1048 } });
  }

  // ---- Shlink ----
  if (p === '/rest/health') return json(res, 200, { status: 'pass', version: 'mock' });
  if (p === '/rest/v3/short-urls' && req.method === 'POST') return json(res, 200, { shortCode: 'e2e01', shortUrl: 'https://go.example.de/e2e01', longUrl: parsed?.longUrl });
  m = p.match(/^\/rest\/v3\/short-urls\/(\w+)$/);
  if (m) return m[1] === 'e2e01' ? json(res, 200, { shortCode: 'e2e01', visitsSummary: { total: 44, nonBots: 41, bots: 3 } }) : json(res, 404, { title: 'Short URL not found' });

  // ---- Pinterest API v5 ----
  if (p === '/v5/media' && req.method === 'POST') {
    const keys = ['x-amz-date', 'x-amz-signature', 'x-amz-security-token', 'x-amz-algorithm', 'key', 'policy', 'x-amz-credential', 'Content-Type'];
    return json(res, 200, { media_id: 'm123', media_type: 'video', upload_url: `http://127.0.0.1:${PORT}/s3`, upload_parameters: Object.fromEntries(keys.map(k => [k, 'mock-' + k])) });
  }
  if (p === '/s3') { res.writeHead(204); return res.end(); }
  m = p.match(/^\/v5\/media\/(\w+)$/);
  if (m) { mediaPolls[m[1]] = (mediaPolls[m[1]] || 0) + 1; return json(res, 200, { media_id: m[1], status: mediaPolls[m[1]] < 2 ? 'processing' : 'succeeded' }); }
  if (p === '/v5/pins' && req.method === 'POST') return json(res, 201, { id: '987654321098765432', board_id: parsed?.board_id, link: parsed?.link });
  m = p.match(/^\/v5\/pins\/(\d+)\/analytics$/);
  if (m) return json(res, 200, { all: { lifetime_metrics: { IMPRESSION: 5200, OUTBOUND_CLICK: 83, SAVE: 14, PIN_CLICK: 120, VIDEO_MRC_VIEW: 1650 } } });

  return json(res, 404, { error: 'mock: no route', path: p });
}

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    try { handle(req, res, Buffer.concat(chunks)); } catch (e) { json(res, 500, { error: String(e) }); }
  });
}).listen(PORT, '127.0.0.1', () => console.log(`mock services on http://127.0.0.1:${PORT} (media: ${MEDIA})`));
