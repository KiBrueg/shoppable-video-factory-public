# Архитектура — Shoppable Video Factory v2.0.0

Конвейер «товар → видео с баннером → пин с партнёрской ссылкой → метрики» на n8n 2.49.8. Документ описывает компоненты, потоки данных, состояния и хранилище. Диаграммы — Mermaid (рендерятся на GitHub).

Содержание: [1. Контекст](#1-контекст-системы) · [2. Workflow](#2-workflow-и-связи) · [3. Поток данных](#3-поток-данных-от-товара-до-пина) · [4. Статусы](#4-статусная-машина-товара) · [5. Данные](#5-схема-данных) · [6. Безопасность](#6-границы-доверия) · [7. Развёртывание](#7-развёртывание) · [8. CI/CD](#8-cicd) · [9. Решения](#9-ключевые-решения)

## 1. Контекст системы

```mermaid
flowchart TB
  owner([Владелец<br/>Telegram + браузер])
  viewer([Зритель Pinterest])

  subgraph VPS["VPS (Docker, порты только на 127.0.0.1)"]
    proxy[Reverse proxy<br/>HTTPS]
    n8n[n8n 2.49.8<br/>+ FFmpeg, banner.sh<br/>SQLite + Data Tables]
    shlink[Shlink<br/>короткие ссылки]
    media[("/data/media<br/>raw · img · out · music<br/>personas · reports")]
  end

  tg[Telegram Bot API]
  llm[Gemini API<br/>OpenAI-совместимый]
  pin[Pinterest API v5]
  grok[Grok Imagine / Pippit<br/>ручной шаг, без API]
  shop[Amazon / магазин]

  owner <-->|промпты, видео, ✅/❌, /stats| tg
  tg <-->|webhook + секрет| proxy --> n8n
  owner -->|кадр + видео| grok
  n8n -->|сценарий, промпты| llm
  n8n -->|media → S3 → pin, analytics| pin
  n8n -->|REST, X-Api-Key| shlink
  n8n --- media
  viewer -->|клик по пину| proxy -->|только редиректы| shlink -->|302 + UTM| shop
  viewer -.->|Amazon: прямая ссылка с tag=| shop
```

**Ключевая идея:** всё, что можно автоматизировать бесплатно, автоматизировано; генерация видео остаётся ручной (у бесплатных генераторов нет API, браузерная автоматизация нарушает ToS). Человек — в двух точках: генерация ролика и одобрение ✅/❌.

## 2. Workflow и связи

```mermaid
flowchart LR
  subgraph cron[По расписанию]
    W01[01 Script generator<br/>09:00]
    W20[20 Analytics<br/>22:00]
    W21[21 Healthcheck<br/>08:30]
  end
  subgraph tgin[Telegram]
    W02[02 Telegram router]
  end
  subgraph sub[Sub-workflow]
    W10[10 Publish<br/>guard + fan-out]
    W11[11 Pinterest<br/>dry_run/manual/api]
    W19[19 Stub<br/>TikTok/YT/IG]
    W22[22 KPI report]
  end
  W00[00 Setup<br/>вручную]
  W90[90 Error handler]

  W02 -->|✅| W10
  W10 -->|pinterest| W11
  W10 -->|прочие| W19
  W02 -->|/stats| W22
  W02 -->|/health| W21
  KPIcron[пн 09:00] --> W22
  W01 & W02 & W10 & W11 & W20 & W21 & W22 -.->|ошибка| W90
```

| ID (фиксированные, 16 символов) | Workflow | Вход → выход |
|---|---|---|
| `svfSetup00000001` | 00 Setup | — → папки, 3 таблицы, демо-данные (идемпотентно, `rowNotExists`) |
| `svfScriptGen0001` | 01 Script generator | `new` → `scripted` / `script_failed` |
| `svfTgRouter00001` | 02 Telegram router | update → `rendering` → `awaiting_approval` → вызов `10` |
| `svfPublish000001` | 10 Publish | `{productId, videoPath, title, description, link}` → `[{platform, status, postId, postUrl}]` |
| `svfPubPinterest1` | 11 Pinterest | контракт `10` → `{platform:'pinterest', ...}` |
| `svfPubStub000001` | 19 Stub | контракт `10` → `status: 'skipped'` |
| `svfAnalytics0001` | 20 Analytics | опубликованные товары → метрики + `metrics_snapshot` |
| `svfHealthcheck01` | 21 Healthcheck | cron, вручную или `/health` → отчёт о здоровье, ретеншн медиа |
| `svfKpiReport0001` | 22 KPI report | `{days}` → Telegram + `media/reports/kpi-*.json` |
| `svfErrorHandler1` | 90 Error handler | Error Trigger → алерт + `workflow_error` |

Фиксированные ID дают рабочие ссылки `Execute Workflow` и `errorWorkflow` сразу после импорта. Порядок публикации в n8n 2.x: `19 → 11 → 10 → 22 → 21 → 02`, затем `01, 20`.

## 3. Поток данных от товара до пина

```mermaid
sequenceDiagram
  autonumber
  participant DT as Data Tables
  participant W01 as 01 Script gen
  participant LLM as Gemini
  participant TG as Telegram (владелец)
  participant G as Grok (вручную)
  participant W02 as 02 Router
  participant FF as banner.sh (FFmpeg)
  participant SH as Shlink
  participant W10 as 10 Publish
  participant P as Pinterest API

  W01->>DT: взять 1 товар status=new
  W01->>DT: выбрать типаж (epsilon-greedy)
  W01->>LLM: товар + типаж → JSON (hook, script, prompts, pin texts)
  alt мусор / ошибка LLM
    W01->>DT: attempts+1 (после 3 → script_failed)
  else OK
    W01->>DT: status=scripted, llm_tokens, llm_cost
    W01->>TG: image_prompt, video_prompt (#P id)
  end
  TG->>G: кадр + image-to-video
  G-->>TG: видео ответом на #P id
  TG->>W02: webhook (секрет + фильтр chat_id)
  W02->>DT: status=rendering
  W02->>FF: 9:16, карточка товара, метка Werbung, музыка
  alt битое видео / ошибка FFmpeg
    W02->>DT: status=render_failed
    W02->>TG: «пришли другое видео»
  else OK
    W02->>SH: короткая ссылка + UTM (не для Amazon)
    Note over W02,SH: сбой Shlink → длинная ссылка
    W02->>DT: status=awaiting_approval
    W02->>TG: превью + кнопки ✅/❌ в чате (sendAndWait, chatApproval)
    TG-->>W02: callback_query ✅ (только approverIds)
    W02->>W10: контракт публикации
    W10->>DT: guard: уже опубликован? → стоп
    W10->>P: (api) media → S3 upload → poll → create pin
    W10->>DT: published* / publish_failed, pin_id
  end
```

Вечером `20 Analytics` забирает клики из Shlink (без ботов) и показы/просмотры/сохранения/клики из Pinterest Analytics, обновляет `svf_products` и `svf_personas` (ctr для бандита), пишет `metrics_snapshot`. `22 KPI report` строит отчёт из трёх таблиц.

## 4. Статусная машина товара

```mermaid
stateDiagram-v2
  [*] --> new
  new --> scripted: LLM OK
  new --> new: сбой LLM (attempts < 3)
  new --> script_failed: 3 неудачи
  scripted --> rendering: видео получено
  rendering --> awaiting_approval: FFmpeg + ссылка OK
  rendering --> render_failed: битое видео / FFmpeg
  awaiting_approval --> rejected: ❌
  awaiting_approval --> published: ✅ api
  awaiting_approval --> published_manual: ✅ manual (+ /pin)
  awaiting_approval --> published_dry_run: ✅ dry_run
  awaiting_approval --> publish_failed: ошибка платформы
  render_failed --> rendering: новое видео
  rejected --> rendering: новое видео
  publish_failed --> rendering: новое видео
  published --> [*]
  published_manual --> [*]
  published_dry_run --> [*]
```

Инварианты: публикация разрешена только из `awaiting_approval` (защита от дублей в `10`); `Create pin` без автоповтора; `21 Healthcheck` сообщает о товарах, зависших в `rendering`/`awaiting_approval`.

## 5. Схема данных

Хранилище — встроенные **n8n Data Tables** (поверх БД n8n, по умолчанию SQLite в томе). Без внешней БД и OAuth. Связи логические (по `product_id` и `persona`), без FK.

```mermaid
erDiagram
  svf_personas ||--o{ svf_products : "persona = name"
  svf_products ||--o{ svf_events : "product_id = id"

  svf_products {
    number id PK
    string status
    string product_url
    string title
    number price
    string image_url
    string niche
    string hook
    string script
    string video_prompt
    string image_prompt
    string persona FK
    string pin_title
    string pin_description
    string short_url
    string short_code
    string video_path
    string pin_id
    datetime published_at
    number attempts
    string error
    number llm_tokens
    number llm_cost
    datetime scripted_at
    datetime rendered_at
    datetime approved_at
    number impressions
    number video_views
    number saves
    number outbound_clicks
    number clicks
    datetime metrics_at
  }
  svf_personas {
    string name PK
    string look
    string setting
    string dance_style
    string reference_image
    number tiktok_views
    boolean active
    number pins
    number avg_clicks
    number ctr
  }
  svf_events {
    datetime ts
    string event
    number product_id FK
    string workflow
    string detail
    number value
  }
```

`svf_events` — append-only журнал (аудит + источник KPI). События: `scripted`, `rendered`, `approved`, `rejected`, `published`, `*_failed`, `revenue`, `pin_linked`, `metrics_snapshot`, `healthcheck`, `workflow_error`.

Файлы (`/data/media`, `N8N_RESTRICT_FILE_ACCESS_TO`): `raw/` входящие видео, `img/` фото товаров, `out/` готовые ролики, `music/` лицензированные треки, `personas/` референсы, `reports/` JSON-отчёты KPI. Ретеншн — `21 Healthcheck`.

## 6. Границы доверия

```mermaid
flowchart LR
  subgraph untrusted[Недоверенный ввод]
    tgu[Telegram update]
    llmo[Ответ LLM]
    url[product_url / image_url]
    vid[Видеофайл]
  end
  subgraph checks[Проверки]
    c1[секрет webhook с солью<br/>+ chat_id в триггере и коде]
    c2[JSON-парсинг + схема<br/>иначе повтор]
    c3[SSRF: только https,<br/>публичный домен, без IP/localhost]
    c4[ffprobe: размер, длительность,<br/>таймаут, коды выхода]
    c5[текст → base64 →<br/>drawtext=textfile=]
  end
  tgu --> c1
  llmo --> c2 --> c5
  url --> c3
  vid --> c4
  c1 & c2 & c3 & c4 & c5 --> core[(n8n + FFmpeg)]
  creds[[n8n Credentials<br/>шифрование N8N_ENCRYPTION_KEY]] --> core
```

Секреты — только в n8n Credentials; в `$env` — несекретный конфиг (явный список переменных в compose). HTML для Telegram экранируется, обрезка — до экранирования. Наружу публикуются только n8n-webhook и редиректы Shlink; `/rest/*` Shlink закрыт на прокси.

## 7. Развёртывание

```mermaid
flowchart TB
  inet((Интернет)) -->|443| proxy[Caddy / nginx<br/>TLS, limit_req]
  subgraph docker[docker compose · project svf]
    n8n["n8n (svf-n8n:2.49.8)<br/>127.0.0.1:5678<br/>no-new-privileges, mem limit,<br/>healthcheck, log rotation"]
    shlink["shlink<br/>127.0.0.1:8080"]
  end
  proxy -->|n8n.домен| n8n
  proxy -->|s.домен, только редиректы| shlink
  n8n -->|REST| shlink
  vol1[(n8n_data<br/>SQLite, credentials)] --- n8n
  vol2[("./media")] --- n8n
  vol3[(shlink_data)] --- shlink
```

Образ n8n расширен статическим FFmpeg и шрифтом (`docker/Dockerfile`). Binary data — на диске (`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`), история запусков чистится через 14 дней. По умолчанию — отдельный стек `/opt/svf` рядом с существующим n8n на VPS.

## 8. CI/CD

```mermaid
flowchart LR
  dev[tools/build_workflows.py] -->|make build| wf[workflows/*.json]
  wf --> push[git push / PR]
  push --> static
  push --> mediaj[media]
  push --> secrets
  subgraph GA[GitHub Actions]
    static["static<br/>генерация актуальна (git diff)<br/>lint · 54 unit · validate n8n 2.49.8<br/>ShellCheck · compose config"]
    mediaj["media<br/>banner.sh: sh + dash (26)"]
    e2e["e2e<br/>n8n в Docker + моки API (37)"]
    secrets["secrets<br/>gitleaks"]
    static --> e2e
    mediaj --> e2e
  end
  e2e -->|зелёный| rel[make prod-build<br/>соль → build/workflows]
  rel -->|n8n import:workflow<br/>публикация 19→11→10→22→21→02→01,20| vps[(VPS)]
```

Деплой ручной и осознанный: соль для webhook-секрета генерируется на месте (`openssl rand`), `build/` не попадает в git. Автодеплой не делается — портфолио-масштаб, а импорт затрагивает рабочий n8n.

## 9. Ключевые решения

| Решение | Альтернатива | Почему так |
|---|---|---|
| Workflow-as-code (Python → JSON) | правка JSON в UI | ревью диффов, линтер, валидация нод, повторяемая сборка с солью |
| n8n Data Tables | Google Sheets, Postgres | ноль OAuth и внешних сервисов, встроено в n8n 2.x |
| Sub-workflow с контрактом на платформу | одна большая ветка | новая сеть = файл + правило в Switch, остальное не трогается |
| Human-in-the-loop (`sendAndWait`) | автопубликация | контроль качества и правовых рисков ИИ-контента |
| `dry_run` по умолчанию | сразу `api` | конвейер работает без одобрения доступа к Pinterest API |
| Бандит epsilon-greedy для типажей | ручной A/B | непрерывное исследование + использование лучшего без ручной работы |
| Журнал событий | только текущие статусы | аудит и KPI по времени (воронка, циклы, ROI) |
| Amazon без сокращателя | Shlink для всех | правило Amazon Associates; клики — в отчётах PartnerNet |
