// Parsing of SVF 22 reports and the weekly trend. Pure functions, no DOM:
// loaded by index.html via <script src> and by tests/dashboard_reports.test.js via require().
'use strict';
(function (root) {
  const DAY = 864e5;
  const SECTIONS = ['funnel', 'reach', 'cost', 'unit'];
  const isObj = v => typeof v === 'object' && v !== null && !Array.isArray(v);

  // SVF 22 writes [{report, text}] (Convert to File, mode "once"); {report} and a bare report also work.
  function unwrap(raw) {
    const first = Array.isArray(raw) ? raw[0] : raw;
    const r = first && first.report ? first.report : first;
    if (!isObj(r) || SECTIONS.some(k => !isObj(r[k]))) {
      const e = new Error(SECTIONS.join(', ')); e.notReport = true; throw e;
    }
    return r;
  }

  const day = t => new Date(t).toISOString().slice(0, 10);

  function isoWeek(t) {
    const d = new Date(day(t) + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));     // Thursday decides the ISO year
    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
  }

  // Reports → { total, weeks, skipped }.
  // total: the newest report. weeks: 7-day reports that do not overlap, oldest first, so an ad-hoc
  // /stats between two Mondays is not counted twice. skipped: reports left out of the trend.
  function combine(raws) {
    const reports = raws.map(unwrap)
      .map(r => ({ r, t: Date.parse(r.generated_at) }))
      .sort((a, b) => (a.t || 0) - (b.t || 0));
    if (!reports.length) throw new Error('no reports');
    const weeks = [];
    let lastEnd = -Infinity;
    for (const { r, t } of reports) {
      if (!Number.isFinite(t) || Number(r.period_days) !== 7) continue;
      if (t - lastEnd < 6.5 * DAY) continue;                     // half a day of slack: DST, late start
      lastEnd = t;
      weeks.push({ ...r, label: `Week ${isoWeek(t - DAY)}`, from: day(t - 7 * DAY), to: day(t - DAY) });
    }
    const total = reports[reports.length - 1].r;
    // One week is not a trend: keep the single-report view.
    return { total, weeks: weeks.length > 1 ? weeks : [], synthetic: false,
      count: reports.length, skipped: weeks.length > 1 ? reports.length - weeks.length : 0 };
  }

  const api = { unwrap, combine, isoWeek };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SVF_REPORTS = api;
})(typeof window !== 'undefined' ? window : globalThis);
