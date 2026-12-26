// Тесты разбора отчётов SVF 22 и недельного тренда дашборда (docs/dashboard/reports.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { unwrap, combine, isoWeek } = require('../docs/dashboard/reports');

const report = (date, days = 7, impressions = 100) => ({
  generated_at: `${date}T08:00:00.000Z`, period_days: days,
  funnel: { scripted: 1 }, reach: { impressions }, cost: { total: 1 }, unit: { roi: 0 },
});
const file = (...a) => [{ report: report(...a), text: 'x' }];   // формат, который пишет SVF 22

test('reports: принимает файл SVF 22 (массив), {report} и сам отчёт', () => {
  const r = report('2026-12-07');
  for (const raw of [[{ report: r, text: '' }], { report: r }, r]) assert.equal(unwrap(raw), r);
});

test('reports: чужой JSON → ошибка notReport', () => {
  for (const raw of [null, 1, [], {}, [{}], { report: { funnel: {} } }, { funnel: [], reach: {}, cost: {}, unit: {} }]) {
    assert.throws(() => unwrap(raw), e => e.notReport === true, JSON.stringify(raw));
  }
});

test('reports: недели по возрастанию даты, плитки — из самого нового отчёта', () => {
  const c = combine([file('2026-12-21', 7, 3), file('2026-12-07', 7, 1), file('2026-12-14', 7, 2)]);
  assert.deepEqual(c.weeks.map(w => w.reach.impressions), [1, 2, 3]);
  assert.equal(c.total.reach.impressions, 3);
  assert.deepEqual([c.weeks[0].label, c.weeks[0].from, c.weeks[0].to], ['Week 49', '2026-11-30', '2026-12-06']);
  assert.equal(c.skipped, 0);
});

test('reports: /stats между понедельниками и другой период не попадают в тренд', () => {
  const c = combine([file('2026-12-07'), file('2026-12-09'), file('2026-12-14'), file('2026-12-16', 30, 9)]);
  assert.deepEqual(c.weeks.map(w => w.to), ['2026-12-06', '2026-12-13']);
  assert.equal(c.skipped, 2);
  assert.equal(c.total.reach.impressions, 9);
});

test('reports: один отчёт — без тренда', () => {
  const c = combine([file('2026-12-07')]);
  assert.deepEqual([c.weeks.length, c.skipped, c.count], [0, 0, 1]);
});

test('reports: номер недели ISO на границе года', () => {
  assert.equal(isoWeek(Date.parse('2026-12-31')), 53);
  assert.equal(isoWeek(Date.parse('2027-01-03')), 53);
  assert.equal(isoWeek(Date.parse('2027-01-04')), 1);
});
