# Metrics

> Все KPI фабрики: что считается, по каким формулам, как читать A/B-тест типажей.
> Источник истины — Code-нода `Compute KPIs` в `22_kpi_report` (`KPI_COMPUTE` в `tools/build_workflows.py`), покрыта юнит-тестами (`tests/code_nodes.test.js`).

## 1. Откуда данные

| Источник | Что даёт | Кто пишет |
|---|---|---|
| `svf_events` | события воронки (`scripted`, `rendered`, `approved`, `rejected`, `published`, `*_failed`, `workflow_error`), `revenue`, стоимость LLM, `metrics_snapshot` | все workflow |
| `svf_products` | статус, типаж, накопленные `impressions`, `video_views`, `saves`, `clicks`, `outbound_clicks` по пину | `20_analytics` (Pinterest Analytics + Shlink) |
| `svf_personas` | список типажей и веса бандита | `00_setup`, `20_analytics` |
| `.env` | модель затрат (`SVF_COST_*`, `SVF_LLM_PRICE_*`, `SVF_HOURLY_RATE`, `SVF_BASELINE_*`) | владелец |

**Период** — последние `N` дней (`/stats N`, иначе `SVF_KPI_DAYS`, иначе 7). События фильтруются по `ts`.
**Охват** считается как прирост за период: текущие накопленные значения минус последний `metrics_snapshot` до начала периода (`basis: period_delta`). Если снимка ещё нет — накопительно (`basis: cumulative`, в Telegram помечено «накоп.»).
Деление на ноль → `null` (в отчёте «—»), а не 0 или ∞.

## 2. Формулы

### 2.1 Воронка и качество

| Метрика | Формула | Норма для MVP |
|---|---|---|
| Script success | `scripted / (scripted + script_failed)` | ≥ 95% |
| Render success | `rendered / (rendered + render_failed)` | ≥ 90% |
| Approval rate | `approved / (approved + rejected)` | 70–90% (100% = слишком мягкий отбор) |
| Publish success | `published / (published + publish_failed)` | ≥ 95% |
| Cycle time | медиана часов от первого `scripted` до `published` по товару | < 24 ч (1 товар/день) |

### 2.2 Охват

| Метрика | Формула |
|---|---|
| CTR | `clicks / impressions` |
| Engagement rate | `(saves + clicks) / impressions` |

`clicks` — клики по пину (Pinterest) или не-бот-клики Shlink; `outbound_clicks` — переходы на витрину.

### 2.3 Затраты за период

```
llm    = Σ value событий scripted          # токены × SVF_LLM_PRICE_IN/OUT_PER_1M / 1e6
infra  = SVF_COST_INFRA_MONTH × SVF_COST_INFRA_SHARE × days / 30
tools  = SVF_COST_TOOLS_MONTH × days / 30
labor  = rendered × SVF_MANUAL_MINUTES_PER_VIDEO / 60 × SVF_HOURLY_RATE
total  = llm + infra + tools + labor
```

LLM на бесплатном тарифе фактически 0 €, но считается по прайсу платного тарифа — «теневая» стоимость, чтобы видеть цену при масштабировании.

### 2.4 Юнит-экономика и доходность

| Метрика | Формула | Смысл |
|---|---|---|
| Cost per video | `total / rendered` | себестоимость ролика |
| Cost per pin | `total / published` | себестоимость опубликованного пина |
| **CPM** | `total × 1000 / impressions` | цена 1000 показов |
| **CPC** | `total / clicks` | цена клика |
| **EPC** | `revenue / clicks` | доход с клика; бизнес жив, пока `EPC > CPC` |
| Profit | `revenue − total` | |
| **ROI** | `(revenue − total) / total` | 0% = в ноль, 100% = вложенное удвоилось |
| **ROAS** | `revenue / total` | выручка на 1 € затрат; `ROAS = ROI + 1` |
| LLM cost per script | `llm / scripted` | |

`revenue` — сумма событий `revenue`, которые владелец вносит командой `/revenue` по данным Amazon PartnerNet (у Amazon нет API отчётов для малых партнёров).

### 2.5 Эффект автоматизации

```
hours_saved    = rendered × max(BASELINE_MIN − MANUAL_MIN, 0) / 60
value_saved    = hours_saved × (SVF_HOURLY_RATE || SVF_BASELINE_HOURLY_RATE)
time_reduction = (BASELINE_MIN − MANUAL_MIN) / BASELINE_MIN
```

