# Changelog

Формат — [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/). Даты — Europe/Berlin.

## [Unreleased]

### Веха
- **2026-12-26: первый живой `dry_run` пройден.** Локальный стек (Windows-ноутбук, Docker, n8n 2.49.8), реальные Telegram и Shlink: товар → тексты по шаблону → видео в бот → FFmpeg-баннер → короткая ссылка → превью → одобрение → `published_dry_run`. В Pinterest ничего не отправлялось, LLM не использовался.
- **2026-12-27: второй живой `dry_run`** с другим товаром (`#P2`, Camel Trench Coat), ролик в `docs/demo/after.mp4` (без звука).

### Документация
- `README.md` переписан под v2: бейджи CI/тестов, таблица навыков, 10 workflow, команды бота, KPI, порядок импорта и активации.
- `docs/ARCHITECTURE.md`: 8 Mermaid-диаграмм (контекст, связи workflow, sequence товар → пин, статусная машина, ER таблиц, границы доверия, развёртывание, CI/CD) и таблица ключевых решений.
- `docs/SECURITY.md`: активы и модель нарушителя, STRIDE-таблица угроз и мер (соль webhook, фильтр чата, base64→`drawtext=textfile=`, SSRF, allow-list Amazon), остаточные риски, ротация всех секретов (включая безопасную смену `N8N_ENCRYPTION_KEY`), чек-лист перед деплоем.
- `docs/RUNBOOK.md`: эксплуатация в формате «симптом → диагноз → исправление → проверка»: шпаргалка команд, источники мониторинга (Healthcheck, Error handler, `/stats`, `svf_events`), n8n не стартует (ключ шифрования, права, OOM, порт), прокси, диск, память; Telegram (`getWebhookInfo` без утечки токена), FFmpeg по кодам выхода `banner.sh`, Shlink, Pinterest 4xx, зависшие статусы, KPI; перезапуск, обновление, откат, бэкап/restore, плановые работы.
- `docs/adr/0001–0005` (MADR): Pinterest как первая платформа, n8n + workflow-as-code, Shlink и прямые ссылки Amazon, Data Tables, ручной шаг генерации видео + одобрение.
- `SETUP_GUIDE.md` v2: импорт `build/workflows` с солью, 10 workflow, новые переменные KPI/ретеншна/портов, прокси Shlink с закрытым `/rest/*`, шаги Healthcheck и `/stats`, ссылка на RUNBOOK, бэкап после запуска.
- `docs/METRICS.md`: источники данных, формулы воронки, CTR, затрат, CPM/CPC/EPC, ROI/ROAS, эффекта автоматизации; A/B типажей (z-тест, p-value простыми словами, правила решений); пример недельного отчёта с интерпретацией (ROI с учётом труда); команды `/stats`, `/revenue`, `/pin`.

### Добавлено
- **KPI-дашборд** `docs/dashboard/index.html`: статический (Chart.js 4.4.1, без сборки, открывается с диска), плитки KPI, показы и клики по дням, затраты/выручка и ROI по неделям, воронка, A/B типажей с z-тестом, структура затрат, качество, эффект автоматизации, недельная таблица; светлая/тёмная тема; загрузка реального `media/reports/kpi-*.json` локально (без отправки). Скриншот в README.
- `tools/demo_kpi.js` (`make dashboard`): демо-данные дашборда через **production-код** `Compute KPIs` из `22_kpi_report.json`; охват прошлых недель — по разнице ежедневных снимков. CI проверяет, что `demo-data.js` актуален.
- `scripts/backup.sh`: бэкап томов n8n/Shlink и медиа-метаданных с остановкой сервисов и `trap`-перезапуском, ретеншн, `chmod 600`, коды выхода.
- `deploy/Caddyfile.example`, `deploy/nginx.conf.example`: HTTPS, security-заголовки, Shlink наружу только редиректы, `limit_req` для n8n и ссылок.

### Исправлено
- README: переменная фильтра чата — `SVF_TELEGRAM_ADMIN_CHAT_ID` (было `SVF_TELEGRAM_CHAT_ID`).

## [2.0.0] — 2026-11-27 · Аудит, надёжность, KPI/ROI, тесты

### Итог проверки
- **E2E в настоящем n8n 2.49.8 (Docker) с моками Telegram/LLM/Shlink/Pinterest: 37/37 проверок** — от товара до пина, аналитики, KPI, healthcheck и сбойных сценариев (`tests/e2e/run_e2e.js`).
- 43 юнит-теста Code-нод и KPI-движка, 26 тестов `banner.sh` (sh и dash) + прогон в образе n8n (busybox), `validate_workflows.js` и новый `lint_workflows.js` — всё зелёное.

