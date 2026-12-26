# PROJECT_CONTEXT — Shoppable Video Factory

> Переносимый контекст проекта. Этого файла достаточно, чтобы продолжить работу в другом ИИ, чате или проекте без потери решений.
> Обновлено: 2026-11-27 (v2.0.0 — аудит, KPI/ROI, тесты; документация: README v2, docs/ARCHITECTURE.md, SECURITY, METRICS, RUNBOOK, ADR, KPI-дашборд, SETUP_GUIDE v2; см. CHANGELOG.md и HANDOFF.md). Язык общения с владельцем: русский, кратко, по-технически, с планом перед задачей.

---

## 1. Цель и рамки

- **Что:** контент-фабрика на n8n. Короткое вертикальное видео (танец, типаж, клубная атмосфера) + товарный баннер + кликабельная партнёрская ссылка. Зрителю понравилось — он сразу нажал и купил.
- **Зачем:** **портфолио для работодателя**, не бизнес. Важно показать инженерные навыки (n8n, интеграции, FFmpeg, безопасность, расширяемость) и работающий прототип.
- **Бюджет:** ≈ 0 €. Масштабирования не будет.
- **Стратегия:** одна соцсеть до рабочего состояния, остальные — заглушки, подключаются по одной.

## 2. Принятые решения

| Решение | Выбор | Почему |
|---|---|---|
| Первая соцсеть | **Pinterest** | ссылка кликабельна прямо на видео-пине с нового аккаунта, без порога подписчиков |
| Вторая (позже) | TikTok | больше охват, но корзина товара только после порога подписчиков |
| Партнёрка | **Amazon PartnerNet** | самая широкая, узнаваема в резюме |
| Ссылки Amazon | прямая ссылка с `tag=`, **без** сокращателя | Amazon запрещает маскировать и сокращать свои ссылки |
| Ссылки других магазинов | Shlink (self-hosted) + UTM | статистика кликов |
| Хранилище | n8n Data Tables (`svf_products`, `svf_personas`) | без Google OAuth, встроено в n8n |
| Генерация картинок и видео | **Grok Imagine** (free, ~4 картинки/день), запасные — ChatGPT / Pippit | у бесплатных тарифов нет API → ручной шаг |
| Тексты (LLM) | Gemini API free tier через OpenAI-совместимый endpoint | подписки Claude Pro и ChatGPT Plus **не дают API** |
| Монтаж и баннер | FFmpeg на своём VPS (`scripts/banner.sh`) | 0 € |
| Одобрение | Telegram `sendAndWait`, кнопки ✅/❌ в чате (`chatApproval`), круг лиц — `SVF_TELEGRAM_APPROVER_IDS` | human-in-the-loop |
| Частота | 1 товар в день | лимит Grok и запас на неудачные генерации |
| Публикация | режимы `dry_run` (по умолчанию) / `manual` / `api` | работает и без одобрения доступа к API Pinterest |
| Измеримость | журнал `svf_events` + еженедельный KPI-отчёт (воронка, затраты, CPM/CPC, ROI, A/B) | «нет чисел — нет результата»: отчёт для работодателя |
| Выбор типажа | бандит epsilon-greedy: вес TikTok × кликабельность на Pinterest | A/B-тест типажей без ручной работы |

## 3. Стек и аккаунты владельца

- **Есть:** VPS с n8n, Claude Code Pro, ChatGPT Plus (без API), бесплатные Grok и Pippit, личный аккаунт Pinterest, Telegram.
- **Нужно сделать:**
  - Telegram-бот через @BotFather (работает в личных сообщениях, канал и группа не нужны);
  - Pinterest: перевести в бизнес-аккаунт (бесплатно) + приложение в Pinterest Developers (для режима `api`);
  - аккаунт Amazon PartnerNet (tracking ID вида `name-21`);
  - Gemini API key;
  - лицензированная музыка в `media/music/`;
  - типажи в `svf_personas`.
- **Опыт владельца:** в TikTok лучше всего заходили танцующие девушки в клубной атмосфере. Лучшие по метрикам типажи → основа персон.

## 4. Архитектура (n8n 2.49.8)

Конвейер: товар `new` → типаж (бандит) → LLM (тексты + 2 промпта + стоимость) → Telegram → **ручной шаг в Grok** → видео ответом боту → FFmpeg (баннер, метка, музыка) → ссылка (Amazon напрямую / Shlink, при сбое — длинная) → превью + ✅/❌ → публикация → аналитика → KPI.