Базовая линия `SVF_BASELINE_MINUTES_PER_VIDEO=45` — ручной процесс: придумать сценарий, написать промпт, смонтировать баннер, сократить ссылку, написать тексты, опубликовать. С фабрикой остаётся `SVF_MANUAL_MINUTES_PER_VIDEO=8`: сгенерировать видео в Grok/Pippit, отправить боту, нажать ✅.

## 3. A/B-тест типажей

### 3.1 Как устроено

- Типаж (persona) для каждого товара выбирает **epsilon-greedy бандит** в `01`: с вероятностью `SVF_PERSONA_EXPLORE` (0.2) — случайный (exploration), иначе — лучший по весу `√TikTok-views × фактический CTR на Pinterest` (exploitation).
- В отчёте типажи сортируются по CTR; **лидер сравнивается со вторым** z-тестом для двух долей.

### 3.2 Формулы

```
p1 = clicks_A / impressions_A          p2 = clicks_B / impressions_B
p  = (clicks_A + clicks_B) / (impressions_A + impressions_B)
SE = √( p(1−p) · (1/impressions_A + 1/impressions_B) )
z  = (p1 − p2) / SE
p-value = 2 · (1 − Φ(|z|))             lift = p1 / p2 − 1
significant = p-value < 0.05
```

### 3.3 Как читать простыми словами

- **lift** — насколько лидер лучше: `+54%` = CTR в 1,54 раза выше.
- **p-value** — вероятность увидеть такую (или бóльшую) разницу, если на самом деле типажи одинаковы. `p = 0.0004` → случайностью это объяснить почти невозможно. `p = 0.24` → в каждом четвёртом случае такая разница возникла бы просто из-за шума.
- **Confidence** ≈ `1 − p-value`. Порог 95% (`p < 0.05`) — договорённость, а не закон природы.
- **z** — на сколько стандартных ошибок различаются CTR. `|z| > 1.96` ⇔ `p < 0.05`.

| Ситуация | Решение |
|---|---|
| `significant`, показов у каждого ≥ 1 000 | лидер — победитель; можно снизить `SVF_PERSONA_EXPLORE` до 0.1 |
| не значимо, lift большой | данных мало — продолжать, бандит и так чаще показывает лидера |
| не значимо, lift < 10% | типажи равноценны; выбирать по другим критериям (стоимость генерации) |

**Подводные камни**: один «вирусный» пин тянет весь типаж (смотрите `pins` в отчёте; < 5 пинов — не делать выводов); сравнение со вторым, а не со всеми (при многих типажах растёт шанс ложной находки); разные товары у разных типажей — это не чистый эксперимент, а наблюдение.

### 3.4 Тот же lift — разный вывод

Одинаковый CTR, разный объём данных (иллюстрация):

| | Лидер | Второй | lift | z | p-value | Вывод |
|---|---|---|---|---|---|---|
| Мало данных | 18 / 980 (1.84%) | 10 / 860 (1.16%) | +58% | 1.18 | 0.24 | ждать |
| Много данных | 176 / 9 800 (1.80%) | 100 / 8 600 (1.16%) | +54% | 3.53 | 0.0004 | ✔ значимо |

## 4. Пример еженедельного отчёта

Вымышленные, но реалистичные данные: 1 товар/день, Pinterest, бесплатные тарифы, VPS 5 €/мес.

Вход за 7 дней: 7 сценариев (≈2 400 входных + 900 выходных токенов), 7 роликов + 1 сбой рендера, 6 одобрено, 1 отклонён, 6 опубликовано; 18 400 показов, 6 950 просмотров, 210 сохранений, 276 кликов; выручка 3,80 € (`/revenue`).

```
📈 KPI за 7 дн.
🏭 Производство: 7 сценариев → 7 роликов → 6 одобрено → 6 опубликовано
✅ Качество: одобрение 85.7% · рендер 87.5% · публикация 100.0% · цикл 9.5 ч · ошибок 0
👀 Охват: 18.400 показов · 6.950 просмотров · 276 кликов · CTR 1.5%
💸 Затраты: 1,19 EUR (LLM 0,02 EUR · инфра 1,17 EUR · сервисы 0,00 EUR · труд 0,00 EUR)
📐 Юнит: 0,17 EUR/ролик · CPM 0,06 EUR · CPC 0,00 EUR
💶 Выручка 3,80 EUR · прибыль 2,61 EUR · ROI 220.0% · ROAS 3.2
⏱ Автоматизация: −82.2% времени на ролик, сэкономлено 4,3 ч (≈ 107,92 EUR)
🧪 Типажи: neon_brunette CTR 1.8% (3 пин.) · disco_blonde CTR 1.2% (3 пин.) · p=0.0004 ✔ значимо
```

