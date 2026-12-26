# SETUP_GUIDE — перенос и первый запуск (dry_run)

> Версия руководства: **v2** (для релиза 2.0.0, обновлено 2026-11-27). Эксплуатация и сбои после запуска — `docs/RUNBOOK.md`.

> Для кого: владелец проекта + Claude Code на Windows.
> Шаги с пометкой **👤 вручную** делаешь сам (браузер, Telegram, секреты). Остальное Claude Code выполняет в терминале.
> Цель: конвейер работает end-to-end в режиме `dry_run` (в Pinterest ничего не уходит).

---

## 0. Что понадобится

| Что | Где взять | Обязательно для dry_run |
|---|---|---|
| Windows 10/11 с `tar`, `ssh`, `scp` (встроены) | — | да |
| Claude Code (CLI) | уже есть | да |
| SSH-доступ к VPS (`user@IP`, ключ) | хостер | да |
| Домен/поддомен → IP VPS, HTTPS reverse proxy | DNS + Caddy/Traefik/nginx | да (Telegram webhook требует HTTPS) |
| Docker + Docker Compose v2 на VPS | `docker compose version` | да |
| Telegram-бот + свой chat id | шаг 3 | да |
| Gemini API key (free) | https://aistudio.google.com/apikey | да (нужен для `01`) |
| Amazon PartnerNet tag | partnernet.amazon.de | нет (демо-тег подойдёт) |
| Pinterest бизнес-аккаунт + токен | — | нет (только для `api`) |

---

## 1. 👤 Скачать файлы проекта

1. В Claude (проект «Video с Banner fuer Shopping») → **Library** → скачай `shoppable-video-factory.tar.gz`.
   Если архива нет — скачай папку `shoppable-video-factory/` целиком.
2. Распакуй в целевую папку (PowerShell):

```powershell
$dst = "C:\projects\VideoContentFactory"
New-Item -ItemType Directory -Force $dst | Out-Null
tar -xzf "$env:USERPROFILE\Downloads\shoppable-video-factory.tar.gz" -C $dst --strip-components=1
cd $dst
claude
```

`--strip-components=1` убирает верхнюю папку `shoppable-video-factory/`, файлы ложатся прямо в `VideoContentFactory`.
Дальше в Claude Code можно сказать: **«Прочитай CLAUDE_CODE_PROMPT.md и выполни SETUP_GUIDE.md»**.

---

## 2. Структура папки

```
C:\projects\VideoContentFactory\
├─ CLAUDE.md                 ← Claude Code читает автоматически при старте
├─ CLAUDE_CODE_PROMPT.md     ← стартовый промпт + полный контекст
├─ SETUP_GUIDE.md            ← этот файл
├─ PROJECT_CONTEXT.md        ← решения, архитектура, статус (обновлять!)
├─ README.md                 ← витрина для GitHub/портфолио
├─ .env.example              ← шаблон конфига → копия .env (НЕ коммитить)
├─ .gitignore / .gitattributes
├─ docker-compose.yml        ← n8n (+FFmpeg) и Shlink
├─ docker\Dockerfile         ← n8n 2.49.8 + static ffmpeg + DejaVu
├─ HANDOFF.md / CHANGELOG.md ← что сделано, TODO, история версий
├─ Makefile / package.json   ← make check | prod-build | e2e | dashboard
├─ scripts\banner.sh         ← FFmpeg: 9:16 + карточка товара + «Werbung»
├─ scripts\healthcheck.sh    ← диск/FFmpeg/ретеншн медиа для SVF 21
├─ scripts\backup.sh         ← бэкап томов на VPS (RUNBOOK §6)
├─ workflows\*.json          ← 10 workflow (генерируются! без соли — для разработки)
├─ build\workflows\          ← сборка с солью для сервера (make prod-build, не в git)
├─ tools\build_workflows.py  ← ИСТОЧНИК workflow: правки только здесь
├─ tools\lint_workflows.js, validate_workflows.js, demo_kpi.js
├─ tests\                    ← юнит (Code-ноды, KPI), banner.sh, e2e в живом n8n
├─ docs\                     ← ARCHITECTURE, SECURITY, METRICS, RUNBOOK, adr\, dashboard\
└─ media\
   ├─ music\                 ← треки с коммерческой лицензией (mp3/m4a), можно пусто
   ├─ personas\              ← референс-кадры типажей, можно пусто
   └─ reports\               ← JSON-отчёты KPI (SVF 22) → открываются в docs\dashboard
```

