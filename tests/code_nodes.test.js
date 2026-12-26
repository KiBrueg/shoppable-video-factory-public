// Юнит-тесты бизнес-логики, которая живёт в Code-нодах и выражениях n8n.
// Запуск: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, nodeOf, runCode, evalExpr } = require('./harness');
const demo = require('./fixtures/demo_data');

const ENV = { SVF_TELEGRAM_ADMIN_CHAT_ID: '111', SVF_AMAZON_TAG: 'svf-21', SVF_LINK_MODE: 'shlink', SVF_PLATFORMS: 'pinterest' };
const router = load('02_telegram_router.json');
const script = load('01_script_generator.json');
const publish = load('10_publish.json');
const pinterest = load('11_publish_pinterest.json');
const analytics = load('20_analytics.json');
const health = load('21_healthcheck.json');
const kpi = load('22_kpi_report.json');

const tg = (message, binary) => ({ json: { message }, binary });
const parse = (message, binary) => runCode(router, 'Parse message', { input: [tg(message, binary)], env: ENV })[0].json;
const VIDEO_BIN = { data: { mimeType: 'video/mp4' } };

// ---------------------------------------------------------------- 02 Parse message
test('router: чужой чат игнорируется', () => {
  const r = parse({ chat: { id: 999 }, text: '/stats' });
  assert.equal(r.action, 'ignore');
});

test('router: видео ответом на промпт → action=video с #P из исходного сообщения', () => {
  const r = parse({ chat: { id: 111 }, video: { file_size: 5e6, duration: 12 }, reply_to_message: { text: '🎬 #P42 · Titel' } }, VIDEO_BIN);
  assert.equal(r.action, 'video');
  assert.equal(r.productId, 42);
});

test('router: подпись #P работает без reply', () => {
  assert.equal(parse({ chat: { id: 111 }, video: { file_size: 1 }, caption: 'neu #p7' }, VIDEO_BIN).productId, 7);
});

test('router: документ не-видео → понятный отказ', () => {
  const r = parse({ chat: { id: 111 }, document: { mime_type: 'application/pdf', file_size: 10 }, caption: '#P1' }, VIDEO_BIN);
  assert.equal(r.action, 'reply');
  assert.match(r.reason, /не видео/);
});

test('router: файл > 20 MB → отказ до обработки', () => {
  const r = parse({ chat: { id: 111 }, video: { file_size: 25 * 1024 * 1024 }, caption: '#P1' }, VIDEO_BIN);
  assert.match(r.reason, /20 MB/);
});