### Исправлено (баги, найденные аудитом)
- **Тихие обрывы**: пустая очередь (01), несуществующий `#P` (02), несуществующий товар (10) останавливали workflow без сообщения → `alwaysOutputData` + понятные ответы в Telegram.
- **`render_failed` нигде не выставлялся** → ошибки скачивания фото и FFmpeg идут в error-output: статус `render_failed`, причина в `error`, сообщение «пришли другое видео».
- **Обрезка HTML после экранирования** (`esc(x).slice()`) могла разрезать `&amp;` → Telegram 400. Теперь режем до экранирования; подпись ≤ 1024, промпт ≤ 4096 символов (покрыто тестами).
- **sendAndWait шлёт Markdown**: `_` в `dry_run` ломал разметку → экранирование.
- **Двойник домена** `amazon.de.evil.com` считался Amazon → строгий список доменов Amazon + `amzn.to`.
- **Аналитика игнорировала `published_manual`** → считаются api и manual пины.
- **Read/Write File не создаёт папки** → `00 Setup` и healthcheck создают `raw/img/out/music/personas/reports`.
- **Повторный `00 Setup` плодил дубли демо-строк** → `rowNotExists` (идемпотентно, проверено в рантайме).
- **Видео держалось в RAM** → `N8N_DEFAULT_BINARY_DATA_MODE=filesystem`, чистка истории запусков.
- **Webhook-секрет Telegram вычислим из публичного репо** (n8n: секрет = `workflowId_nodeId`) → сборка с солью `--salt` (`make prod-build`).
- Ошибки самих триггеров в `90` терялись (`$json.trigger`) → учтены.

### Добавлено
- **KPI и бизнес-метрики** (`22_kpi_report`, `/stats`): воронка, качество (одобрение, успешность рендера/публикации, медианный цикл), охват (показы, просмотры, клики, CTR), затраты (LLM по токенам, VPS, сервисы, труд), юнит-экономика (стоимость ролика, CPM, CPC, EPC), выручка, прибыль, **ROI/ROAS**, эффект автоматизации (часы и деньги), A/B типажей с z-тестом. JSON-отчёт в `media/reports/`.
- **Журнал событий `svf_events`** — аудит и источник KPI (scripted, rendered, approved, rejected, published, *_failed, revenue, pin_linked, metrics_snapshot, healthcheck, workflow_error).
- **Охват из Pinterest Analytics API** (`SVF_PINTEREST_ANALYTICS=true`), клики Shlink по ботам/не-ботам.
- **A/B-бандит типажей** (epsilon-greedy): априорный вес из TikTok × фактическая кликабельность на Pinterest.
- **`21_healthcheck`**: конфиг, диск/FFmpeg/шрифт/права, Shlink, LLM, зависшие статусы, очередь; ретеншн медиа.
- **Команды бота**: `/stats [дней]`, `/revenue <сумма> [#P<id>]`, `/pin #P<id> <url>`, `/help`.
- **Отказоустойчивость**: LLM — 3 попытки по дням → `script_failed`; сбой Shlink → длинная ссылка; сбой платформы → `publish_failed`; повторный рендер из `rejected`/`publish_failed`.
- **Безопасность**: фильтр чата в самом Telegram Trigger, SSRF-защита URL (только https на публичный домен), валидация конфигурации Pinterest до API, `SVF_TEST_MODE` только для стенда.
- `banner.sh`: проверка битых/пустых/коротких файлов, ограничение длительности, нормализация картинки (webp/png под .jpg), тихая дорожка без звука, атомарная запись, таймаут, коды выхода 2/3/4/5.
- Docker: healthcheck, ротация логов, лимиты памяти, `no-new-privileges`, fail-fast на обязательных переменных, порты из `.env`, телеметрия выключена.
- Инфраструктура разработки: GitHub Actions CI (static, media, e2e, gitleaks), `Makefile`, `package.json`.

### Изменено
- 8 → **10 workflow**. Новые статусы: `rendering`, `publish_failed`, `script_failed`.
- Новые колонки `svf_products` и `svf_personas`, новая таблица `svf_events` (миграция: на чистой установке создаются `00 Setup`; на существующей — добавить колонки вручную в UI).

### Важно для деплоя (выяснено в рантайме)
- n8n 2.x: **sub-workflow публикуются раньше родителя**: `19 → 11 → 10 → 22 → 02`, затем `01, 20, 21`. `90` публиковать не нужно.
- Ссылки одобрения n8n не срабатывают для ботов (`isbot`): открывать в браузере/Telegram.