Правила:
- `workflows/*.json` руками не правим → меняем `tools/build_workflows.py` → `python tools/build_workflows.py`.
- `.env` и `media/` в git не попадают (`.gitignore`).
- `scripts/banner.sh` обязан иметь окончания строк **LF** (иначе `sh` на VPS упадёт с `\r`). `.gitattributes` это фиксирует; проверка: `git ls-files --eol scripts/banner.sh`.

Рекомендуется сразу (локально):

```bash
git init && git add -A && git commit -m "Initial import: shoppable video factory v2.0.0"
make check     # build + lint + unit (43) + banner.sh (26) + demo-данные дашборда — всё зелёное
make e2e       # опционально, если есть Docker Desktop: 42/42 в живом n8n с моками
```

---

## 3. 👤 Telegram-бот через @BotFather

1. В Telegram открой **@BotFather** → `/newbot`.
2. Имя (любое): `SVF Factory`.
3. Username (уникальный, на `bot`): например `svf_demo_bot`.
4. BotFather пришлёт токен вида `1234567890:AA...` — **это секрет**, в `.env` и в git не кладём, только в n8n Credentials (шаг 6).
5. Открой своего бота → **Start** (`/start`). Без этого бот не может писать тебе.
6. Chat id: напиши **@userinfobot** → он ответит `Id: 123456789`. Это значение для `SVF_TELEGRAM_ADMIN_CHAT_ID`.
7. (Опц.) В @BotFather: `/setprivacy` → Enable, `/setjoingroups` → Disable — бот только для личного чата.

У бота может быть **один** webhook. Если токен уже использовался в другом n8n — там Telegram Trigger надо деактивировать.

---

## 4. Настройка `.env`

```bash
cp .env.example .env
```

Заполнить (секретов в `.env` минимум: только `N8N_ENCRYPTION_KEY` и `SHLINK_API_KEY`):

| Переменная | Значение для первого теста |
|---|---|
| `N8N_HOST` | `svf.твой-домен.de` (поддомен для этого n8n) |
| `WEBHOOK_URL` | `https://svf.твой-домен.de/` (со слэшем) |
| `N8N_ENCRYPTION_KEY` | `openssl rand -hex 32` — **сохранить в менеджере паролей**, без него Credentials не расшифровать |
| `SVF_PUBLISH_MODE` | `dry_run` |
| `SVF_PLATFORMS` | `pinterest` |
| `SVF_TELEGRAM_ADMIN_CHAT_ID` | id из шага 3.6 |
| `SVF_LLM_BASE_URL` / `SVF_LLM_MODEL` | без изменений (Gemini) |
| `SVF_LANGUAGE` | `de` |
| `SVF_PINTEREST_*` | без изменений (для dry_run не нужны) |
| `SVF_AMAZON_TAG` | свой tag или оставить демо |
| `SVF_LINK_MODE` | `shlink` (Amazon всё равно идёт direct) |
| `SHLINK_DOMAIN` | `go.твой-домен.de`. Для dry_run можно без DNS: демо-товар получит короткую ссылку на этом домене, но кликабельной она станет только после DNS + прокси на `127.0.0.1:8080` |
| `SHLINK_API_KEY` | `uuidgen` или `python -c "import uuid;print(uuid.uuid4())"` |

Новое в v2 — модель затрат для KPI/ROI (`SVF 22`, `/stats`; формулы — `docs/METRICS.md`). Для первого теста можно оставить по умолчанию:

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `SVF_PINTEREST_ANALYTICS` | `false` | `true` — `SVF 20` берёт показы/клики из Pinterest Analytics (токен с `pins:read`) |
| `SVF_MEDIA_RETENTION_DAYS` | `14` | `SVF 21` удаляет `raw/`,`img/` старше N дней, `out/` старше 2N; `0` — не удалять |
| `SVF_PERSONA_EXPLORE` | `0.2` | доля случайного выбора типажа в A/B-бандите |
| `SVF_KPI_DAYS` | `7` | период еженедельного отчёта и `/stats` без аргумента |
| `SVF_LLM_PRICE_IN_PER_1M` / `_OUT_` | `0.30` / `2.50` | «теневая» цена токенов (free tier фактически 0) |
| `SVF_COST_INFRA_MONTH` / `_SHARE` | `5` / `1` | VPS в месяц и доля на фабрику (общий VPS → `0.3`) |
| `SVF_COST_TOOLS_MONTH` | `0` | платные подписки для фабрики |
| `SVF_HOURLY_RATE` / `SVF_MANUAL_MINUTES_PER_VIDEO` | `0` / `8` | стоимость ручного труда в ROI (0 — не учитывать) |
| `SVF_BASELINE_MINUTES_PER_VIDEO` / `_HOURLY_RATE` | `45` / `25` | базовая линия «без автоматизации» для эффекта |
| `SVF_N8N_PORT` / `SVF_SHLINK_PORT` / `SVF_N8N_MEM_LIMIT` | `5678` / `8080` / `1536m` | порты на 127.0.0.1 и лимит памяти (если на VPS уже есть n8n — сменить порт) |

