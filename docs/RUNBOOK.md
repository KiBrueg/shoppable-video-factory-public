# RUNBOOK — эксплуатация Shoppable Video Factory

> Что делать, когда что-то сломалось. Формат каждой записи: **симптом → диагноз → исправление → проверка**.
> Окружение по умолчанию: вариант A из `SETUP_GUIDE.md` — стек в `/opt/svf`, compose-проект `svf`, сервисы `n8n` и `shlink`.
> Статусы товара и переходы — `docs/ARCHITECTURE.md` §4. Метрики — `docs/METRICS.md`. Секреты — `docs/SECURITY.md`.

**Правила безопасности при работе по runbook**

- Токены и ключи **не вставлять в команды целиком** (они попадут в `~/.bash_history` и логи). Читать в переменную: `read -rs TG_TOKEN`.
- Перед любой разрушающей операцией (удаление томов, `prune`, restore) — сделать бэкап (§6.1).
- `docker compose down -v` **никогда**: `-v` удаляет тома с базой n8n и Shlink.

---

## 0. Шпаргалка

```bash
cd /opt/svf
alias dc='docker compose'

dc ps                                   # состояние и health контейнеров
dc logs --tail=200 -f n8n               # логи n8n
dc logs --tail=100 shlink
dc restart n8n                          # мягкий перезапуск (данные в томе сохраняются)
dc up -d --force-recreate n8n           # пересоздать после правки .env / compose
curl -fsS http://127.0.0.1:5678/healthz # n8n жив? → {"status":"ok"}
curl -fsS http://127.0.0.1:8080/rest/health  # Shlink жив? → "status":"pass"
df -h /opt/svf && du -sh media/*        # диск
docker stats --no-stream                # память/CPU
```

### Мониторинг: откуда узнаём о проблеме

| Источник | Когда | Что сообщает |
|---|---|---|
| `SVF 21 · Healthcheck` | каждый день 08:30 + `/health` в боте + ручной запуск (*Execute workflow*) | конфиг, диск, FFmpeg, шрифт, Shlink, LLM, зависшие статусы, очередь. Пишет в Telegram только при ❌, при `/health` и ручном запуске — всегда |
| `SVF 90 · Error handler` | при любом падении `01/02/10/11/20/21/22` | `🔥 <workflow> · Node · Error` + ссылка на execution |
| `/stats [дней]` в боте | по запросу | воронка, `*_failed`, ошибки workflow за период |
| `svf_events` (Data Table) | всегда | журнал `workflow_error`, `*_failed`, `healthcheck` с деталями |
| Docker healthcheck | каждые 30 с | `dc ps` → `healthy` / `unhealthy` |

Значки отчёта Healthcheck: 🟢 всё ок · 🟡 предупреждения (диск ≥ 80 %, пустая очередь, нет музыки, `script_failed`) · 🔴 проблемы (диск ≥ 90 %, нет записи в media, нет FFmpeg/шрифта, Shlink/LLM недоступны, товар завис в `rendering` > 1 ч).

> `/health` запускает тот же `SVF 21`, включая чистку старых raw/img по `SVF_MEDIA_RETENTION_DAYS`. Если бот молчит на `/health`, проверь n8n и webhook (§2.1): сама команда идёт через них.

### Порядок разбора любого инцидента

1. `dc ps` — контейнеры живы? Если нет → §1.
2. Последний алерт `SVF 90` → открыть ссылку на execution → какая нода упала.
3. Ручной запуск `SVF 21` → сводка всех зависимостей одним сообщением.
4. Найти запись в таблице ниже, исправить, **проверить** (последний столбец), записать вывод в `svf_events`/заметки, если нашли новый класс сбоя — дополнить этот файл.

---

## 1. Инфраструктура

### 1.1. n8n не стартует / `unhealthy` / перезапускается в цикле