| Файл | ID | Триггер | Назначение |
|---|---|---|---|
| `00_setup.json` | `svfSetup00000001` | вручную (идемпотентно) | папки медиа, 3 Data Tables, демо-данные |
| `01_script_generator.json` | `svfScriptGen0001` | cron 09:00 | товар → типаж → LLM → таблица → промпты; сбой LLM → 3 попытки → `script_failed` |
| `02_telegram_router.json` | `svfTgRouter00001` | Telegram Trigger | видео → валидация → FFmpeg → ссылка → превью → одобрение → `10`; команды `/stats /revenue /pin /health /help` |
| `10_publish.json` | `svfPublish000001` | sub-workflow | защита от двойной публикации, fan-out, `publish_failed` |
| `11_publish_pinterest.json` | `svfPubPinterest1` | sub-workflow | `dry_run` / `manual` / `api` (validate → media → S3 → poll → pin) |
| `19_publish_stub.json` | `svfPubStub000001` | sub-workflow | заглушка TikTok / YouTube / Instagram |
| `20_analytics.json` | `svfAnalytics0001` | cron 22:00 | Shlink + Pinterest Analytics → метрики, A/B типажей, снимок |
| `21_healthcheck.json` | `svfHealthcheck01` | cron 08:30, `/health` | конфиг, диск, FFmpeg, Shlink, LLM, зависшие статусы, ретеншн |
| `22_kpi_report.json` | `svfKpiReport0001` | пн 09:00, `/stats` | KPI/ROI → Telegram + `media/reports/kpi-*.json` |
| `90_error_handler.json` | `svfErrorHandler1` | Error Trigger | алерт + событие `workflow_error` |

- **Контракт публикации:** вход `{productId, videoPath, title, description, link}` → выход `{platform, status, postId, postUrl}`.
- **Новая платформа:** sub-workflow по образцу `11` + правило в Switch (`10`) + `IMPLEMENTED` в Fan-out + имя в `SVF_PLATFORMS`.
- **Публикация в n8n 2.x:** sub-workflow раньше родителя: `19 → 11 → 10 → 22 → 21 → 02`, затем `01, 20`; `90` не публикуется.

**Статусы товара:** `new → scripted → rendering → awaiting_approval → published | published_manual | published_dry_run`; ветки: `script_failed`, `render_failed`, `rejected`, `publish_failed` (из трёх последних можно прислать новое видео).

**`svf_products`:** id, status, product_url, title, price, image_url, niche, hook, script, video_prompt, image_prompt, persona, pin_title, pin_description, short_url, short_code, video_path, pin_id, published_at, clicks, error, attempts, llm_tokens, llm_cost, scripted_at, rendered_at, approved_at, impressions, video_views, saves, outbound_clicks, metrics_at.

**`svf_personas`:** name, look, setting, dance_style, reference_image, tiktok_views, active, pins, avg_clicks, ctr.

**`svf_events`:** ts, event, product_id, workflow, detail, value.

**Credentials в n8n** (имена важны): `SVF Telegram Bot`, `SVF LLM API Key` (Header `Authorization: Bearer`), `SVF Shlink API Key` (`X-Api-Key`), `SVF Pinterest Token` (`Authorization: Bearer`).

**Конфиг (`.env`, без секретов в `$env`):** см. `.env.example` — режим, платформы, чат, LLM, Pinterest (+ `SVF_PINTEREST_ANALYTICS`), Shlink, медиа и ретеншн, Amazon-тег, метка, `SVF_PERSONA_EXPLORE`, модель затрат (`SVF_COST_*`, `SVF_HOURLY_RATE`, `SVF_MANUAL_MINUTES_PER_VIDEO`, `SVF_BASELINE_*`, `SVF_LLM_PRICE_*`).

**Docker:** `NODES_EXCLUDE="[]"`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `N8N_RESTRICT_FILE_ACCESS_TO=/data/media`, binary data на диске, чистка истории (14 дн.), healthcheck, ротация логов, лимиты памяти, `no-new-privileges`, FFmpeg статической сборкой.

## 5. Безопасность (сделано, подробно — `docs/SECURITY.md`)

- Секреты только в n8n Credentials; в контейнер n8n — явный список переменных; fail-fast на обязательных.
- Текст в FFmpeg — base64 + `drawtext=textfile=` (инъекции проверены тестами).
- Telegram: фильтр чата в самом триггере + проверка в коде; секрет webhook уникален за счёт сборки с солью (`make prod-build`). HTML экранируется, обрезка до экранирования.
- SSRF: `image_url`/`product_url` — только https на публичный домен (без IP, localhost, служебных имён).
- Идемпотентность по статусам; Create pin без автоповтора (нет дублей).
- Порты на `127.0.0.1`, наружу — reverse proxy с HTTPS.
- CI: gitleaks, линтер ищет похожие на секреты строки в workflow.

## 6. Право и контент (DE/EU) — не юридическая консультация

- **Маркировка рекламы:** метка «Werbung · KI-Video» в кадре, «Werbung |» в описании (UWG §5a, MStV §22). Для Amazon обязательная фраза добавляется автоматически.
- **ИИ-контент:** маркировка (EU AI Act, ст. 50, с 08/2026). Только фиктивные взрослые персонажи, без сходства с реальными людьми (KUG/DSGVO), без сексуализации (Pinterest строже TikTok).
- **Музыка:** только с коммерческой лицензией. Трендовые треки TikTok нельзя (GEMA, удаление пина).
- **Товар в видео** должен соответствовать реальному товару (UWG §5).
- **Amazon:** аккаунт закрывают без 3 продаж за 180 дней (заявку можно подать снова).
- Impressum и Gewerbe — проверить, если профиль публичный и есть доход.

