#!/usr/bin/env node
// =============================================================================
// End-to-end тест всей фабрики в настоящем n8n (Docker) с моками внешних API.
//
// Что проверяется (реальный n8n 2.49.8 + FFmpeg, без интернета):
//   00 Setup → таблицы и демо-данные, повторный запуск без дублей
//   01 Script generator → LLM → статус scripted → промпт в Telegram
//   02 Router → входящий Telegram-апдейт с видео (проверка секрета webhook) → FFmpeg → Shlink
//      → превью → одобрение кнопкой в чате (чужое нажатие отклоняется) → 10 Publish → 11 Pinterest (api: media → S3 → poll → pin)
//   20 Analytics → Shlink + Pinterest Analytics → метрики, A/B, снимок
//   22 KPI → отчёт JSON в media/reports
//   21 Healthcheck → Shlink/LLM/диск
//   Команды бота: /revenue, /pin, /stats, /health, чужой чат игнорируется
//   Откат на кнопки-ссылки, если одобрение в чате недоступно → отклонение ролика
//
// Запуск:  node tests/e2e/run_e2e.js            (нужны docker, ffmpeg, openssl)
// Опции:   E2E_IMAGE=svf-n8n:dev — готовый образ (иначе сборка из docker/)
//          E2E_KEEP=1 — не удалять контейнер после теста (для отладки)
// =============================================================================
'use strict';
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const N8N_PORT = Number(process.env.E2E_N8N_PORT || 5799);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT || 8999);
const B = `http://127.0.0.1:${N8N_PORT}`;
// Одобрение в чате n8n включает только при публичном https-адресе → TLS-прокси с тестовым сертификатом.
const TLS_PORT = Number(process.env.E2E_TLS_PORT || 8443);
const PUBLIC_HOST = 'svf.test';
const PUBLIC = `https://${PUBLIC_HOST}:${TLS_PORT}`;
const MOCK = `http://127.0.0.1:${MOCK_PORT}`;
const NAME = 'svf-e2e';
const IMAGE = process.env.E2E_IMAGE || 'svf-n8n:e2e';
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'svf-e2e-'));
const MEDIA = path.join(WORK, 'media');
const SALT = 'e2e-' + Date.now();
const CHAT = '111';

const results = [];
const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`  ${cond ? '✔' : '✖'} ${name}${!cond && detail ? ' — ' + detail : ''}`); };
const sh = (cmd, opts = {}) => execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let cookie = '';

async function api(method, url, body) {
  const res = await fetch(B + url, {
    method, headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  try { return JSON.parse(text); } catch (e) { return text; }
}
const mockCalls = async () => (await fetch(MOCK + '/__calls')).json();
async function waitFor(desc, fn, timeoutMs = 90000, everyMs = 1500) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(everyMs);
  }
  throw new Error('timeout: ' + desc);
}
const executions = async () => (await api('GET', '/rest/executions?limit=100')).data.results;
async function runManual(id, trigger) {
  const wf = (await api('GET', `/rest/workflows/${id}`)).data;
  const r = await api('POST', `/rest/workflows/${id}/run`, { workflowData: wf, triggerToStartFrom: { name: trigger } });
  const exId = r?.data?.executionId;
  if (!exId) throw new Error(`run ${id}: ${JSON.stringify(r).slice(0, 200)}`);
  return waitFor(`execution ${exId}`, async () => {
    const e = (await executions()).find(x => String(x.id) === String(exId));
    return e && !['running', 'new', 'waiting'].includes(e.status) ? e : null;
  });
}
let tables = {};
async function rows(table) {
  const t = tables[table];
  return (await api('GET', `/rest/projects/${t.projectId}/data-tables/${t.id}/rows?take=500`)).data.data;
}