| Диагноз (`dc logs --tail=100 n8n`) | Исправление |
|---|---|
| `set N8N_ENCRYPTION_KEY in .env` (или другое `set … in .env`) | compose fail-fast: не задана обязательная переменная. Заполнить `.env`, `dc up -d` |
| `Mismatching encryption keys` | ключ в `.env` ≠ ключу, которым зашифрованы Credentials в томе. Вернуть **старый** ключ из менеджера паролей. Без него Credentials не расшифровать → пересоздать их вручную (`SECURITY.md` §ротация) |
| `EACCES: permission denied, open '/home/node/.n8n/...'` | права тома: `docker run --rm -v svf_n8n_data:/v alpine chown -R 1000:1000 /v` → `dc up -d` |
| `SQLITE_CORRUPT` / `database disk image is malformed` | restore из бэкапа (§6.2) |
| `OOMKilled` (`docker inspect svf-n8n-1 --format '{{.State.OOMKilled}}'` → `true`) | FFmpeg + n8n упёрлись в `SVF_N8N_MEM_LIMIT`. Поднять до `2048m` (если RAM позволяет) или уменьшить `-x` (макс. длительность) в рендере; `dc up -d` |
| `EADDRINUSE :5678` | порт занят другим n8n → сменить `SVF_N8N_PORT` в `.env` и порт в прокси |
| Образ не собирается (`apk` timeout) | сеть VPS / зеркало Alpine. Повторить `dc build --pull n8n` позже |

**Проверка:** `dc ps` → `healthy`, `curl -fsS http://127.0.0.1:5678/healthz` → `{"status":"ok"}`, UI открывается через домен.

### 1.2. UI недоступен снаружи, локально всё ок

Диагноз: `curl -I https://<N8N_HOST>/healthz`.
- `502/504` → прокси смотрит не на тот порт (`SVF_N8N_PORT`). Исправить upstream, `sudo systemctl reload caddy` (или `nginx -t && systemctl reload nginx`).
- Ошибка сертификата → DNS A-записи / лимит Let's Encrypt; `journalctl -u caddy --since -1h`.
- Логин отклоняется по rate limit с «чужого» IP → не стоит `N8N_PROXY_HOPS=1` или прокси не передаёт `X-Forwarded-For`.

### 1.3. Диск заполнен (🔴 «Диск заполнен на ≥ 90 %» или `ENOSPC` в логах)

```bash
df -h /opt/svf
du -sh /opt/svf/media/* | sort -h          # кто съел место
docker system df                            # образы/кэш сборки
dc logs --no-log-prefix n8n | wc -c         # логи ограничены 3×10 MB, обычно не они
```

Исправление по убыванию безопасности:
1. Уменьшить ретеншн: `SVF_MEDIA_RETENTION_DAYS=7` в `.env` → `dc up -d` → ручной запуск `SVF 21` (он и чистит `raw/`, `img/` старше N дней, `out/` старше 2N).
2. Разовая чистка вручную (то же правило, что в `scripts/healthcheck.sh`):
   ```bash
   find /opt/svf/media/raw /opt/svf/media/img -type f -mtime +7 -print -delete
   find /opt/svf/media/out -type f -mtime +14 -print -delete
   ```
   `media/reports` и `media/music` не трогать.
3. Старые образы и кэш сборки: `docker image prune -f && docker builder prune -f` (тома не затрагиваются).
4. История запусков n8n хранит бинарные данные: уже включены `EXECUTIONS_DATA_PRUNE`, `MAX_AGE=336` ч. При нехватке — временно `EXECUTIONS_DATA_MAX_AGE=72`, `dc up -d`.

**Проверка:** `df -h` < 80 %, `SVF 21` → без ❌ по диску.

### 1.4. Нехватка памяти / VPS «тормозит» во время рендера

`docker stats --no-stream` во время рендера. FFmpeg кратковременно берёт 300–800 MB. Если n8n рядом с другим стеком (вариант B / общий VPS) — включить swap 1–2 GB или рендерить короче (`-x 30`). `BANNER_TIMEOUT=300` гарантирует, что зависший FFmpeg будет убит.

---

## 2. Telegram

### 2.1. Бот не отвечает ни на что

```bash
read -rs TG_TOKEN   # вставить токен, Enter (не попадёт в историю)
curl -fsS "https://api.telegram.org/bot${TG_TOKEN}/getWebhookInfo" | python3 -m json.tool
unset TG_TOKEN
```

