// Сгенерировано tools/demo_kpi.js — не править руками.
window.SVF_DASHBOARD = {
 "synthetic": true,
 "note": "Синтетические детерминированные данные (seed 42), посчитанные production-кодом SVF 22. Не реальные результаты.",
 "generated_by": "tools/demo_kpi.js",
 "env": {
  "SVF_CURRENCY": "EUR",
  "SVF_COST_INFRA_MONTH": "5",
  "SVF_COST_INFRA_SHARE": "1",
  "SVF_COST_TOOLS_MONTH": "0",
  "SVF_HOURLY_RATE": "15",
  "SVF_MANUAL_MINUTES_PER_VIDEO": "8",
  "SVF_BASELINE_MINUTES_PER_VIDEO": "45",
  "SVF_BASELINE_HOURLY_RATE": "25",
  "SVF_LLM_PRICE_IN_PER_1M": "0.30",
  "SVF_LLM_PRICE_OUT_PER_1M": "2.50"
 },
 "total": {
  "generated_at": "2026-12-31T22:00:00.000Z",
  "period_days": 28,
  "funnel": {
   "scripted": 27,
   "rendered": 25,
   "approved": 21,
   "rejected": 4,
   "published": 21,
   "script_failed": 1,
   "render_failed": 1,
   "publish_failed": 0,
   "workflow_errors": 1
  },
  "quality": {
   "approval_rate": 0.84,
   "render_success_rate": 0.9615,
   "publish_success_rate": 1,
   "script_success_rate": 0.9643,
   "cycle_time_median_h": 14.39
  },
  "reach": {
   "basis": "cumulative",
   "live_pins": 22,
   "impressions": 145254,
   "video_views": 45028,
   "saves": 871,
   "clicks": 2451,
   "outbound_clicks": 2451,
   "ctr": 0.0169,
   "engagement_rate": 0.0229
  },
  "cost": {
   "currency": "EUR",
   "llm": 0.04,
   "infra": 4.67,
   "tools": 0,
   "labor": 50,
   "total": 54.7
  },
  "unit": {
   "cost_per_video": 2.19,
   "cost_per_pin": 2.6,
   "cpm": 0.38,
   "cpc": 0.02,
   "epc": 0.03,
   "revenue": 82.4,
   "profit": 27.7,
   "roi": 0.5063,
   "roas": 1.51,
   "llm_cost_per_script": 0.0014
  },
  "automation": {
   "baseline_min_per_video": 45,
   "actual_min_per_video": 8,
   "hours_saved": 15.42,
   "value_saved": 231.25,
   "time_reduction": 0.8222
  },
  "ab": {
   "personas": [
    {
     "name": "neon_brunette",
     "pins": 10,
     "clicks": 1289,
     "impressions": 62353,
     "avg_clicks": 128.9,
     "ctr": 0.0207
    },
    {
     "name": "disco_blonde",
     "pins": 8,
     "clicks": 878,
     "impressions": 60304,
     "avg_clicks": 109.75,
     "ctr": 0.0146
    },
    {
     "name": "street_redhead",
     "pins": 4,
     "clicks": 284,
     "impressions": 22597,
     "avg_clicks": 71,
     "ctr": 0.0126
    }
   ],
   "test": {
    "leader": "neon_brunette",
    "runner_up": "disco_blonde",
    "lift": 0.4199,
    "z": 8.12,
    "p_value": 0,
    "significant": true
   },
   "active_personas": 3
  },
  "series": [
   {
    "date": "2026-12-04",
    "impressions": 223,
    "clicks": 4,
    "pins": 1
   },
   {
    "date": "2026-12-05",
    "impressions": 445,
    "clicks": 7,
    "pins": 1
   },
   {
    "date": "2026-12-06",
    "impressions": 1266,
    "clicks": 20,
    "pins": 2
   },
   {
    "date": "2026-12-07",
    "impressions": 1687,
    "clicks": 26,
    "pins": 2
   },
   {
    "date": "2026-12-08",
    "impressions": 2109,
    "clicks": 33,
    "pins": 2
   },
   {
    "date": "2026-12-09",
    "impressions": 3428,
    "clicks": 55,
    "pins": 3
   },
   {
    "date": "2026-12-10",
    "impressions": 4000,
    "clicks": 64,
    "pins": 3
   },
   {
    "date": "2026-12-11",
    "impressions": 6429,
    "clicks": 95,
    "pins": 4
   },
   {
    "date": "2026-12-12",
    "impressions": 9678,
    "clicks": 150,
    "pins": 5
   },
   {
    "date": "2026-12-13",
    "impressions": 14924,
    "clicks": 240,
    "pins": 6
   },
   {
    "date": "2026-12-14",
    "impressions": 20740,
    "clicks": 319,
    "pins": 7
   },
   {
    "date": "2026-12-15",
    "impressions": 22625,
    "clicks": 348,
    "pins": 7
   },
   {
    "date": "2026-12-16",
    "impressions": 28709,
    "clicks": 435,
    "pins": 8
   },
   {
    "date": "2026-12-17",
    "impressions": 36716,
    "clicks": 553,
    "pins": 9
   },
   {
    "date": "2026-12-18",
    "impressions": 45066,
    "clicks": 666,
    "pins": 10
   },
   {
    "date": "2026-12-19",
    "impressions": 59130,
    "clicks": 970,
    "pins": 12
   },
   {
    "date": "2026-12-20",
    "impressions": 62826,
    "clicks": 1031,
    "pins": 12
   },
   {
    "date": "2026-12-21",
    "impressions": 69057,
    "clicks": 1150,
    "pins": 13
   },
   {
    "date": "2026-12-22",
    "impressions": 76599,
    "clicks": 1259,
    "pins": 14
   },
   {
    "date": "2026-12-23",
    "impressions": 85877,
    "clicks": 1426,
    "pins": 15
   },
   {
    "date": "2026-12-24",
    "impressions": 90170,
    "clicks": 1497,
    "pins": 15
   },
   {
    "date": "2026-12-25",
    "impressions": 98178,
    "clicks": 1615,
    "pins": 16
   },
   {
    "date": "2026-12-26",
    "impressions": 105966,
    "clicks": 1753,
    "pins": 17
   },
   {
    "date": "2026-12-27",
    "impressions": 116948,
    "clicks": 1970,
    "pins": 19
   },
   {
    "date": "2026-12-28",
    "impressions": 121821,
    "clicks": 2053,
    "pins": 19
   },
   {
    "date": "2026-12-29",
    "impressions": 128745,
    "clicks": 2171,
    "pins": 20
   },
   {
    "date": "2026-12-30",
    "impressions": 135334,
    "clicks": 2283,
    "pins": 21
   },
   {
    "date": "2026-12-31",
    "impressions": 140347,
    "clicks": 2367,
    "pins": 21
   },
   {
    "date": "2027-01-01",
    "impressions": 145254,
    "clicks": 2451,
    "pins": 22
   }
  ],
  "pipeline": {
   "published": 22,
   "rejected": 4,
   "script_failed": 1,
   "render_failed": 1
  }
 },
 "weeks": [
  {
   "label": "Неделя 1",
   "from": "2026-12-05",
   "to": "2026-12-11",
   "generated_at": "2026-12-10T22:00:00.000Z",
   "period_days": 7,
   "funnel": {
    "scripted": 6,
    "rendered": 6,
    "approved": 4,
    "rejected": 2,
    "published": 4,
    "script_failed": 1,
    "render_failed": 0,
    "publish_failed": 0,
    "workflow_errors": 0
   },
   "quality": {
    "approval_rate": 0.6667,
    "render_success_rate": 1,
    "publish_success_rate": 1,
    "script_success_rate": 0.8571,
    "cycle_time_median_h": 12.25
   },
   "reach": {
    "basis": "snapshot_delta",
    "live_pins": 4,
    "impressions": 6206,
    "clicks": 91,
    "ctr": 0.0147
   },
   "cost": {
    "currency": "EUR",
    "llm": 0.01,
    "infra": 1.17,
    "tools": 0,
    "labor": 12,
    "total": 13.17
   },
   "unit": {
    "cost_per_video": 2.2,
    "cost_per_pin": 3.29,
    "cpm": 2.12,
    "cpc": 0.14,
    "epc": 0.25,
    "revenue": 22.37,
    "profit": 9.2,
    "roi": 0.698,
    "roas": 1.7,
    "llm_cost_per_script": 0.0013
   },
   "automation": {
    "baseline_min_per_video": 45,
    "actual_min_per_video": 8,
    "hours_saved": 3.7,
    "value_saved": 55.5,
    "time_reduction": 0.8222
   },
   "ab": {
    "personas": [
     {
      "name": "neon_brunette",
      "pins": 10,
      "clicks": 1289,
      "impressions": 62353,
      "avg_clicks": 128.9,
      "ctr": 0.0207
     },
     {
      "name": "disco_blonde",
      "pins": 8,
      "clicks": 878,
      "impressions": 60304,
      "avg_clicks": 109.75,
      "ctr": 0.0146
     },
     {
      "name": "street_redhead",
      "pins": 4,
      "clicks": 284,
      "impressions": 22597,
      "avg_clicks": 71,
      "ctr": 0.0126
     }
    ],
    "test": {
     "leader": "neon_brunette",
     "runner_up": "disco_blonde",
     "lift": 0.4199,
     "z": 8.12,
     "p_value": 0,
     "significant": true
    },
    "active_personas": 3
   },
   "pipeline": {
    "published": 22,
    "rejected": 4,
    "script_failed": 1,
    "render_failed": 1
   }
  },
  {
   "label": "Неделя 2",
   "from": "2026-12-12",
   "to": "2026-12-18",
   "generated_at": "2026-12-17T22:00:00.000Z",
   "period_days": 7,
   "funnel": {
    "scripted": 7,
    "rendered": 7,
    "approved": 5,
    "rejected": 1,
    "published": 5,
    "script_failed": 0,
    "render_failed": 0,
    "publish_failed": 0,
    "workflow_errors": 1
   },
   "quality": {
    "approval_rate": 0.8333,
    "render_success_rate": 1,
    "publish_success_rate": 1,
    "script_success_rate": 1,
    "cycle_time_median_h": 12.23
   },
   "reach": {
    "basis": "snapshot_delta",
    "live_pins": 10,
    "impressions": 38637,
    "clicks": 571,
    "ctr": 0.0148
   },
   "cost": {
    "currency": "EUR",
    "llm": 0.01,
    "infra": 1.17,
    "tools": 0,
    "labor": 14,
    "total": 15.18
   },
   "unit": {
    "cost_per_video": 2.17,
    "cost_per_pin": 3.04,
    "cpm": 0.39,
    "cpc": 0.03,
    "epc": 0.04,
    "revenue": 22.53,
    "profit": 7.35,
    "roi": 0.4846,
    "roas": 1.48,
    "llm_cost_per_script": 0.0013
   },
   "automation": {
    "baseline_min_per_video": 45,
    "actual_min_per_video": 8,
    "hours_saved": 4.32,
    "value_saved": 64.75,
    "time_reduction": 0.8222
   },
   "ab": {
    "personas": [
     {
      "name": "neon_brunette",
      "pins": 10,
      "clicks": 1289,
      "impressions": 62353,
      "avg_clicks": 128.9,
      "ctr": 0.0207
     },
     {
      "name": "disco_blonde",
      "pins": 8,
      "clicks": 878,
      "impressions": 60304,
      "avg_clicks": 109.75,
      "ctr": 0.0146
     },
     {
      "name": "street_redhead",
      "pins": 4,
      "clicks": 284,
      "impressions": 22597,
      "avg_clicks": 71,
      "ctr": 0.0126
     }
    ],
    "test": {
     "leader": "neon_brunette",
     "runner_up": "disco_blonde",
     "lift": 0.4199,
     "z": 8.12,
     "p_value": 0,
     "significant": true
    },
    "active_personas": 3
   },
   "pipeline": {
    "published": 22,
    "rejected": 4,
    "script_failed": 1,
    "render_failed": 1
   }
  },
  {
   "label": "Неделя 3",
   "from": "2026-12-19",
   "to": "2026-12-25",
   "generated_at": "2026-12-24T22:00:00.000Z",
   "period_days": 7,
   "funnel": {
    "scripted": 7,
    "rendered": 7,
    "approved": 6,
    "rejected": 1,
    "published": 6,
    "script_failed": 0,
    "render_failed": 0,
    "publish_failed": 0,
    "workflow_errors": 0
   },
   "quality": {
    "approval_rate": 0.8571,
    "render_success_rate": 1,
    "publish_success_rate": 1,
    "script_success_rate": 1,
    "cycle_time_median_h": 15.61
   },
   "reach": {
    "basis": "snapshot_delta",
    "live_pins": 16,
    "impressions": 53112,
    "clicks": 949,
    "ctr": 0.0179
   },
   "cost": {
    "currency": "EUR",
    "llm": 0.01,
    "infra": 1.17,
    "tools": 0,
    "labor": 14,
    "total": 15.18
   },
   "unit": {
    "cost_per_video": 2.17,
    "cost_per_pin": 2.53,
    "cpm": 0.29,
    "cpc": 0.02,
    "epc": 0.02,
    "revenue": 19.99,
    "profit": 4.81,
    "roi": 0.3172,
    "roas": 1.32,
    "llm_cost_per_script": 0.0014
   },
   "automation": {
    "baseline_min_per_video": 45,
    "actual_min_per_video": 8,
    "hours_saved": 4.32,
    "value_saved": 64.75,
    "time_reduction": 0.8222
   },
   "ab": {
    "personas": [
     {
      "name": "neon_brunette",
      "pins": 10,
      "clicks": 1289,
      "impressions": 62353,
      "avg_clicks": 128.9,
      "ctr": 0.0207
     },
     {
      "name": "disco_blonde",
      "pins": 8,
      "clicks": 878,
      "impressions": 60304,
      "avg_clicks": 109.75,
      "ctr": 0.0146
     },
     {
      "name": "street_redhead",
      "pins": 4,
      "clicks": 284,
      "impressions": 22597,
      "avg_clicks": 71,
      "ctr": 0.0126
     }
    ],
    "test": {
     "leader": "neon_brunette",
     "runner_up": "disco_blonde",
     "lift": 0.4199,
     "z": 8.12,
     "p_value": 0,
     "significant": true
    },
    "active_personas": 3
   },
   "pipeline": {
    "published": 22,
    "rejected": 4,
    "script_failed": 1,
    "render_failed": 1
   }
  },
  {
   "label": "Неделя 4",
   "from": "2026-12-26",
   "to": "2027-01-01",
   "generated_at": "2026-12-31T22:00:00.000Z",
   "period_days": 7,
   "funnel": {
    "scripted": 7,
    "rendered": 5,
    "approved": 6,
    "rejected": 0,
    "published": 6,
    "script_failed": 0,
    "render_failed": 1,
    "publish_failed": 0,
    "workflow_errors": 0
   },
   "quality": {
    "approval_rate": 1,
    "render_success_rate": 0.8333,
    "publish_success_rate": 1,
    "script_success_rate": 1,
    "cycle_time_median_h": 15.35
   },
   "reach": {
    "basis": "snapshot_delta",
    "live_pins": 22,
    "impressions": 47076,
    "clicks": 836,
    "ctr": 0.0178
   },
   "cost": {
    "currency": "EUR",
    "llm": 0.01,
    "infra": 1.17,
    "tools": 0,
    "labor": 10,
    "total": 11.18
   },
   "unit": {
    "cost_per_video": 2.24,
    "cost_per_pin": 1.86,
    "cpm": 0.24,
    "cpc": 0.01,
    "epc": 0.02,
    "revenue": 17.51,
    "profit": 6.33,
    "roi": 0.5668,
    "roas": 1.57,
    "llm_cost_per_script": 0.0013
   },
   "automation": {
    "baseline_min_per_video": 45,
    "actual_min_per_video": 8,
    "hours_saved": 3.08,
    "value_saved": 46.25,
    "time_reduction": 0.8222
   },
   "ab": {
    "personas": [
     {
      "name": "neon_brunette",
      "pins": 10,
      "clicks": 1289,
      "impressions": 62353,
      "avg_clicks": 128.9,
      "ctr": 0.0207
     },
     {
      "name": "disco_blonde",
      "pins": 8,
      "clicks": 878,
      "impressions": 60304,
      "avg_clicks": 109.75,
      "ctr": 0.0146
     },
     {
      "name": "street_redhead",
      "pins": 4,
      "clicks": 284,
      "impressions": 22597,
      "avg_clicks": 71,
      "ctr": 0.0126
     }
    ],
    "test": {
     "leader": "neon_brunette",
     "runner_up": "disco_blonde",
     "lift": 0.4199,
     "z": 8.12,
     "p_value": 0,
     "significant": true
    },
    "active_personas": 3
   },
   "pipeline": {
    "published": 22,
    "rejected": 4,
    "script_failed": 1,
    "render_failed": 1
   }
  }
 ]
};