Ключи можно сгенерировать в Git Bash: `openssl rand -hex 32`. Обязательные переменные compose проверяет сам: без них `docker compose up` остановится с `set … in .env`.

---

## 5. Развёртывание на VPS

### 5.1. Проверка VPS (Claude Code делает по SSH)

```bash
ssh user@VPS 'docker --version; docker compose version; docker ps --format "{{.Names}}\t{{.Image}}\t{{.Ports}}"; ss -ltnp | grep -E ":5678|:8080" || true'
```

⚠️ **На VPS уже работает твой n8n.** Варианты:
- **A (рекомендуется для MVP):** отдельный стек в `/opt/svf` со своим n8n 2.49.8 + FFmpeg. Если порт `5678` или `8080` занят — поменять в `docker-compose.yml` левую часть: `"127.0.0.1:5679:5678"`, `"127.0.0.1:8081:8080"`. Изоляция, правильная версия, ничего не ломаем.
- **B:** использовать существующий n8n — тогда нужно вручную добавить ему FFmpeg, переменные `SVF_*`, `NODES_EXCLUDE="[]"`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, тома `media`/`scripts`, и версия должна быть ≥ 2.x. Сложнее, делать только осознанно.

Claude Code: **спроси владельца, A или B, прежде чем что-то менять на VPS.**

### 5.2. Копирование файлов (Windows → VPS)

`rsync` в Windows по умолчанию нет — используем `tar` + `scp`:

```bash
# из C:\projects\VideoContentFactory (Git Bash)
tar --exclude=.git --exclude=node_modules -czf /tmp/svf.tgz .
scp /tmp/svf.tgz user@VPS:/tmp/svf.tgz
ssh user@VPS 'sudo mkdir -p /opt/svf && sudo chown $USER /opt/svf && tar -xzf /tmp/svf.tgz -C /opt/svf && rm /tmp/svf.tgz'
scp .env user@VPS:/opt/svf/.env
ssh user@VPS 'chmod 600 /opt/svf/.env'
```

Повторный деплой после изменений — те же команды (`.env` на VPS не перезаписывать без нужды).

### 5.3. Запуск

```bash
ssh user@VPS 'cd /opt/svf \
  && mkdir -p media/raw media/img media/out media/music media/personas media/reports \
  && sudo chown -R 1000:1000 media \
  && sed -i "s/\r$//" scripts/banner.sh \
  && docker compose up -d --build \
  && docker compose ps'
```

Проверки:

```bash
ssh user@VPS 'cd /opt/svf && docker compose logs --tail=50 n8n'
ssh user@VPS 'cd /opt/svf && docker compose exec n8n ffmpeg -version | head -1'
ssh user@VPS 'cd /opt/svf && docker compose exec n8n sh /data/scripts/banner.sh -h | head -5'
```

### 5.4. 👤 Reverse proxy + HTTPS

DNS: A-запись `svf.твой-домен.de` → IP VPS. Пример для **Caddy** (`/etc/caddy/Caddyfile`):

```
svf.твой-домен.de {
    reverse_proxy 127.0.0.1:5678   # или 5679, если поменяли порт
}

# Shlink: наружу ТОЛЬКО редиректы коротких ссылок, REST API закрыт
go.твой-домен.de {   # полный пример с заголовками: deploy/Caddyfile.example (nginx + limit_req: deploy/nginx.conf.example)
    @api path /rest/*
    respond @api 404
    reverse_proxy 127.0.0.1:8080   # SVF_SHLINK_PORT
}
```

n8n обращается к Shlink внутри docker-сети (`http://shlink:8080`), поэтому закрытый снаружи `/rest/*` ему не мешает.

