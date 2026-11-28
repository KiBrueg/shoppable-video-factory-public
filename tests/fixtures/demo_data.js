// Детерминированные СИНТЕТИЧЕСКИЕ данные: 4 недели работы фабрики, 3 типажа.
// Используются в тестах KPI и для демо-дашборда (tools/demo_kpi.js). Не реальные результаты.
'use strict';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build({ days = 28, end = Date.parse('2026-12-31T21:00:00Z'), seed = 42 } = {}) {
  const rnd = mulberry32(seed);
  const DAY = 864e5;
  const personas = [
    { name: 'neon_brunette', tiktok_views: 120000, active: true, ctr: 0.021 },
    { name: 'disco_blonde', tiktok_views: 80000, active: true, ctr: 0.015 },
    { name: 'street_redhead', tiktok_views: 30000, active: true, ctr: 0.011 },
  ];
  const products = [];
  const events = [];
  const iso = t => new Date(t).toISOString();
  const ev = (t, event, product_id = 0, value = 0, detail = '') => events.push({ ts: iso(t), event, product_id, value, detail, workflow: 'demo' });
  let id = 0;
  const totals = { impressions: 0, clicks: 0, saves: 0, video_views: 0, outbound_clicks: 0, pins: 0 };
  const start = end - days * DAY;
  for (let d = 0; d < days; d++) {
    const t0 = start + d * DAY + 9 * 36e5;
    id += 1;
    const persona = personas[d % 7 === 6 ? 2 : (rnd() < 0.55 ? 0 : 1)];
    const p = { id, status: 'new', persona: persona.name, pin_title: `Demo product ${id}`, clicks: 0, impressions: 0, saves: 0, video_views: 0, outbound_clicks: 0 };
    products.push(p);
    if (rnd() < 0.05) { ev(t0, 'script_failed', id); p.status = 'script_failed'; continue; }
    ev(t0, 'scripted', id, 0.0011 + rnd() * 0.0006, `persona=${persona.name}`); p.status = 'scripted';
    if (rnd() < 0.08) { ev(t0 + 3 * 36e5, 'render_failed', id); p.status = 'render_failed'; continue; }
    const tr = t0 + (2 + rnd() * 20) * 36e5;
    ev(tr, 'rendered', id); p.status = 'awaiting_approval';
    if (rnd() < 0.12) { ev(tr + 36e5, 'rejected', id); p.status = 'rejected'; continue; }
    ev(tr + 0.5 * 36e5, 'approved', id);
    ev(tr + 0.6 * 36e5, 'published', id, 0, 'pinterest:published'); p.status = 'published';
    // Метрики пина растут с возрастом.
    const age = (end - tr) / DAY;
    const impressions = Math.round((400 + rnd() * 900) * Math.min(age, 10));
    const clicks = Math.round(impressions * persona.ctr * (0.8 + rnd() * 0.4));
    Object.assign(p, { impressions, clicks, outbound_clicks: clicks, saves: Math.round(impressions * 0.006), video_views: Math.round(impressions * 0.31) });
  }
  // Ежедневные снимки итогов (как пишет SVF 20).
  for (let d = 0; d <= days; d++) {
    const t = start + d * DAY + 22 * 36e5;
    const live = products.filter(p => p.status === 'published' && events.some(e => e.event === 'published' && e.product_id === p.id && Date.parse(e.ts) <= t));
    const k = Math.min(1, (d + 1) / (days + 1));
    const s = { pins: live.length };
    for (const key of ['impressions', 'clicks', 'saves', 'video_views', 'outbound_clicks']) s[key] = Math.round(live.reduce((a, p) => a + p[key], 0) * k);
    ev(t, 'metrics_snapshot', 0, s.clicks, JSON.stringify(s));
  }
  // Выручка из PartnerNet, внесённая командой /revenue раз в неделю.
  for (let w = 1; w <= Math.floor(days / 7); w++) ev(start + w * 7 * DAY, 'revenue', 0, Math.round((14 + rnd() * 10) * 100) / 100, 'PartnerNet weekly');
  ev(start + 12 * DAY, 'workflow_error', 0, 0, 'demo transient error');
  for (const p of products) totals.pins += p.status === 'published' ? 1 : 0;
  return { products, events, personas: personas.map(({ ctr, ...rest }) => rest), end };
}

module.exports = { build };