## 7. Статус (2026-11-27, v2.0.0)

**Готово:** 10 workflow, `banner.sh`, `healthcheck.sh`, генератор + линтер + валидатор, юнит/интеграционные/E2E-тесты, CI, Docker-стек, KPI/ROI, README v2 (бейджи CI/тестов, команды бота, KPI, порядок импорта), `docs/ARCHITECTURE.md` (Mermaid: контекст, связи workflow, sequence товар→пин, статусная машина, ER таблиц, границы доверия, деплой, CI/CD, ADR-таблица), `docs/SECURITY.md` (STRIDE, ротация, чек-лист деплоя), `docs/METRICS.md` (формулы KPI, A/B, пример отчёта). С 2026-11-27 также: `docs/RUNBOOK.md` (симптом → диагноз → команды: n8n/Telegram/FFmpeg/Shlink/Pinterest/диск/статусы, перезапуск, обновление, откат, бэкап/restore, плановые работы), `scripts/backup.sh`, `docs/dashboard/` (статический KPI-дашборд на Chart.js, демо-данные генерирует `tools/demo_kpi.js` через production-код `Compute KPIs`, можно открыть реальный отчёт из `media/reports/`; скриншот в README), `docs/adr/0001–0005` (MADR), `deploy/Caddyfile.example` и `deploy/nginx.conf.example` (Shlink `/rest/*` закрыт, `limit_req`), SETUP_GUIDE v2 (импорт `build/workflows` с солью, новые переменные KPI, прокси Shlink, шаги Healthcheck/`/stats`).

**Проверено (2026-11-27):**
- E2E в настоящем n8n 2.49.8 (Docker) с моками Telegram/LLM/Shlink/Pinterest — 42/42: setup ×2 без дублей, LLM → scripted, webhook-секрет (403 при неверном), FFmpeg 1080×1920, Shlink, превью, одобрение по ссылке, Pinterest api (media → S3 → poll → pin), команды бота, аналитика, KPI-файл, healthcheck, битое видео → `render_failed`, мусор от LLM → повтор, чужой чат игнорируется;
- Data Tables в рантайме; `banner.sh` в образе n8n (busybox) и в sh/dash;
- 54 юнит-теста; валидация нод; `docker compose config`.

**Добавлено 2026-12-26:** `/health` в боте (`02` → `21`, порядок публикации изменился: `21` до `02`); одобрение кнопками в чате; дашборд читает реальные отчёты SVF 22 (раньше отклонял их: файл — массив) и строит тренд по неделям (`docs/dashboard/reports.js`); отчёты с периодом ≠ 7 дней пишутся в `kpi-<дата>-<N>d.json` и не затирают недельные; e2e идёт через TLS-прокси, как на VPS.

**Не проверено:** реальные Telegram, Gemini, Shlink, Pinterest API; сборка `docker/Dockerfile` с apt (в песочнице не было HTTP-прокси для apt — проверен эквивалентный образ); `scripts/backup.sh` не запускался с живым Docker (в песочнице нет демона; проверены аргументы и ShellCheck); дашборд проверен в Chromium (light/dark/390 px); Mermaid-диаграммы не прогонялись через рендерер (проверить на GitHub).

**Ограничения:** Telegram Bot API до 20 MB; ручной шаг генерации в Grok; Pinterest trial = sandbox; кнопки одобрения в чате требуют публичного HTTPS (иначе n8n шлёт ссылки).

## 8. Следующие шаги

См. `HANDOFF.md` §3–4: локальная проверка → деплой (`make prod-build`, порядок публикации) → `dry_run` → GitHub + CI + демо-видео → TikTok. Код из TODO закрыт 2026-12-26; следующий шаг — этап B, деплой на VPS (нужны доступ и токены владельца).

## 9. Как работать с репозиторием

```bash
make build      # python3 tools/build_workflows.py — JSON генерируются отсюда
make lint test  # линтер workflow + shellcheck + 54 юнит-теста
make test-banner
make e2e        # нужен Docker + ffmpeg
make validate   # сверка с описаниями нод n8n 2.49.8
make prod-build # сборка с солью в build/workflows (для импорта на сервер)
make dashboard  # пересобрать demo-data.js дашборда
```

**Артефакты документации:** `README.md` (обзор, запуск, команды, KPI, скриншот дашборда), `docs/RUNBOOK.md` (эксплуатация), `docs/adr/` (решения), `docs/dashboard/` (KPI-дашборд), `deploy/` (прокси), `docs/ARCHITECTURE.md` (диаграммы), `docs/SECURITY.md` (угрозы, ротация, чек-лист), `docs/METRICS.md` (KPI, формулы, A/B), `SETUP_GUIDE.md`, `HANDOFF.md` (старт для Claude Code), `CHANGELOG.md`, `PROJECT_CONTEXT.md`.

Файлы: `/mnt/project-files/shoppable-video-factory/` и архив `/mnt/project-files/shoppable-video-factory.tar.gz`. Локально: `C:\projects\VideoContentFactory`, на VPS по умолчанию отдельный стек `/opt/svf` (вариант A).