| Что в `getWebhookInfo` | Причина → исправление |
|---|---|
| `"url": ""` | `SVF 02` не опубликован/деактивирован → в UI снять и снова включить публикацию `02` (n8n перерегистрирует webhook) |
| `url` указывает на **другой** хост | токен используется вторым n8n/ботом. У бота один webhook — завести отдельного бота для SVF или отключить старый workflow |
| `last_error_message: "SSL error"`, `"Wrong response from the webhook: 502"` | HTTPS/прокси (§1.2). `WEBHOOK_URL` в `.env` должен быть `https://…/` со слэшем |
| `last_error_message: "… 403 Forbidden"` | секрет webhook не совпал (после `make prod-build` с новой солью импортирован `02`, но не перепубликован). Перепубликовать `02` |
| `pending_update_count` растёт | n8n не отвечает на webhook → §1.1 |
| Всё ок, но ответа нет | пишешь не из `SVF_TELEGRAM_ADMIN_CHAT_ID` (фильтр в триггере молча отбрасывает чужие чаты). Узнать свой id: @userinfobot. Также не нажат `/start` |

**Проверка:** `/help` → бот отвечает списком команд.

### 2.2. Telegram 400 `can't parse entities`

Сообщение с HTML/Markdown сломано символом из данных (название товара). Экранирование уже покрыто тестами; если всплыло — это баг: сохранить текст товара, добавить кейс в `tests/code_nodes.test.js`, исправить в `tools/build_workflows.py`, `make build lint test`. Временно — убрать спецсимволы из `title` в `svf_products`.

### 2.3. `file is too big` при отправке видео

Bot API скачивает ≤ 20 MB. Сжать перед отправкой (`ffmpeg -i in.mp4 -vf scale=720:-2 -crf 28 -preset veryfast out.mp4`) или укоротить до 15–20 с.

### 2.4. Кнопки ✅/❌ не срабатывают / «ссылка устарела»

- Кнопки живут **24 ч** (`resumeAmount: 24 hours`). После этого товар получает `rejected` с `error = approval timeout (24h)`: пришли видео заново ответом на `#P<id>`.
- `Нет прав на одобрение публикации`: нажал не тот пользователь. В группе перечисли user id в `SVF_TELEGRAM_APPROVER_IDS` и пересоздай контейнер (`docker compose up -d n8n`).
- Нажатие без реакции: Telegram → триггер `02` → `https://<N8N_HOST>/webhook-waiting-telegram`. Контейнер должен достучаться до собственного публичного адреса: `dc exec n8n wget -S -O- https://<N8N_HOST>/healthz`. Прокси не должен резать `/webhook-waiting*`.
- `The Telegram Trigger claiming this bot was activated before one-tap approval support`: перепубликуй `02`, чтобы webhook подписался на `callback_query`.
- Вместо кнопок пришли ссылки: n8n не считает адрес публичным (`WEBHOOK_URL` не https или localhost) либо `getWebhookInfo` не ответил. Это штатный откат, ссылки рабочие; открывать в браузере, ботов (`isbot`) n8n игнорирует.

---

## 3. Конвейер

### 3.1. Утром не пришёл сценарий (`SVF 01`)

| Диагноз | Исправление |
|---|---|
| Сообщение «очередь пуста» / 🟡 «нет товаров со статусом new» | добавить товары в `svf_products` (`status=new`) |
| `⚠️ LLM не смог написать сценарий … (попытка n/3)` | LLM 401 → неверный ключ в Credential `SVF LLM API Key` (`Bearer <key>`); 429 → лимит free tier, завтра повторится автоматически; 5xx → у провайдера сбой |
| Товар в `script_failed` | 3 неудачи подряд. Посмотреть `error` у строки, исправить причину → вручную `status=new`, `attempts=0` |
| `SVF 01` не запускался вовсе | workflow не опубликован; TZ контейнера (`TZ` в `.env`, cron 09:00 по `GENERIC_TIMEZONE`) |
| Ответ LLM `non-JSON` / `missing fields` | модель вернула не тот формат. Проверить `SVF_LLM_MODEL` (рекомендуется `gemini-2.5-flash`); при смене модели прогнать юнит-тесты парсера |