Фрагмент JSON (`media/reports/kpi-2026-11-30.json`):

```json
{
  "period_days": 7,
  "reach": { "basis": "period_delta", "impressions": 18400, "clicks": 276, "ctr": 0.015 },
  "cost":  { "currency": "EUR", "llm": 0.02, "infra": 1.17, "tools": 0, "labor": 0, "total": 1.19 },
  "unit":  { "cost_per_video": 0.17, "cpm": 0.06, "cpc": 0, "epc": 0.01, "revenue": 3.8, "profit": 2.61, "roi": 2.2001, "roas": 3.2 },
  "automation": { "hours_saved": 4.32, "value_saved": 107.92, "time_reduction": 0.8222 },
  "ab": { "test": { "leader": "neon_brunette", "runner_up": "disco_blonde", "lift": 0.5445, "z": 3.53, "p_value": 0.0004, "significant": true } }
}
```

### Как интерпретировать этот отчёт

- **Денежный ROI 220% обманчив**: труд не учтён (`SVF_HOURLY_RATE=0`). При ставке 25 €/ч труд = 7 × 8 мин ≈ 23,33 €, затраты ≈ 24,52 €, **ROI ≈ −85%**. Честный вывод: на 1 ролик/день affiliate не окупает время — для этого нужен рост CTR × конверсии или объёма.
- **Реальная ценность — автоматизация**: 45 → 8 минут на ролик (−82%), 4,3 ч в неделю.
- **Узкое место** — рендер 87,5% (1 из 8 видео битое) → смотреть `RUNBOOK.md`; одобрение 85,7% — нормально.
- **CPC ≈ 0,004 €** и **EPC ≈ 0,014 €**: `EPC > CPC`, т.е. каждый клик окупает себя по прямым затратам.
- **Типажи**: `neon_brunette` значимо лучше — бандит уже будет показывать его чаще; exploration оставить, пока типажей мало.

## 5. Команды бота

Работают только в чате `SVF_TELEGRAM_ADMIN_CHAT_ID`.

| Команда | Что делает | Пример |
|---|---|---|
| `/stats [дней]` | запускает `22_kpi_report` за `N` дней (по умолчанию `SVF_KPI_DAYS`), присылает отчёт как в §4, сохраняет JSON | `/stats` · `/stats 30` |
| `/kpi` | синоним `/stats` | |
| `/revenue <сумма> [#P<id>] [заметка]` | пишет событие `revenue` в `svf_events`; сумма > 0 и ≤ 100 000, запятая или точка; `#P<id>` привязывает к товару | `/revenue 3,80 #P12 Amazon Nov` |
| `/pin #P<id> <url>` | привязывает вручную опубликованный пин (режим `manual`), чтобы `20_analytics` собирала его метрики | `/pin #P12 https://www.pinterest.com/pin/123/` |
| `/health` | запускает `21_healthcheck` и присылает отчёт, даже если всё в порядке | `/health` |
| `/help` | список команд | |

Еженедельный отчёт приходит сам: понедельник 09:00 (`TZ`).

## 6. Настройка модели затрат

| Переменная | По умолчанию | Когда менять |
|---|---|---|
| `SVF_KPI_DAYS` | 7 | другой период отчёта |
| `SVF_LLM_PRICE_IN_PER_1M` / `_OUT_` | 0.30 / 2.50 | другой провайдер/модель |
| `SVF_COST_INFRA_MONTH` × `_SHARE` | 5 × 1 | VPS общий с другими сервисами → `_SHARE=0.3` |
| `SVF_COST_TOOLS_MONTH` | 0 | платные Grok/Pippit |
| `SVF_HOURLY_RATE` | 0 | честный ROI с учётом труда |
| `SVF_MANUAL_MINUTES_PER_VIDEO` | 8 | замерили реальное время |
| `SVF_BASELINE_MINUTES_PER_VIDEO` / `_HOURLY_RATE` | 45 / 25 | своя базовая линия |