`sudo systemctl reload caddy`. Если уже стоит nginx/Traefik для существующего n8n — Claude Code добавит аналогичный server/router по образцу текущего конфига.
Проверка: `curl -I https://svf.твой-домен.de/healthz` → `200`; `curl -I https://go.твой-домен.de/rest/health` → `404` (API закрыт).

Открой `https://svf.твой-домен.de` → создай owner-аккаунт n8n.

---

## 6. Импорт workflow и Credentials

### 6.1. Импорт (ID фиксированы, связи между workflow работают сразу)

На сервер импортируется **сборка с солью**, а не `workflows/` из репозитория: иначе webhook-пути и секрет Telegram вычислимы из публичного кода (`docs/SECURITY.md`).

```bash
# локально (Git Bash)
make prod-build                                   # → build/workflows/*.json, уникальная соль
scp -r build/workflows user@VPS:/opt/svf/build-workflows
# на VPS
ssh user@VPS 'cd /opt/svf \
  && docker compose cp build-workflows n8n:/tmp/workflows \
  && docker compose exec n8n n8n import:workflow --separate --input=/tmp/workflows \
  && rm -rf build-workflows'
```

Ожидается 10 workflow в UI: `SVF 00 Setup`, `01 Script generator`, `02 Telegram router`, `10 Publish`, `11 Publish Pinterest`, `19 Publish stub`, `20 Analytics`, `21 Healthcheck`, `22 KPI report`, `90 Error handler`.
Повторный импорт (обновление) — та же команда, ID совпадают → workflow перезаписываются; затем перепубликовать (§7.2).

### 6.2. 👤 Credentials в n8n (UI → Credentials → Create). Имена — **точно такие**:

| Имя | Тип | Значение |
|---|---|---|
| `SVF Telegram Bot` | Telegram API | токен от BotFather |
| `SVF LLM API Key` | Header Auth | Name `Authorization`, Value `Bearer <GEMINI_KEY>` |
| `SVF Shlink API Key` | Header Auth | Name `X-Api-Key`, Value = `SHLINK_API_KEY` из `.env` |
| `SVF Pinterest Token` | Header Auth | Name `Authorization`, Value `Bearer dummy` (для dry_run — заглушка) |

После создания открой каждый workflow и проверь, что в Telegram/HTTP-нодах выбраны эти credentials (если n8n показывает предупреждение — выбери вручную и сохрани).

### 6.3. Error workflow

В `Settings` каждого workflow `01`, `02`, `10`, `11`, `20`, `21`, `22` должен стоять Error Workflow = `SVF 90 · Error handler` (задано при импорте, просто проверь).

---

## 7. Первый тест в `dry_run`

1. **SVF 00 · Setup** → *Execute workflow* (один раз). Создаются папки медиа и Data Tables `svf_products`, `svf_personas`, `svf_events` + демо-товар и демо-типаж.
   Повторный запуск безопасен: таблицы `createIfNotExists`, демо-строки добавляются только если их нет.
2. Опубликовать (n8n 2.x: sub-workflow раньше родителя): `SVF 19 → 11 → 10 → 22 → 21 → 02`, затем `SVF 01`, `SVF 20`. `SVF 90` публиковать не нужно (Error Workflow работает и так).
   При активации `02` n8n регистрирует Telegram webhook → нужен рабочий HTTPS.
3. **SVF 01 · Script generator** → *Execute workflow* вручную.
4. 👤 В Telegram придут сообщения с `#P<id>`: промпт для кадра и промпт для видео.
5. 👤 Для теста не обязательно генерировать в Grok: отправь **любое короткое вертикальное видео** (≤ 20 MB, 5–30 с) **ответом (Reply)** на сообщение с промптом. Или с подписью `#P1`.
6. Ждёшь 10–60 с (FFmpeg). Бот пришлёт превью с баннером, тексты пина, ссылку и кнопки ✅/❌.
7. Нажми ✅ прямо в чате: сообщение сменится на «Approved by …». Если админ-чат — группа, сначала задай `SVF_TELEGRAM_APPROVER_IDS`.
8. Проверка сервисов: команда `/health` в боте (или **SVF 21 · Healthcheck** → *Execute workflow*) → в Telegram `🟢 Healthcheck` (🟡 «media/music пуста» и «очередь пуста» на старте — нормально).
9. Отчёт: в боте `/stats 1` → KPI-отчёт с этим роликом в воронке; `/help` — список команд. **SVF 22 · KPI report** → *Execute workflow* пишет `media/reports/kpi-<дата>.json` — его можно открыть в `docs/dashboard/index.html` (кнопка «Berichte öffnen… / Open reports…»; несколько файлов сразу = тренд по неделям; период не 7 дней попадает в имя: `kpi-<дата>-30d.json`).