**Проверка:** ручной *Execute workflow* у `SVF 01` → в Telegram `🎬 #P<id>` + 2 промпта.

### 3.2. Видео отправлено, превью не пришло

1. Бот ответил `⚠️ … render_failed` → причина в поле `error` товара. Коды `banner.sh`:

   | Код | Значит | Что делать |
   |---|---|---|
   | 2 | неверные аргументы / base64 | баг сборки команды → тест + фикс в `build_workflows.py` |
   | 3 | нет файла или зависимости (ffmpeg, шрифт) | `dc exec n8n ffmpeg -version`, `ls /usr/share/fonts/truetype/dejavu/`; пересобрать образ `dc build n8n` |
   | 4 | битое/неподходящее медиа (нет видеопотока, < 4 с, фото не декодируется) | прислать другое видео; если фото товара битое — заменить `image_url` |
   | 5 | сбой или таймаут FFmpeg (> `BANNER_TIMEOUT`) | §1.4 (память), укоротить видео |

   Воспроизвести руками:
   ```bash
   dc exec n8n sh /data/scripts/banner.sh -i /data/media/raw/<id>.mp4 -p /data/media/img/<id>.jpg \
     -t "Test" -c "9,99 €" -o /data/media/out/test.mp4; echo "exit=$?"
   ```
2. Ошибка скачивания фото товара (`image_url` 403/404 или не https) — SSRF-фильтр пропускает только https на публичный домен. Заменить `image_url`.
3. Ничего не пришло и нет алерта → товар висит в `rendering` (см. 3.4).

После исправления: прислать видео заново ответом на `#P<id>` — из `render_failed` рендер разрешён повторно.

### 3.3. Ссылка: Shlink недоступен

Симптом: 🔴 `Shlink недоступен` в Healthcheck; в превью длинная ссылка вместо короткой (это **ожидаемый фолбэк**, конвейер не останавливается).

```bash
dc ps shlink && dc logs --tail=100 shlink
curl -fsS http://127.0.0.1:8080/rest/health
dc exec shlink shlink api-key:list        # ключ из .env существует и активен?
```

| Диагноз | Исправление |
|---|---|
| контейнер упал | `dc up -d shlink` |
| `401 Invalid API key` в n8n | значение Credential `SVF Shlink API Key` ≠ `SHLINK_API_KEY`. Сверить (заголовок `X-Api-Key`) |
| короткая ссылка не открывается снаружи | прокси для `SHLINK_DOMAIN`; наружу отдавать только редиректы, `/rest/*` закрыт |
| клики = 0 | `DISABLE_TRACKING_FROM`, боты не считаются; в отчётах берётся non-bot |

Amazon-товары Shlink не используют никогда (правило Amazon) — для них сбой Shlink не важен.

### 3.4. Товар завис в статусе

| Статус | Сколько — уже проблема | Почему бывает | Исправление |
|---|---|---|---|
| `rendering` | > 1 ч (🔴 в Healthcheck) | контейнер перезапущен во время рендера | `status = scripted` в Data Table → прислать видео заново |
| `awaiting_approval` | > 24 ч | execution прерван (рестарт, удаление); обычный таймаут сам ставит `rejected` | `status = scripted` → видео заново (§2.4) |
| `scripted` | > 72 ч (🟡) | не сгенерировано видео в Grok | сделать видео или `status = rejected` |
| `script_failed` | сразу | 3 неудачи LLM | §3.1 |

Статусы меняются в UI n8n → *Data tables* → `svf_products`. Переходы, которые запрещены инвариантами: публиковать вручную из любого статуса, кроме `awaiting_approval` (защита от дублей в `10`).

### 3.5. Pinterest API: ошибки публикации

Симптом: `❌ #P<id> → Pinterest: publish_failed` и причина. Сначала — в каком режиме (`SVF_PUBLISH_MODE`): в `dry_run` к API не обращаемся вовсе.