function startContainer() {
  sh(`docker rm -f ${NAME} 2>/dev/null || true`, { shell: '/bin/sh' });
  const env = {
    N8N_PORT, N8N_LISTEN_ADDRESS: '127.0.0.1', N8N_RUNNERS_BROKER_LISTEN_ADDRESS: '127.0.0.1',
    WEBHOOK_URL: `${PUBLIC}/`, NODE_EXTRA_CA_CERTS: '/tls.crt', N8N_ENCRYPTION_KEY: 'e2e-encryption-key-not-secret', N8N_SECURE_COOKIE: 'false',
    NODES_EXCLUDE: '[]', N8N_BLOCK_ENV_ACCESS_IN_NODE: 'false', N8N_RESTRICT_FILE_ACCESS_TO: '/data/media',
    N8N_DEFAULT_BINARY_DATA_MODE: 'filesystem', N8N_DIAGNOSTICS_ENABLED: 'false', N8N_LOG_LEVEL: process.env.E2E_LOG_LEVEL || 'info',
    SVF_TEST_MODE: 'true', SVF_PUBLISH_MODE: 'api', SVF_PLATFORMS: 'pinterest', SVF_TELEGRAM_ADMIN_CHAT_ID: CHAT,
    SVF_LLM_BASE_URL: `${MOCK}/v1`, SVF_LLM_MODEL: 'mock-model', SVF_LANGUAGE: 'de',
    SVF_PINTEREST_API_BASE: `${MOCK}/v5`, SVF_PINTEREST_BOARD_ID: '123456789012', SVF_PINTEREST_ANALYTICS: 'true',
    SVF_SHLINK_BASE_URL: MOCK, SVF_MEDIA_DIR: '/data/media', SVF_AMAZON_TAG: 'svf-21', SVF_LINK_MODE: 'shlink',
    SVF_BANNER_LABEL: 'Werbung · KI-Video', SVF_HOURLY_RATE: '15', SVF_COST_INFRA_MONTH: '5',
    BANNER_FONT: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', BANNER_FONT_BOLD: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  };
  const envArgs = Object.entries(env).map(([k, v]) => `-e ${k}=${JSON.stringify(String(v))}`).join(' ');
  sh(`docker run -d --name ${NAME} --network host --add-host ${PUBLIC_HOST}:127.0.0.1 ${envArgs} -v ${MEDIA}:/data/media -v ${ROOT}/scripts:/data/scripts:ro -v ${WORK}/wf:/wf:ro -v ${WORK}/creds.json:/creds.json:ro -v ${WORK}/tls.crt:/tls.crt:ro ${IMAGE}`);
}
// /healthz отвечает раньше, чем зарегистрированы REST-маршруты → ждём ещё и /rest/settings.
const healthy = async () => {
  await waitFor('n8n healthz', async () => (await fetch(B + '/healthz')).ok, 120000, 1000);
  await waitFor('n8n rest', async () => (await fetch(B + '/rest/settings')).headers.get('content-type')?.includes('json'), 120000, 1000);
};

// Обратный прокси https://svf.test → n8n, как Caddy/nginx на VPS.
function startTlsProxy() {
  sh(`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=${PUBLIC_HOST} -addext subjectAltName=DNS:${PUBLIC_HOST} -keyout ${WORK}/tls.key -out ${WORK}/tls.crt`);
  fs.chmodSync(path.join(WORK, 'tls.crt'), 0o644);
  const server = https.createServer({ key: fs.readFileSync(path.join(WORK, 'tls.key')), cert: fs.readFileSync(path.join(WORK, 'tls.crt')) }, (req, res) => {
    const up = http.request({ host: '127.0.0.1', port: N8N_PORT, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(up);
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(TLS_PORT, '127.0.0.1', () => resolve(server)));
}

async function main() {
  console.log(`e2e workdir: ${WORK}`);
  // --- подготовка медиа, сборка workflow с солью, креды ---
  fs.mkdirSync(path.join(MEDIA, 'music'), { recursive: true });
  fs.mkdirSync(path.join(WORK, 'mock'), { recursive: true });
  sh(`ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=720x1280:rate=30 -f lavfi -i sine=f=440 -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac ${WORK}/mock/input.mp4`);
  sh(`ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=orange:s=800x800 -frames:v 1 ${WORK}/mock/product.jpg`);
  sh(`chmod -R 777 ${MEDIA}`);
  sh(`python3 ${ROOT}/tools/build_workflows.py --salt ${SALT} --out ${WORK}/wf`);
  fs.writeFileSync(path.join(WORK, 'creds.json'), JSON.stringify([
    { id: 'svfCredTelegram1', name: 'SVF Telegram Bot', type: 'telegramApi', data: { accessToken: '123456:E2E', baseUrl: MOCK } },
    { id: 'svfCredLlmApiKey', name: 'SVF LLM API Key', type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer e2e' } },
    { id: 'svfCredShlinkKey', name: 'SVF Shlink API Key', type: 'httpHeaderAuth', data: { name: 'X-Api-Key', value: 'e2e' } },
    { id: 'svfCredPinterest', name: 'SVF Pinterest Token', type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer e2e' } },
  ]));
  if (!process.env.E2E_IMAGE) { console.log('building image…'); sh(`docker build -q -t ${IMAGE} ${ROOT}/docker`); }

  const tls = await startTlsProxy();
  const mock = spawn(process.execPath, [path.join(__dirname, 'mock_services.js'), String(MOCK_PORT), path.join(WORK, 'mock')], { stdio: 'inherit' });
  try {
    // --- n8n: старт → импорт → публикация роутера → рестарт (регистрация webhook) ---
    startContainer();
    await healthy();
    await sleep(3000);
    sh(`docker exec ${NAME} n8n import:credentials --input=/creds.json`);
    sh(`docker exec ${NAME} n8n import:workflow --separate --input=/wf`);
    // n8n 2.x: sub-workflow должны быть опубликованы раньше родителя.
    for (const id of ['svfPubStub000001', 'svfPubPinterest1', 'svfPublish000001', 'svfKpiReport0001', 'svfHealthcheck01', 'svfTgRouter00001']) {
      sh(`docker exec ${NAME} n8n publish:workflow --id=${id}`);
    }
    sh(`docker restart ${NAME}`);
    await healthy();
    await api('POST', '/rest/owner/setup', { email: 'e2e@example.com', firstName: 'E', lastName: 'E', password: 'E2e-Passw0rd!' });
    await api('POST', '/rest/login', { emailOrLdapLoginId: 'e2e@example.com', password: 'E2e-Passw0rd!' });
    const hooked = await waitFor('setWebhook', async () => (await mockCalls()).some(c => /setWebhook$/.test(c.path) && c.body?.secret_token) || null, 60000).catch(() => false);
    check('02 активирован: setWebhook вызван с secret_token', hooked);

    console.log('▶ 00 Setup ×2');
    check('00 Setup #1 success', (await runManual('svfSetup00000001', 'Run once')).status === 'success');
    check('00 Setup #2 success', (await runManual('svfSetup00000001', 'Run once')).status === 'success');
    for (const t of (await api('GET', '/rest/data-tables-global')).data.data) tables[t.name] = t;
    check('созданы 3 Data Tables', ['svf_products', 'svf_personas', 'svf_events'].every(n => tables[n]));
    check('демо-данные без дублей после повторного запуска', (await rows('svf_products')).length === 1 && (await rows('svf_personas')).length === 1);

    // Товар для e2e: картинка с мок-сервера; демо-товар убираем из очереди.
    const t = tables.svf_products;
    await api('PATCH', `/rest/projects/${t.projectId}/data-tables/${t.id}/rows`, { filter: { type: 'and', filters: [{ columnName: 'id', condition: 'eq', value: 1 }] }, data: { status: 'archived' } });
    const ins = await api('POST', `/rest/projects/${t.projectId}/data-tables/${t.id}/insert`, { data: [{ status: 'new', title: 'E2E Produkt Neon Kleid', price: '39,99 €', product_url: 'https://www.example-shop.de/p/e2e', image_url: `${MOCK}/img/product.jpg`, niche: 'fashion', attempts: 0 }], returnType: 'all' });
    const pid = ins.data[0].id;

    console.log(`▶ 01 Script generator (#P${pid})`);
    check('01 success', (await runManual('svfScriptGen0001', 'Run manually')).status === 'success');
    let prod = (await rows('svf_products')).find(r => r.id === pid);
    check('товар → scripted, тексты и стоимость LLM сохранены', prod.status === 'scripted' && prod.pin_title && prod.llm_tokens === 1048 && prod.llm_cost > 0, JSON.stringify({ s: prod.status, tok: prod.llm_tokens, cost: prod.llm_cost }));
    const prompt = (await mockCalls()).find(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes(`#P${pid}`));
    check('промпт с #P отправлен в Telegram', !!prompt);

    console.log('▶ 02 Router: видео из Telegram');
    const wf02 = JSON.parse(fs.readFileSync(path.join(WORK, 'wf', '02_telegram_router.json'), 'utf8'));
    const trig = wf02.nodes.find(n => n.name === 'Telegram Trigger');
    const secret = `${wf02.id}_${trig.id}`.replace(/[^a-zA-Z0-9_-]+/g, '');
    const hook = `${B}/webhook/${trig.webhookId}/webhook`;
    const update = (message) => ({ update_id: Math.floor(Math.random() * 1e9), message: { message_id: 5, date: Math.floor(Date.now() / 1000), from: { id: Number(CHAT) }, chat: { id: Number(CHAT), type: 'private' }, ...message } });
    const post = (body, sec = secret) => fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': sec }, body: JSON.stringify(body) });
    check('webhook без верного секрета → 403', (await post(update({ text: '/help' }), 'wrong')).status === 403);
    await post(update({ video: { file_id: 'f1', file_unique_id: 'u1', file_size: 200000, duration: 6, mime_type: 'video/mp4', width: 720, height: 1280 }, caption: `#P${pid}` }));
    const approve = await waitFor('approval message', async () => {
      const c = (await mockCalls()).find(x => /sendMessage$/.test(x.path) && String(x.body?.text ?? '').startsWith('Публикуем'));
      return c || null;
    }, 120000);
    check('превью отправлено (sendVideo)', (await mockCalls()).some(c => /sendVideo$/.test(c.path)));
    check('Markdown-безопасный текст одобрения (dry_run → dry-run)', !/_/.test(approve.body.text));
    prod = (await rows('svf_products')).find(r => r.id === pid);
    check('статус awaiting_approval, короткая ссылка Shlink', prod.status === 'awaiting_approval' && prod.short_code === 'e2e01', prod.status);
    check('ролик отрендерен на диск', fs.existsSync(path.join(MEDIA, 'out', `${pid}.mp4`)));
    const dims = sh(`ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 ${path.join(MEDIA, 'out', `${pid}.mp4`)}`).trim();
    check('ролик 1080x1920', dims === '1080,1920', dims);

    const buttons = approve.body.reply_markup?.inline_keyboard?.flat() ?? [];
    const yes = buttons.find(b => /Publish/.test(b.text));
    check('кнопки ✅/❌ работают в чате (callback_data, без ссылок)', buttons.length === 2 && buttons.every(b => b.callback_data && !b.url), JSON.stringify(buttons));
    const tap = (from) => post({ update_id: Math.floor(Math.random() * 1e9), callback_query: { id: 'cb' + from, from: { id: from, first_name: 'E2E' }, message: { message_id: 101, chat: { id: Number(CHAT), type: 'private' }, text: approve.body.text }, data: yes.callback_data } });
    await tap(999);
    const denied = await waitFor('alert для чужого', async () => (await mockCalls()).find(c => /answerCallbackQuery$/.test(c.path) && c.body?.callback_query_id === 'cb999') || null, 15000).catch(() => null);
    check('чужое нажатие ✅ → отказ, статус не изменился', denied?.body?.show_alert === true && (await rows('svf_products')).find(r => r.id === pid).status === 'awaiting_approval', JSON.stringify(denied?.body));
    await tap(Number(CHAT));
    await waitFor('published', async () => ((await rows('svf_products')).find(r => r.id === pid).status === 'published' ? true : null), 180000, 3000);
    prod = (await rows('svf_products')).find(r => r.id === pid);
    check('опубликовано через Pinterest API (media → S3 → poll → pin)', prod.status === 'published' && prod.pin_id === '987654321098765432', JSON.stringify({ s: prod.status, pin: prod.pin_id, err: prod.error }));
    const calls1 = await mockCalls();
    check('poll статуса медиа ≥ 2 раз', calls1.filter(c => /\/v5\/media\/m123$/.test(c.path)).length >= 2);
    check('решение отражено в сообщении чата', calls1.some(c => /editMessageText$/.test(c.path) && /Approved by E2E/.test(c.body?.text)));
    check('пин создан на нужной доске с короткой ссылкой', calls1.some(c => c.path === '/v5/pins' && c.body?.board_id === '123456789012' && c.body?.link === 'https://go.example.de/e2e01'));
    check('Telegram: сообщение о публикации', calls1.some(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes('📌')));

    console.log('▶ Команды бота');
    await post(update({ text: `/revenue 12,50 #P${pid} PartnerNet` }));
    await post(update({ text: `/pin #P${pid} https://www.pinterest.de/pin/987654321098765432/` }));
    await post({ ...update({ text: '/stats' }), message: { ...update({ text: '/stats' }).message, chat: { id: 999 }, from: { id: 999 } } });
    await post(update({ text: '/health' }));
    const health = await waitFor('/health', async () => (await mockCalls()).find(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes('Healthcheck')) || null, 30000).catch(() => null);
    check('/health → отчёт Healthcheck в чат', health && /Shlink: pass/.test(health.body.text), health?.body?.text?.slice(0, 300));
    await sleep(6000);
    const ev = await rows('svf_events');
    check('/revenue записан в журнал', ev.some(e => e.event === 'revenue' && e.value === 12.5 && e.product_id === pid));
    check('/pin записан в журнал', ev.some(e => e.event === 'pin_linked'));
    check('журнал: scripted → rendered → approved → published', ['scripted', 'rendered', 'approved', 'published'].every(n => ev.some(e => e.event === n && e.product_id === pid)));

    console.log('▶ Сбои: битое видео и мусор от LLM');
    const ins2 = await api('POST', `/rest/projects/${t.projectId}/data-tables/${t.id}/insert`, { data: [
      { status: 'scripted', title: 'E2E Broken Video', price: '9 €', product_url: 'https://www.example-shop.de/p/b', image_url: `${MOCK}/img/product.jpg`, attempts: 0 },
    ], returnType: 'all' });
    const pidBroken = ins2.data[0].id;
    await post(update({ video: { file_id: 'broken', file_unique_id: 'u2', file_size: 4096, duration: 6, mime_type: 'video/mp4' }, caption: `#P${pidBroken}` }));
    await waitFor('render_failed', async () => ((await rows('svf_products')).find(r => r.id === pidBroken).status === 'render_failed' ? true : null), 60000);
    const pb = (await rows('svf_products')).find(r => r.id === pidBroken);
    check('битое видео → render_failed с причиной (banner.sh exit 4)', pb.status === 'render_failed' && /no readable video stream|duration/.test(pb.error), pb.error);
    check('Telegram: «рендер не удался»', (await mockCalls()).some(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes(`#P${pidBroken}: рендер не удался`)));
    await post(update({ video: { file_id: 'f1', file_unique_id: 'u3', file_size: 200000, duration: 6, mime_type: 'video/mp4' }, caption: `#P${pid}` }));
    await waitFor('already processed reply', async () => (await mockCalls()).some(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes('повторно не обрабатываю')) || null, 30000);
    check('повторное видео на опубликованный товар → отказ (идемпотентность)', true);

    // Одобрение в чате недоступно (getWebhookInfo не отвечает) → n8n шлёт кнопки-ссылки; заодно проверяем ❌.
    await fetch(MOCK + '/__mode', { method: 'POST', body: JSON.stringify({ webhookInfo: 'fail' }) });
    const insR = await api('POST', `/rest/projects/${t.projectId}/data-tables/${t.id}/insert`, { data: [
      { status: 'scripted', title: 'E2E Reject', price: '9 €', product_url: 'https://www.example-shop.de/p/r', image_url: `${MOCK}/img/product.jpg`, attempts: 0 },
    ], returnType: 'all' });
    const pidRej = insR.data[0].id;
    await post(update({ video: { file_id: 'f1', file_unique_id: 'u4', file_size: 200000, duration: 6, mime_type: 'video/mp4' }, caption: `#P${pidRej}` }));
    const ask = await waitFor('approval (ссылки)', async () => (await mockCalls()).find(c => /sendMessage$/.test(c.path) && String(c.body?.text).startsWith(`Публикуем #P${pidRej} `)) || null, 120000);
    const no = (ask.body.reply_markup?.inline_keyboard?.flat() ?? []).find(b => /approved=false/.test(b.url ?? ''));
    check('откат: кнопки-ссылки, если одобрение в чате недоступно', !!no, JSON.stringify(ask.body.reply_markup));
    // n8n отсекает ботов (isbot) на ссылках одобрения — защита от авто-«клика» превью ссылок.
    await fetch(no.url.replace(PUBLIC, B), { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36' } });
    await waitFor('rejected', async () => ((await rows('svf_products')).find(r => r.id === pidRej).status === 'rejected' ? true : null), 30000).catch(() => null);
    check('❌ → rejected, пин не создан', (await rows('svf_products')).find(r => r.id === pidRej).status === 'rejected' && (await mockCalls()).filter(c => c.path === '/v5/pins').length === 1);
    await fetch(MOCK + '/__mode', { method: 'POST', body: JSON.stringify({ webhookInfo: 'ok' }) });

    await fetch(MOCK + '/__mode', { method: 'POST', body: JSON.stringify({ llm: 'garbage' }) });
    const ins3 = await api('POST', `/rest/projects/${t.projectId}/data-tables/${t.id}/insert`, { data: [
      { status: 'new', title: 'E2E LLM Fail', price: '5 €', product_url: 'https://www.example-shop.de/p/l', image_url: `${MOCK}/img/product.jpg`, attempts: 0 },
    ], returnType: 'all' });
    const pidLlm = ins3.data[0].id;
    check('01 с мусором от LLM завершается без падения', (await runManual('svfScriptGen0001', 'Run manually')).status === 'success');
    const pl = (await rows('svf_products')).find(r => r.id === pidLlm);
    check('LLM-сбой: статус остаётся new, attempts=1, ошибка сохранена', pl.status === 'new' && pl.attempts === 1 && /non-JSON/.test(pl.error), JSON.stringify({ s: pl.status, a: pl.attempts, e: pl.error }));
    await fetch(MOCK + '/__mode', { method: 'POST', body: JSON.stringify({ llm: 'ok' }) });
    // убираем из очереди, чтобы не мешал дальше
    await api('PATCH', `/rest/projects/${t.projectId}/data-tables/${t.id}/rows`, { filter: { type: 'and', filters: [{ columnName: 'id', condition: 'eq', value: pidLlm }] }, data: { status: 'archived' } });

    console.log('▶ 20 Analytics');
    check('20 success', (await runManual('svfAnalytics0001', 'Run manually')).status === 'success');
    prod = (await rows('svf_products')).find(r => r.id === pid);
    check('клики из Shlink (nonBots), показы из Pinterest', prod.clicks === 41 && prod.impressions === 5200 && prod.video_views === 1650, JSON.stringify({ c: prod.clicks, i: prod.impressions }));
    const persona = (await rows('svf_personas'))[0];
    check('A/B-статистика типажа обновлена', persona.pins === 1 && persona.avg_clicks === 41, JSON.stringify(persona));

    console.log('▶ 22 KPI');
    check('22 success', (await runManual('svfKpiReport0001', 'Run manually')).status === 'success');
    const repFile = fs.readdirSync(path.join(MEDIA, 'reports')).find(f => /^kpi-.*\.json$/.test(f));
    check('KPI-отчёт сохранён в media/reports', !!repFile);
    const rep = repFile ? JSON.parse(fs.readFileSync(path.join(MEDIA, 'reports', repFile), 'utf8')) : {};
    const report = Array.isArray(rep) ? rep[0].report : rep.report;
    check('KPI: воронка 1→1→1→1, выручка 12.5, ROI посчитан', report && report.funnel.published === 1 && report.unit.revenue === 12.5 && report.unit.roi !== null, JSON.stringify(report?.funnel));

    console.log('▶ 21 Healthcheck');
    check('21 success', (await runManual('svfHealthcheck01', 'Run manually')).status === 'success');
    const hc = (await mockCalls()).filter(c => /sendMessage$/.test(c.path) && String(c.body?.text).includes('Healthcheck')).pop();
    check('healthcheck: Shlink pass, LLM ok', hc && /Shlink: pass/.test(hc.body.text) && /LLM API: ok/.test(hc.body.text), hc?.body?.text?.slice(0, 300));

    const exs = await executions();
    const failed = exs.filter(e => e.status === 'error');
    check('нет упавших executions', failed.length === 0, failed.map(e => `${e.workflowName}#${e.id}`).join(', '));
    check('чужой чат не создал ответов', !(await mockCalls()).some(c => String(c.body?.chat_id) === '999'));
  } finally {
    mock.kill();
    tls.close();
    tls.closeAllConnections();
    if (!process.env.E2E_KEEP) sh(`docker rm -f ${NAME} 2>/dev/null || true`, { shell: '/bin/sh' });
  }
}

main().catch(e => { check('e2e run', false, e.stack || String(e)); }).finally(() => {
  const bad = results.filter(r => !r.ok);
  console.log(`\nE2E: ${results.length - bad.length}/${results.length} checks passed`);
  fs.writeFileSync(path.join(ROOT, 'tests', 'e2e', 'last_run.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  process.exit(bad.length ? 1 : 0);
});
