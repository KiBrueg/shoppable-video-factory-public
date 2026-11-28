#!/usr/bin/env node
// Генерирует данные для демо-дашборда (docs/dashboard/) из СИНТЕТИЧЕСКИХ данных
// tests/fixtures/demo_data.js, прогоняя их через настоящую Code-ноду
// "Compute KPIs" из workflows/22_kpi_report.json (та же логика, что в проде).
//
//   node tools/demo_kpi.js [--out docs/dashboard/demo-data.js]
//
// Результат — JS-файл `window.SVF_DASHBOARD = {...}`: подключается <script src>,
// поэтому дашборд открывается двойным кликом (file://) без сервера и fetch.
'use strict';
const fs = require('fs');
const path = require('path');
const { load, runCode } = require('../tests/harness');
const demo = require('../tests/fixtures/demo_data');

const ROOT = path.join(__dirname, '..');
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(ROOT, outArg > 0 ? process.argv[outArg + 1] : 'docs/dashboard/demo-data.js');

// Модель затрат как в .env.example, но с учётом труда (15 €/ч) — честный ROI.
const ENV = {
  SVF_CURRENCY: 'EUR', SVF_COST_INFRA_MONTH: '5', SVF_COST_INFRA_SHARE: '1', SVF_COST_TOOLS_MONTH: '0',
  SVF_HOURLY_RATE: '15', SVF_MANUAL_MINUTES_PER_VIDEO: '8',
  SVF_BASELINE_MINUTES_PER_VIDEO: '45', SVF_BASELINE_HOURLY_RATE: '25',
  SVF_LLM_PRICE_IN_PER_1M: '0.30', SVF_LLM_PRICE_OUT_PER_1M: '2.50',
};
const WEEKS = 4;
const DAY = 864e5;

const kpi = load('22_kpi_report.json');
const d = demo.build({ days: WEEKS * 7 });

function report(days, endTs) {
  return runCode(kpi, 'Compute KPIs', {
    env: ENV,
    nodes: {
      Params: [{ days, generatedAt: new Date(endTs).toISOString() }],
      'Get products': d.products, 'Get events': d.events, 'Get personas': d.personas,
    },
  })[0].json.report;
}

const end = d.end + 36e5; // отчёт формируется через час после последнего снимка
const total = report(WEEKS * 7, end);

// В проде недельный отчёт строится в конце недели, и охват = текущие метрики пинов −
// снимок до начала периода. Для РЕТРОСПЕКТИВНЫХ недель текущие метрики не подходят,
// поэтому охват недели считаем как разницу ежедневных снимков SVF 20 (total.series).
const series = total.series;
const at = i => series[Math.max(0, Math.min(series.length - 1, i))];
const r2 = x => Math.round(x * 100) / 100;
const ratio = (a, b) => (b > 0 ? a / b : null);
const weeks = [];
for (let w = WEEKS - 1; w >= 0; w--) {
  const r = report(7, end - w * 7 * DAY);
  const hi = series.length - 1 - w * 7, lo = hi - 7;
  const impressions = at(hi).impressions - (lo >= 0 ? at(lo).impressions : 0);
  const clicks = at(hi).clicks - (lo >= 0 ? at(lo).clicks : 0);
  r.reach = { basis: 'snapshot_delta', live_pins: at(hi).pins, impressions, clicks,
    ctr: Math.round(ratio(clicks, impressions) * 1e4) / 1e4 };
  r.unit.cpm = r2(ratio(r.cost.total, impressions / 1000));
  r.unit.cpc = r2(ratio(r.cost.total, clicks));
  r.unit.epc = r2(ratio(r.unit.revenue, clicks));
  delete r.series;
  weeks.push({ label: `Неделя ${WEEKS - w}`, from: at(Math.max(lo + 1, 0)).date, to: at(hi).date, ...r });
}

const data = {
  synthetic: true,
  note: 'Синтетические детерминированные данные (seed 42), посчитанные production-кодом SVF 22. Не реальные результаты.',
  generated_by: 'tools/demo_kpi.js',
  env: ENV,
  total,
  weeks,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, '// Сгенерировано tools/demo_kpi.js — не править руками.\nwindow.SVF_DASHBOARD = '
  + JSON.stringify(data, null, 1) + ';\n');
console.log(`ok: ${path.relative(ROOT, OUT)} · ${WEEKS} недели · ROI ${Math.round(total.unit.roi * 100)}% · CTR ${(total.reach.ctr * 100).toFixed(2)}%`);