| Ответ | Причина | Исправление |
|---|---|---|
| ошибка до вызова API: `BOARD_ID` | `SVF_PINTEREST_BOARD_ID` заглушка/пустой | указать id доски, `dc up -d` |
| 401 `Authentication failed` | access token истёк (живёт ~30 дней) | новый токен в Pinterest Developers → Credential `SVF Pinterest Token` (`Bearer …`) |
| 403 / пины не видно публично | trial access = **sandbox**, `api-sandbox.pinterest.com` | ожидаемо до standard access; для портфолио достаточно. Иначе — режим `manual` |
| 400 `Invalid parameters` | длина title/description, ссылка не https | проверить `pin_title` (≤ 100), `pin_description` (≤ 500) |
| медиа `failed` / таймаут обработки видео | формат/длительность не прошли проверку Pinterest | `ffprobe` выходного файла: H.264, 1080×1920, ≤ 15 мин; перерендерить |
| 429 | лимит запросов | не повторять сразу (`Create pin` без автоповтора нарочно) — через час |

Повтор: из `publish_failed` — прислать видео заново ответом на `#P<id>` (рендер → новое одобрение → публикация). Если пин всё-таки создан (виден в аккаунте), зафиксировать: `/pin #P<id> <url>`.

Обходной путь без API: `SVF_PUBLISH_MODE=manual` → бот присылает готовый ролик и тексты, публикуешь руками, затем `/pin #P<id> <url>`.

### 3.6. Аналитика/KPI пустые или странные

- `SVF 20` в 22:00 пишет `metrics_snapshot`. Нет показов → `SVF_PINTEREST_ANALYTICS=false` (по умолчанию) или у токена нет `pins:read`.
- В `/stats` за 7 дней «одобрено» > «отрендерено» — не баг: события считаются по времени, ролик мог отрендериться до окна (см. `METRICS.md`).
- Выручка = 0 → её вносят руками `/revenue <сумма> [#P<id>]` из отчёта PartnerNet.

---

## 4. Ошибки конфигурации n8n

| Сообщение | Исправление |
|---|---|
| `Execute Command node is disabled` / `Unrecognized node type` | `NODES_EXCLUDE="[]"` не применился → `dc up -d --force-recreate n8n` |
| `access to env vars denied` | `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` → `--force-recreate` |
| `Access to the file is not allowed` | путь вне `N8N_RESTRICT_FILE_ACCESS_TO=/data/media` |
| `Workflow could not be activated: sub-workflow is not published` | порядок публикации: `19 → 11 → 10 → 22 → 21 → 02`, затем `01, 20` |
| `Credential with name … not found` | имена Credentials точные: `SVF Telegram Bot`, `SVF LLM API Key`, `SVF Shlink API Key`, `SVF Pinterest Token` |
| `\r: not found` в `banner.sh` | CRLF: `sed -i 's/\r$//' scripts/*.sh` (в git уже `eol=lf`) |

---

## 5. Перезапуск, обновление, откат

### 5.1. Перезапуск

```bash
dc restart n8n          # 10–60 с простоя; ожидающие ✅/❌ сохраняются (состояние в БД)
dc restart shlink
dc up -d                # поднять всё, что упало
```
После перезапуска во время рендера проверить `rendering`-товары (§3.4).

### 5.2. Обновление кода (новая версия workflow)

```bash
# локально
git pull && make check                 # build + lint + unit + banner
make e2e                               # если есть Docker
make prod-build                        # build/workflows с новой солью
# на VPS — после бэкапа (§6.1)
dc cp build/workflows n8n:/tmp/workflows
dc exec n8n n8n import:workflow --separate --input=/tmp/workflows
```
Затем в UI перепубликовать в порядке `19 → 11 → 10 → 22 → 21 → 02`, `01, 20`. Новая соль меняет webhook-пути и секрет Telegram — перепубликация `02` перерегистрирует webhook сама.

### 5.3. Обновление n8n

`N8N_VERSION` в `.env` → бэкап → `dc build --pull n8n && dc up -d` → `dc logs -f n8n` (миграции БД) → `node tools/validate_workflows.js` против новой версии → `SVF 21`. Не прыгать через мажорные версии без чтения breaking changes.

### 5.4. Откат