---

## 8. Что считается успешным тестом

| Проверка | Ожидание |
|---|---|
| Telegram после `01` | сообщение `🎬 #P1 · <товар> · <цена>` + промпты (сгенерированы Gemini, на `SVF_LANGUAGE`) |
| После отправки видео | превью-видео 1080×1920 с карточкой товара внизу и меткой `Werbung · KI-Video`, текст пина, ссылка |
| Ссылка | демо-товар (`example-shop.de`) → короткая ссылка Shlink `https://<SHLINK_DOMAIN>/<code>` с UTM (значит Shlink работает). Для Amazon-товара: прямая ссылка с `tag=<SVF_AMAZON_TAG>` + фраза «Als Amazon-Partner…» |
| После ✅ | сообщение `📌 #P1 → Pinterest: dry_run` |
| Data Table `svf_products` | `status = published_dry_run`, заполнены `hook`, `pin_title`, `pin_description`, `video_path`, `published_at` |
| Файлы на VPS | `/opt/svf/media/raw/<id>.mp4` (исходник), `img/<id>.jpg` (фото товара), `out/<id>.mp4` (с баннером) |
| Executions в n8n | `01`, `02`, `10`, `11` — success; алертов от `90` нет |
| Повторное видео на тот же `#P1` | бот отвечает «⚠️ #P1 уже в статусе …», повторной обработки нет (идемпотентность) |
| Data Table `svf_events` | события `scripted`, `rendered`, `approved`, `published`, `healthcheck` |
| `SVF 21` / `/stats` | `🟢 Healthcheck`; KPI-отчёт, где тестовый ролик виден в воронке |

Проверить видео: `ssh user@VPS 'ls -la /opt/svf/media/out && docker compose -f /opt/svf/docker-compose.yml exec n8n ffprobe -v error -show_entries stream=width,height,codec_name -of csv=p=0 /data/media/out/<файл>.mp4'`

---

## 9. Типичные ошибки

Полный разбор сбоев (симптом → диагноз → команды), перезапуск, откат и бэкап — **`docs/RUNBOOK.md`**. Самое частое при первом запуске:

| Симптом | Причина → решение |
|---|---|
| Активация `02`: `Bad Request: bad webhook: HTTPS url must be provided` | `WEBHOOK_URL` не https или прокси не настроен |
| Бот молчит | не нажат `/start`; неверный `SVF_TELEGRAM_ADMIN_CHAT_ID`; webhook занят другим n8n (`getWebhookInfo`: `https://api.telegram.org/bot<TOKEN>/getWebhookInfo` — открывать только локально, токен не светить) |
| `Execute Command node is disabled` | не применился `NODES_EXCLUDE="[]"` → `docker compose up -d --force-recreate` |
| `access to env vars denied` | `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` не применился |
| `banner.sh: not found` / `\r: not found` | CRLF в скрипте → `sed -i 's/\r$//' scripts/banner.sh` |
| `EACCES` в `/data/media` | `sudo chown -R 1000:1000 /opt/svf/media` |
| LLM 401/429 | неверный Gemini key / лимит free tier → подождать |
| `file is too big` | Telegram Bot API ≤ 20 MB → укоротить/сжать видео |
| Data Table node not found | n8n < 2.x — проверить, что запущен образ из `docker/Dockerfile` |

---

## 10. После успешного dry_run

1. Обновить `PROJECT_CONTEXT.md` → раздел 7 «Статус»: Docker-сборка, Telegram, Gemini, Data Tables в рантайме — **проверено** (с датой).
2. Добавить свои типажи в `svf_personas` и 1–2 реальных товара Amazon в `svf_products` (`status=new`).
3. `SVF_PUBLISH_MODE=manual` → `docker compose up -d` → тест ручной публикации в Pinterest.
4. Бэкап: `ssh user@VPS 'cd /opt/svf && sh scripts/backup.sh'` + cron из `docs/RUNBOOK.md` §7; архивы копировать к себе.
5. GitHub-репозиторий для портфолио (без `.env`, без `media/`, без `build/`) → включить Actions, поправить owner/repo в бейдже CI в `README.md`.
6. Скриншот `docs/dashboard` уже лежит (`docs/dashboard/screenshot.png`); после реальной недели — заменить демо реальным отчётом.