test('router: видео без #P → подсказка', () => {
  assert.match(parse({ chat: { id: 111 }, video: { file_size: 1 } }, VIDEO_BIN).reason, /#P<id>/);
});

test('router: бинарь не скачан → отказ, а не падение', () => {
  assert.match(parse({ chat: { id: 111 }, video: { file_size: 1 }, caption: '#P1' }).reason, /файл/);
});

test('router: /revenue понимает запятую, #P и заметку', () => {
  const r = parse({ chat: { id: 111 }, text: '/revenue 12,345 #P9 PartnerNet Nov' });
  assert.deepEqual([r.action, r.amount, r.productId, r.note], ['revenue', 12.35, 9, 'PartnerNet Nov']);
});

test('router: /revenue отклоняет мусор и отрицательные суммы', () => {
  for (const t of ['/revenue', '/revenue abc', '/revenue -5', '/revenue 1e9']) {
    assert.equal(parse({ chat: { id: 111 }, text: t }).action, 'reply', t);
  }
});

test('router: /pin извлекает id пина из URL', () => {
  const r = parse({ chat: { id: 111 }, text: '/pin #P3 https://www.pinterest.de/pin/1234567890123456/' });
  assert.deepEqual([r.action, r.productId, r.pinId], ['pin', 3, '1234567890123456']);
});

test('router: /stats [дней] с ограничением диапазона', () => {
  assert.equal(parse({ chat: { id: 111 }, text: '/stats 30' }).days, 30);
  assert.equal(parse({ chat: { id: 111 }, text: '/stats 9999' }).days, 7);
  assert.equal(parse({ chat: { id: 111 }, text: '/kpi@svf_bot' }).action, 'stats');
});

test('router: /health → action=health, чужому чату не отвечает', () => {
  assert.equal(parse({ chat: { id: 111 }, text: '/health' }).action, 'health');
  assert.equal(parse({ chat: { id: 111 }, text: '/health@svf_bot' }).action, 'health');
  assert.equal(parse({ chat: { id: 999 }, text: '/health' }).action, 'ignore');
});

test('router: кто может нажать ✅/❌ в чате', () => {
  const expr = nodeOf(router, 'Telegram: approve?').parameters.approverIds;
  const ids = env => evalExpr(expr, { env });
  assert.equal(ids({ SVF_TELEGRAM_ADMIN_CHAT_ID: '111' }), '111');                                        // личный чат
  assert.equal(ids({ SVF_TELEGRAM_ADMIN_CHAT_ID: '-100500' }), '');                                       // группа: id чата ≠ id пользователя
  assert.equal(ids({ SVF_TELEGRAM_ADMIN_CHAT_ID: '-100500', SVF_TELEGRAM_APPROVER_IDS: '7, 8' }), '7, 8');
});

test('router: триггер подписан на callback_query (иначе кнопки в чате не дойдут)', () => {
  assert.deepEqual(nodeOf(router, 'Telegram Trigger').parameters.updates, ['message', 'callback_query']);
});

test('router: /start и неизвестные команды → help', () => {
  assert.equal(parse({ chat: { id: 111 }, text: '/start' }).action, 'help');
});

// ---------------------------------------------------------------- 02 Check product
const check = (row, productId = 5) => runCode(router, 'Check product', {
  input: row ? [row] : [{}], nodes: { 'Parse message': [{ json: { productId }, binary: VIDEO_BIN }] },
})[0].json;
const goodRow = { id: 5, status: 'scripted', title: 'T', product_url: 'https://www.amazon.de/dp/B0TEST', image_url: 'https://m.media-amazon.com/images/I/x.jpg' };

test('check: несуществующий товар → понятная причина (раньше: тихий обрыв)', () => {
  const r = check(null);
  assert.equal(r.canRender, false);
  assert.match(r.reason, /не найден/);
});

test('check: идемпотентность по статусу', () => {
  assert.equal(check({ ...goodRow, status: 'published' }).canRender, false);
  assert.equal(check({ ...goodRow, status: 'rendering' }).canRender, false);
  for (const s of ['scripted', 'render_failed', 'rejected', 'publish_failed']) assert.equal(check({ ...goodRow, status: s }).canRender, true, s);
});

test('check: SSRF-защита image_url/product_url', () => {
  const bad = ['http://example.com/a.jpg', 'https://127.0.0.1/a.jpg', 'https://shlink:8080/x', 'https://localhost/a',
    'https://user@evil.com/a', 'https://nas.local/a', 'https://[::1]/a', 'file:///etc/passwd', ''];
  for (const u of bad) assert.equal(check({ ...goodRow, image_url: u }).canRender, false, u);
  assert.equal(check(goodRow).canRender, true);
});

// ---------------------------------------------------------------- 02 Build affiliate link
const link = (product_url, env = ENV) => runCode(router, 'Build affiliate link', {
  input: [{}], env, nodes: { 'Check product': [{ id: 3, product_url }] },
})[0].json;

test('link: Amazon → tag заменяется, без Shlink и UTM', () => {
  const r = link('https://www.amazon.de/dp/B0X?tag=old-21&th=1#x');
  assert.equal(r.useShlink, false);
  assert.equal(r.affiliateUrl, 'https://www.amazon.de/dp/B0X?th=1&tag=svf-21#x');
});

test('link: двойник домена amazon.de.evil.com НЕ считается Amazon', () => {
  const r = link('https://amazon.de.evil.com/dp/1');
  assert.equal(r.isAmazon, false);
  assert.equal(r.useShlink, true);
});

test('link: amzn.to не трогаем (тег уже внутри)', () => {
  const r = link('https://amzn.to/3abc');
  assert.deepEqual([r.isAmazon, r.useShlink, r.affiliateUrl], [true, false, 'https://amzn.to/3abc']);
});

test('link: другие магазины → UTM + Shlink', () => {
  const r = link('https://shop.example.de/p/1?utm_source=x');
  assert.equal(r.useShlink, true);
  assert.match(r.affiliateUrl, /utm_source=pinterest&utm_medium=video_pin&utm_campaign=svf&utm_content=p3$/);
  assert.doesNotMatch(r.affiliateUrl, /utm_source=x/);
});

test('link: SVF_LINK_MODE=direct отключает Shlink', () => {
  assert.equal(link('https://shop.example.de/p/1', { ...ENV, SVF_LINK_MODE: 'direct' }).useShlink, false);
});

// ---------------------------------------------------------------- 02 подписи Telegram
test('preview caption: ≤ 1024 символов и не режет HTML-сущности', () => {
  const node = nodeOf(router, 'Telegram: preview');
  const longAmp = '&'.repeat(2000);
  const text = evalExpr(node.parameters.additionalFields.caption, {
    nodes: { 'Check product': [{ id: 1, pin_title: longAmp, pin_description: longAmp }], 'Link ready': [{ shortUrl: 'https://go.example.de/abc' }] },
  });
  const visible = text.replace(/&amp;/g, '&').replace(/<[^>]+>/g, '');
  assert.ok(visible.length <= 1024, `caption ${visible.length}`);
  assert.doesNotMatch(text, /&a?m?p?$|&amp(?!;)/, 'обрезанная сущность');
});

test('script prompt message: укладывается в 4096 символов при максимальных полях', () => {
  const node = nodeOf(script, 'Telegram: send video prompt');
  const big = 'x'.repeat(5000);
  const text = evalExpr(node.parameters.text, {
    nodes: {
      'Next product (status=new)': [{ id: 1, title: big, price: big, image_url: big }],
      'Parse & validate LLM JSON': [{ hook: big, script: big, image_prompt: big, video_prompt: big, persona: big, personaMode: 'explore' }],
    },
  });
  assert.ok(text.replace(/<[^>]+>/g, '').length < 4096);
});

// ---------------------------------------------------------------- 01 LLM
const llmCtx = (content, product_url = 'https://www.amazon.de/dp/1', usage = { prompt_tokens: 1000, completion_tokens: 400 }) => ({
  input: [{ choices: [{ message: { content } }], usage }],
  env: { SVF_LLM_PRICE_IN_PER_1M: '0.30', SVF_LLM_PRICE_OUT_PER_1M: '2.50' },
  nodes: { 'Next product (status=new)': [{ id: 8, product_url }], 'Pick persona': [{ persona: { name: 'neon' }, personaMode: 'exploit' }] },
});
const LLM_OK = { hook: 'h', script: ['a', 'b'], image_prompt: 'i', video_prompt: 'v', pin_title: 't', pin_description: 'Werbung | d' };

test('llm: ```json-обёртка, массив сцен, стоимость токенов, Amazon-дисклеймер', () => {
  const r = runCode(script, 'Parse & validate LLM JSON', llmCtx('```json\n' + JSON.stringify(LLM_OK) + '\n```'))[0];
  assert.equal(r.script, 'a\nb');
  assert.equal(r.llm_tokens, 1400);
  assert.equal(r.llm_cost, 0.0013);                    // 1000×0.30/1e6 + 400×2.50/1e6
  assert.match(r.pin_description, /Amazon-Partner/);
});

test('llm: не-Amazon — без дисклеймера', () => {
  const r = runCode(script, 'Parse & validate LLM JSON', llmCtx(JSON.stringify(LLM_OK), 'https://shop.example.de/p'))[0];
  assert.doesNotMatch(r.pin_description, /Amazon/);
});

test('llm: невалидный JSON и пропущенные поля → исключение (уходит в error-output)', () => {
  assert.throws(() => runCode(script, 'Parse & validate LLM JSON', llmCtx('not json')), /non-JSON/);
  assert.throws(() => runCode(script, 'Parse & validate LLM JSON', llmCtx(JSON.stringify({ hook: 'x' }))), /missing fields/);
  assert.throws(() => runCode(script, 'Parse & validate LLM JSON', llmCtx('[1,2]')), /not an object/);
});

// ---------------------------------------------------------------- 01 бандит типажей
const personas = [
  { name: 'a', tiktok_views: 10000, pins: 5, avg_clicks: 30 },
  { name: 'b', tiktok_views: 10000, pins: 5, avg_clicks: 10 },
];
const pick = (random, product = { id: 1 }, env = {}) => runCode(script, 'Pick persona', {
  input: personas, env, random, nodes: { 'Next product (status=new)': [product] },
})[0].json;

test('persona: заданный у товара типаж приоритетен', () => {
  assert.equal(pick(() => 0.99, { id: 1, persona: 'b' }).persona.name, 'b');
});

test('persona: exploitation учитывает клики (a в 3 раза кликабельнее)', () => {
  let a = 0;
  const seq = [];
  for (let i = 0; i < 2000; i++) seq.push(Math.random());
  for (let i = 0; i < 1000; i++) {
    let k = 0; const rs = [0.99, seq[i]];          // 0.99 > explore → exploit
    if (pick(() => rs[k++], { id: 1 }).persona.name === 'a') a++;
  }
  assert.ok(a > 650 && a < 850, `a выбран ${a}/1000`);   // ожидание ≈ 75%
});

test('persona: exploration выбирает равновероятно', () => {
  let k = 0; const rs = [0.01, 0.9];
  const r = pick(() => rs[k++], { id: 1 }, { SVF_PERSONA_EXPLORE: '0.2' });
  assert.equal(r.personaMode, 'explore');
  assert.equal(r.persona.name, 'b');
});

test('persona: нет активных типажей → ошибка с подсказкой', () => {
  assert.throws(() => runCode(script, 'Pick persona', { input: [], nodes: { 'Next product (status=new)': [{ id: 1 }] } }), /No active personas/);
});

// ---------------------------------------------------------------- 10 Publish
const fan = (row, env = ENV) => runCode(publish, 'Fan-out platforms', {
  input: [row || {}], env, nodes: { 'When called by another workflow': [{ productId: 4 }] },
});

test('publish: защита от двойной публикации', () => {
  assert.throws(() => fan({ id: 4, status: 'published' }), /double publish guard/);
  assert.throws(() => fan(null), /not found/);
});

test('publish: fan-out по всем платформам, включена только pinterest', () => {
  const out = fan({ id: 4, status: 'awaiting_approval', short_url: 'https://x.y/z' });
  assert.deepEqual(out.map(i => [i.json.platform, i.json.enabled]), [['pinterest', true], ['tiktok', false], ['youtube', false], ['instagram', false]]);
});

test('publish: нет реализованной платформы в SVF_PLATFORMS → явная ошибка', () => {
  assert.throws(() => fan({ id: 4, status: 'awaiting_approval' }, { SVF_PLATFORMS: 'tiktok' }), /no implemented platform/);
});

// ---------------------------------------------------------------- 11 Pinterest
test('pinterest: валидация конфигурации до API', () => {
  const ctx = (env, input) => ({ env, nodes: { 'When called by another workflow': [input] } });
  const input = { productId: 1, videoPath: '/data/media/out/1.mp4', title: 'T'.repeat(300), description: 'D'.repeat(2000), link: 'https://go.x/a' };
  assert.throws(() => runCode(pinterest, 'Validate input', ctx({ SVF_PINTEREST_BOARD_ID: '000000000000000000', SVF_PINTEREST_API_BASE: 'https://api.pinterest.com/v5' }, input)), /BOARD_ID/);
  const ok = runCode(pinterest, 'Validate input', ctx({ SVF_PINTEREST_BOARD_ID: '123456789012', SVF_PINTEREST_API_BASE: 'https://api.pinterest.com/v5' }, input))[0].json;
  assert.equal(ok.title.length, 100);
  assert.equal(ok.description.length, 800);
});

test('pinterest: поллинг медиа — failed/timeout/ready', () => {
  const run = (status, runIndex) => runCode(pinterest, 'Check media status', { input: [{ status }], runIndex });
  assert.throws(() => run('failed', 0), /processing failed/);
  assert.throws(() => run('processing', 29), /timeout/);
  assert.equal(run('processing', 3)[0].json.ready, false);
  assert.equal(run('succeeded', 3)[0].json.ready, true);
});

// ---------------------------------------------------------------- 20 Analytics
test('analytics: Shlink для своих ссылок, Pinterest outbound для Amazon, ошибки API не ломают расчёт', () => {
  const live = [
    { id: 1, persona: 'a', short_code: 'abc', clicks: 5 },
    { id: 2, persona: 'b', short_code: '', clicks: 2, pin_id: '99' },
    { id: 3, persona: 'b', short_code: 'x', clicks: 7 },
  ];
  const out = runCode(analytics, 'Compute metrics', { nodes: {
    'Live pins': live,
    'Shlink: visits': [{ visitsSummary: { total: 12, nonBots: 10 } }, { error: '404' }, { error: 'timeout' }],
    'Pinterest: pin analytics': [{ error: 'x' }, { all: { summary_metrics: { IMPRESSION: 1000, OUTBOUND_CLICK: 15, SAVE: 4, VIDEO_MRC_VIEW: 300 } } }, { error: 'x' }],
  } }).map(i => i.json);
  assert.equal(out[0].clicks, 10);          // nonBots из Shlink
  assert.equal(out[1].clicks, 15);          // Amazon → OUTBOUND_CLICK
  assert.equal(out[1].impressions, 1000);
  assert.equal(out[2].clicks, 7);           // сбой Shlink → последнее известное значение
  const ps = runCode(analytics, 'Persona stats', { nodes: { 'Compute metrics': out } }).map(i => i.json);
  assert.deepEqual(ps.find(p => p.name === 'b'), { name: 'b', pins: 2, avg_clicks: 11, ctr: 0.022 });
});

test('analytics: только реально опубликованные пины', () => {
  const out = runCode(analytics, 'Live pins', { input: [{ id: 1, status: 'published' }, { id: 2, status: 'published_dry_run' }, { id: 3, status: 'published_manual' }, {}] });
  assert.deepEqual(out.map(i => i.json.id), [1, 3]);
});

// ---------------------------------------------------------------- 21 Healthcheck
test('healthcheck: конфиг — ошибки и предупреждения', () => {
  const r = runCode(health, 'Config check', { env: { SVF_PUBLISH_MODE: 'prod', SVF_TELEGRAM_ADMIN_CHAT_ID: 'abc', SVF_PLATFORMS: 'pinterest,myspace', SVF_LLM_BASE_URL: 'http://x' } })[0].json;
  assert.ok(r.issues.some(x => /SVF_PUBLISH_MODE/.test(x)));
  assert.ok(r.issues.some(x => /ADMIN_CHAT_ID/.test(x)));
  assert.ok(r.issues.some(x => /https/.test(x)));
  assert.ok(r.warnings.some(x => /myspace/.test(x)));
});

test('healthcheck: группа без SVF_TELEGRAM_APPROVER_IDS → предупреждение', () => {
  const warn = env => runCode(health, 'Config check', { env }).at(0).json.warnings.some(x => /APPROVER_IDS/.test(x));
  assert.equal(warn({ SVF_TELEGRAM_ADMIN_CHAT_ID: '-100500100' }), true);
  assert.equal(warn({ SVF_TELEGRAM_ADMIN_CHAT_ID: '-100500100', SVF_TELEGRAM_APPROVER_IDS: '7' }), false);
  assert.equal(warn({ SVF_TELEGRAM_ADMIN_CHAT_ID: '123456' }), false);
});

test('healthcheck: без проблем молчит по cron, отвечает на /health и ручной запуск', () => {
  const run = extra => runCode(health, 'Evaluate', { nodes: {
    'Config check': [{ issues: [], warnings: [] }],
    'Disk & media': [{ stdout: JSON.stringify({ writable: true, ffmpeg: 'x', font: true, disk_used_pct: 10, media_mb: 1, music_files: 1, deleted: 0 }) }],
    'Shlink health': [{ status: 'pass' }], 'LLM: list models': [{ data: [] }],
    'Pipeline state': [{ id: 1, status: 'new' }], ...extra,
  } })[0].json.notify;
  assert.equal(run({}), false);
  assert.equal(run({ 'When called by another workflow': [{ source: 'telegram' }] }), true);
  assert.equal(run({ 'Run manually': [{}] }), true);
});

test('healthcheck: зависший rendering и пустая очередь попадают в отчёт', () => {
  const old = new Date(Date.now() - 5 * 36e5).toISOString();
  const r = runCode(health, 'Evaluate', { nodes: {
    'Config check': [{ issues: [], warnings: [] }],
    'Disk & media': [{ stdout: JSON.stringify({ media_dir: '/data/media', writable: true, ffmpeg: 'ffmpeg 7.1', font: true, disk_used_pct: 85, media_mb: 120, music_files: 2, deleted: 3 }) }],
    'Shlink health': [{ status: 'pass' }],
    'LLM: list models': [{ data: [] }],
    'Pipeline state': [{ id: 1, status: 'rendering', updatedAt: old }],
  } })[0].json;
  assert.equal(r.notify, true);
  assert.match(r.text, /rendering/);
  assert.match(r.text, /Очередь пуста/);
  assert.match(r.text, /85%/);
});

// ---------------------------------------------------------------- 22 KPI
function runKpi(days = 28, env = {}) {
  const d = demo.build();
  return runCode(kpi, 'Compute KPIs', {
    env: { SVF_COST_INFRA_MONTH: '5', SVF_HOURLY_RATE: '15', SVF_MANUAL_MINUTES_PER_VIDEO: '8', SVF_BASELINE_MINUTES_PER_VIDEO: '45', ...env },
    nodes: {
      Params: [{ days, generatedAt: new Date(d.end + 36e5).toISOString() }],
      'Get products': d.products, 'Get events': d.events, 'Get personas': d.personas,
    },
  })[0].json;
}

test('kpi: воронка и качество согласованы', () => {
  const { report } = runKpi();
  const f = report.funnel;
  assert.ok(f.scripted >= f.rendered && f.rendered >= f.approved && f.approved >= f.published);
  assert.equal(report.quality.approval_rate, Math.round(f.approved / (f.approved + f.rejected) * 1e4) / 1e4);
  assert.ok(report.quality.cycle_time_median_h > 0);
});

test('kpi: затраты и ROI считаются по формулам METRICS.md', () => {
  const { report } = runKpi();
  const c = report.cost;
  assert.equal(c.infra, Math.round(5 * 28 / 30 * 100) / 100);
  assert.equal(c.labor, Math.round(report.funnel.rendered * 8 / 60 * 15 * 100) / 100);
  assert.ok(Math.abs(c.total - (c.llm + c.infra + c.tools + c.labor)) < 0.02);
  const roi = (report.unit.revenue - c.total) / c.total;
  assert.ok(Math.abs(report.unit.roi - roi) < 0.01);
  assert.equal(report.automation.time_reduction, Math.round((45 - 8) / 45 * 1e4) / 1e4);
});

test('kpi: A/B — лидер по CTR и z-тест', () => {
  const { report } = runKpi();
  assert.equal(report.ab.personas[0].name, 'neon_brunette');
  assert.ok(report.ab.test && report.ab.test.p_value >= 0 && report.ab.test.p_value <= 1);
});

test('kpi: короткий период использует прирост по снимкам, а не накопительный итог', () => {
  const week = runKpi(7).report;
  const month = runKpi(28).report;
  assert.equal(week.reach.basis, 'period_delta');
  assert.ok(week.reach.impressions < month.reach.impressions);
});

test('kpi: пустые таблицы не ломают отчёт (деление на ноль → null)', () => {
  const r = runCode(kpi, 'Compute KPIs', { nodes: { Params: [{ days: 7, generatedAt: new Date().toISOString() }], 'Get products': [{}], 'Get events': [{}], 'Get personas': [{}] } })[0].json;
  assert.equal(r.report.unit.cpc, null);              // нет кликов → CPC не определён
  assert.equal(r.report.unit.roi, -1);                 // затраты без выручки = −100%
  assert.match(r.text, /KPI за 7/);
});