| Что откатываем | Как |
|---|---|
| Workflow | `git checkout <tag>` (например `v2.0.0`) → `make prod-build` → импорт (§5.2) → перепубликация |
| Конфиг | вернуть `.env` из бэкапа → `dc up -d --force-recreate` |
| Версия n8n | только вместе с томом (миграции БД необратимы): старый `N8N_VERSION` + restore тома из бэкапа, сделанного **до** обновления (§6.2) |
| Данные (Data Tables) | restore тома `svf_n8n_data` (§6.2) — откатывает всё, включая Credentials и историю |

---

## 6. Бэкап и восстановление

Что бэкапить: том `svf_n8n_data` (workflow, Credentials, Data Tables, история), том `svf_shlink_data` (ссылки, клики), `.env` (**отдельно, в менеджер паролей** — там `N8N_ENCRYPTION_KEY`), `media/reports`, `media/music`, `media/personas`. Ролики `raw/out` восстановимы, их можно не хранить.

### 6.1. Бэкап

Одной командой (то же самое, с проверками и `trap`, который поднимет сервисы даже при ошибке):

```bash
cd /opt/svf && sh scripts/backup.sh            # -k 30 дней хранения, -n без остановки, -d каталог
```

Вручную, по шагам:

```bash
cd /opt/svf && mkdir -p backup && TS=$(date +%F_%H%M)
dc stop n8n shlink                        # консистентная копия SQLite (простой ~30 с)
for v in n8n_data shlink_data; do
  docker run --rm -v svf_${v}:/v:ro -v "$PWD/backup":/b alpine tar czf /b/${v}-${TS}.tgz -C /v .
done
dc start n8n shlink
tar czf backup/media-meta-${TS}.tgz media/reports media/music media/personas
chmod 600 backup/*.tgz                    # в архиве n8n — зашифрованные Credentials
ls -lh backup/ && find backup -name '*.tgz' -mtime +30 -delete   # хранить 30 дней
```
Дополнительно (без остановки, только workflow в JSON): `dc exec n8n n8n export:workflow --all --separate --output=/data/media/reports/wf-export/`.
Копию `backup/` держать **вне VPS** (`scp` к себе). Без копии вне сервера бэкапа нет.

### 6.2. Восстановление

```bash
cd /opt/svf && dc stop n8n shlink
docker run --rm -v svf_n8n_data:/v -v "$PWD/backup":/b alpine sh -c 'rm -rf /v/* /v/.[!.]* 2>/dev/null; tar xzf /b/n8n_data-<TS>.tgz -C /v && chown -R 1000:1000 /v'
docker run --rm -v svf_shlink_data:/v -v "$PWD/backup":/b alpine sh -c 'rm -rf /v/* 2>/dev/null; tar xzf /b/shlink_data-<TS>.tgz -C /v'
dc up -d && dc logs -f n8n
```
Условие: в `.env` тот же `N8N_ENCRYPTION_KEY`, что был при бэкапе (§1.1). После restore — ручной `SVF 21`, перепубликация `02`, если менялся домен.

**Проверка бэкапа раз в месяц:** развернуть архив в тестовый том (`svf_restore_test`) и запустить n8n на нём на другом порту — бэкап, который ни разу не восстанавливали, считается непроверенным.

---

## 7. Плановые работы

| Периодичность | Что | Как |
|---|---|---|
| ежедневно (авто) | Healthcheck, ретеншн медиа | `SVF 21`, 08:30 |
| еженедельно (авто) | KPI-отчёт в Telegram + `media/reports/*.json` | `SVF 22`, пн 09:00 |
| еженедельно | внести выручку PartnerNet | `/revenue <сумма>` |
| еженедельно | бэкап + копия вне VPS | §6.1 (или cron на хосте) |
| ежемесячно | Pinterest token (истекает ~30 дней), проверка restore | §3.5, §6.2 |
| ежеквартально | ротация `SHLINK_API_KEY`, Telegram-токена, обновление n8n | `SECURITY.md`, §5.3 |

Cron на хосте для бэкапа (вс 04:00): `0 4 * * 0 cd /opt/svf && sh scripts/backup.sh >> backup/backup.log 2>&1`. Копию вне VPS забирать отдельно (например, `scp` с домашнего ПК).
