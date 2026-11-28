# Shoppable Video Factory (n8n)

<!-- Бейджи: замени KiBrueg/shoppable-video-factory на фактический owner/repo после создания репозитория -->
[![CI](https://github.com/KiBrueg/shoppable-video-factory-public/actions/workflows/ci.yml/badge.svg)](https://github.com/KiBrueg/shoppable-video-factory-public/actions/workflows/ci.yml)
![E2E](https://img.shields.io/badge/e2e-37%2F37-brightgreen)
![Unit tests](https://img.shields.io/badge/unit-43%2F43-brightgreen)
![banner.sh](https://img.shields.io/badge/banner.sh-26%2F26-brightgreen)
![n8n](https://img.shields.io/badge/n8n-2.49.8-EA4B71)
![Version](https://img.shields.io/badge/version-2.0.0-blue)

Портфолио-проект: конвейер на **n8n**, который превращает товар в короткое вертикальное видео с товарным баннером, публикует его как **Pinterest Video Pin** с партнёрской ссылкой и считает **KPI/ROI** каждого ролика. Остальные сети подключены как заглушки и включаются по одной.

![Баннер в последние секунды ролика](docs/banner_example.png)

**KPI-дашборд** ([docs/dashboard/index.html](docs/dashboard/index.html), открывается двойным кликом; демо-данные синтетические, посчитаны тем же кодом, что и в n8n):

![KPI-дашборд](docs/dashboard/screenshot.png)

## Что показывает проект

| Навык | Где смотреть |
|---|---|
| Оркестрация: 10 workflow, sub-workflow с единым контрактом, Error Workflow, human-in-the-loop | `workflows/`, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Workflow-as-code: JSON генерируется из Python, линтер и валидатор против описаний нод n8n | `tools/` |
| Медиа: FFmpeg-скрипт (POSIX sh) — 9:16, карточка товара, метка «Werbung», музыка | `scripts/banner.sh` |
| Измеримость: журнал событий, воронка, CPM/CPC/EPC, ROI/ROAS, A/B типажей (z-тест + бандит) | `22_kpi_report`, `/stats` |
| Надёжность: повторы LLM, fallback ссылок, статусная машина, healthcheck, ретеншн | `21_healthcheck`, ARCHITECTURE §3 |
| Безопасность: секреты только в Credentials, base64-текст в FFmpeg, SSRF-фильтр, соль webhook-секрета | ARCHITECTURE §6 |
| Тесты и CI: E2E в живом n8n (Docker) с моками API, юнит-тесты, ShellCheck, gitleaks | `tests/`, `.github/workflows/ci.yml` |
| Эксплуатация: runbook сбоев, бэкап/restore, откат, примеры reverse proxy с `limit_req` | [docs/RUNBOOK.md](docs/RUNBOOK.md), `scripts/backup.sh`, `deploy/` |
| Инженерные решения: ADR (почему Pinterest, n8n, Shlink, Data Tables, ручной шаг видео) | [docs/adr/](docs/adr/README.md) |
| Стоимость ≈ 0 €: self-hosted n8n + FFmpeg + Shlink, Gemini free tier, бесплатный Grok | — |

## Архитектура (кратко)

```mermaid
flowchart LR
  A[01 Script generator<br/>cron 09:00] -->|LLM: тексты + промпты| DT[(Data Tables)]
  A -->|промпты #P id| TG[[Telegram]]
  TG -->|видео из Grok| B[02 Telegram router]
  B -->|FFmpeg + ссылка + превью ✅/❌| TG
  B -->|✅| C[10 Publish]
  C --> P[11 Pinterest]
  C --> S[19 Stub]
  N[20 Analytics<br/>cron 22:00] --> DT
  K[22 KPI report<br/>пн 09:00, /stats] -->|отчёт| TG
  H[21 Healthcheck<br/>cron 08:30] -.-> TG
  E[90 Error handler] -.-> TG
```

Подробно — контекст системы, sequence от товара до пина, статусная машина, ER-схема таблиц и CI/CD: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

| Workflow | Триггер | Что делает |
|---|---|---|
| `00_setup` | вручную (идемпотентно) | папки медиа, Data Tables `svf_products`, `svf_personas`, `svf_events`, демо-данные |
| `01_script_generator` | cron 09:00 | товар `new` → типаж (бандит) → LLM → 2 промпта в Telegram; сбой LLM → 3 попытки → `script_failed` |
| `02_telegram_router` | Telegram Trigger | видео → валидация → FFmpeg → ссылка → превью → одобрение → `10`; команды бота |
| `10_publish` | sub-workflow | защита от двойной публикации, fan-out по `SVF_PLATFORMS`, `publish_failed` |
| `11_publish_pinterest` | sub-workflow | `dry_run` / `manual` / `api` (Pinterest API v5: media → S3 → poll → pin) |
| `19_publish_stub` | sub-workflow | заглушка TikTok / YouTube / Instagram |
| `20_analytics` | cron 22:00 | Shlink + Pinterest Analytics → метрики, A/B типажей, снимок в `svf_events` |
| `21_healthcheck` | cron 08:30 | конфиг, диск, FFmpeg, Shlink, LLM, зависшие статусы, ретеншн медиа |
| `22_kpi_report` | пн 09:00, `/stats` | KPI/ROI → Telegram + `media/reports/kpi-*.json` |
| `90_error_handler` | Error Trigger | алерт в Telegram + событие `workflow_error` |

Статусы товара: `new → scripted → rendering → awaiting_approval → published | published_manual | published_dry_run`; ошибки: `script_failed`, `render_failed`, `rejected`, `publish_failed` (из трёх последних можно прислать новое видео).

## Команды бота

| Команда | Что делает |
|---|---|
| *видео ответом на промпт `#P<id>`* | рендер баннера, ссылка, превью с ✅/❌ |
| `/stats [дней]` (алиас `/kpi`) | KPI-отчёт за период, по умолчанию 7 дней (1–365) |
| `/revenue <сумма> [#P<id>]` | записать выручку (из отчёта Amazon PartnerNet) → ROI |
| `/pin #P<id> <url>` | привязать вручную опубликованный пин (режим `manual`) |
| `/help` | список команд |

Бот отвечает только чату `SVF_TELEGRAM_ADMIN_CHAT_ID` (фильтр в самом триггере + проверка в коде).

## KPI и ROI

Еженедельно и по `/stats` считаются: воронка по статусам; качество (доля одобренных, успешность рендера и публикации, медианный цикл «скрипт → пин»); охват (показы, просмотры, сохранения, клики, CTR); затраты (LLM по токенам, VPS, сервисы, ручной труд); юнит-экономика (стоимость ролика, CPM, CPC, EPC); выручка, прибыль, **ROI/ROAS**; эффект автоматизации (сэкономленные часы и €); A/B типажей с z-тестом. Модель затрат настраивается в `.env` (`SVF_COST_*`, `SVF_HOURLY_RATE`, `SVF_MANUAL_MINUTES_PER_VIDEO`, `SVF_BASELINE_*`, `SVF_LLM_PRICE_*`). Формулы — в Code-ноде `Compute KPIs` (`tools/build_workflows.py`, константа `KPI_COMPUTE`), описание — [docs/METRICS.md](docs/METRICS.md). Визуализация — [docs/dashboard](docs/dashboard/index.html): демо или реальный `media/reports/kpi-*.json`.

## Запуск

Требуется VPS с Docker, доменом и HTTPS reverse proxy (Telegram Trigger работает только через публичный HTTPS). Пошагово — **[SETUP_GUIDE.md](SETUP_GUIDE.md)**.

```bash
cp .env.example .env                 # домены, chat id, режим публикации, N8N_ENCRYPTION_KEY, SHLINK_API_KEY
mkdir -p media/raw media/img media/out media/music media/personas media/reports
sudo chown -R 1000:1000 media        # n8n работает от uid 1000
docker compose up -d --build         # n8n (+FFmpeg) и Shlink
make prod-build                      # workflow с уникальной солью → build/workflows (не в git)
docker compose cp build/workflows n8n:/tmp/workflows
docker compose exec n8n n8n import:workflow --separate --input=/tmp/workflows
```

> Импортируй **`build/workflows`**, а не `workflows/`: без соли секрет Telegram-webhook вычисляется из публичного репозитория.

**Credentials** (имена должны совпадать):

| Имя | Тип | Значение |
|---|---|---|
| `SVF Telegram Bot` | Telegram API | токен от @BotFather |
| `SVF LLM API Key` | Header Auth | `Authorization: Bearer <Gemini API key>` |
| `SVF Shlink API Key` | Header Auth | `X-Api-Key: <SHLINK_API_KEY>` |
| `SVF Pinterest Token` | Header Auth | `Authorization: Bearer <token>` (только режим `api`) |

**Порядок активации** (n8n 2.x требует, чтобы sub-workflow были опубликованы раньше родителя):

1. Запустить `00 Setup` вручную.
2. Опубликовать **`19 → 11 → 10 → 22 → 02`**.
3. Затем **`01`, `20`, `21`**. `90` не публикуется (подключён как Error Workflow).
4. Первый прогон в `dry_run`: запустить `01` вручную, ответить видео боту, `/stats`.

## Режимы публикации (`SVF_PUBLISH_MODE`)

- `dry_run` (по умолчанию): весь конвейер работает, в Pinterest ничего не уходит.
- `manual`: бот присылает готовый ролик, заголовок, описание и ссылку; после ручной публикации — `/pin #P<id> <url>`.
- `api`: Pinterest API v5. Нужен бизнес-аккаунт и приложение в Pinterest Developers; trial access = только песочница.

## Контент и ссылки

- **Ручной шаг (~5 мин/ролик):** кадр в Grok Imagine (фото товара + `image_prompt`) → image-to-video (`video_prompt`) → видео ответом боту. У бесплатных Grok/Pippit нет API, браузерная автоматизация нарушила бы их ToS. Отсюда 1 товар в день.
- **Типажи** (`svf_personas`): фиктивные взрослые персонажи; выбор — epsilon-greedy бандит (априорный вес √TikTok-просмотров × фактическая кликабельность на Pinterest).
- **Amazon PartnerNet:** прямая ссылка с `tag=` без сокращателя (правило Amazon), обязательная фраза добавляется автоматически. **Другие магазины:** Shlink + UTM; при сбое Shlink — длинная ссылка.
- **Музыка:** только с коммерческой лицензией в `media/music/`. **Маркировка:** «Werbung · KI-Video» в кадре, «Werbung |» в описании (UWG §5a, MStV §22, AI Act ст. 50).

## Как проверено

| Проверка | Результат |
|---|---|
| E2E в настоящем n8n 2.49.8 (Docker) с моками Telegram/LLM/Shlink/Pinterest | **37/37** |
| Юнит-тесты Code-нод и KPI-движка (`node --test`) | **43/43** |
| `banner.sh` в sh, dash и образе n8n (busybox) | **26/26** |
| Параметры нод против описаний n8n 2.49.8 + линтер workflow | OK |
| Реальные Telegram / Gemini / Shlink / Pinterest API | не проверено (нужны аккаунты) |

E2E покрывает: setup без дублей, LLM → `scripted`, неверный webhook-секрет → 403, FFmpeg 1080×1920, Shlink, превью и одобрение, Pinterest api (media → S3 → poll → pin), команды бота, аналитику, KPI-файл, healthcheck, битое видео → `render_failed`, мусор от LLM → повтор, чужой чат игнорируется.

## Разработка

```bash
make build       # workflows/*.json генерируются из tools/build_workflows.py — руками не править
make lint test   # линтер workflow + ShellCheck + юнит-тесты
make test-banner # тесты FFmpeg-скрипта
make e2e         # E2E в живом n8n (нужен Docker + ffmpeg)
make validate    # сверка с описаниями нод n8n 2.49.8
make dashboard   # демо-данные дашборда через production-код SVF 22 (детерминированно, CI проверяет актуальность)
make check       # build + lint + test + test-banner + dashboard
```

Новая платформа: sub-workflow по образцу `11` (контракт `{productId, videoPath, title, description, link}` → `{platform, status, postId, postUrl}`) + правило в Switch `10` + имя в `IMPLEMENTED` и `SVF_PLATFORMS`.

## Ограничения

- Telegram Bot API скачивает до **20 MB** → ролики 15–30 с, 720p+.
- Генерация видео — ручной шаг (нет API у бесплатных генераторов).
- Pinterest trial access = sandbox; публичные пины требуют standard access.
- Ссылки одобрения n8n не срабатывают для ботов (`isbot`) — открывать в Telegram/браузере.

Документы: [CHANGELOG.md](CHANGELOG.md) · [SETUP_GUIDE.md](SETUP_GUIDE.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SECURITY.md](docs/SECURITY.md) · [docs/METRICS.md](docs/METRICS.md) · [docs/RUNBOOK.md](docs/RUNBOOK.md) · [docs/adr/](docs/adr/README.md) · [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) · [HANDOFF.md](HANDOFF.md)
