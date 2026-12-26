# Security

> Модель угроз, реализованные меры, ротация секретов и чек-лист перед деплоем.
> Связано: границы доверия — [`ARCHITECTURE.md` §6](ARCHITECTURE.md#6-границы-доверия), сбои — `RUNBOOK.md` (TODO).

## 1. Что защищаем

| Актив | Где живёт | Чем грозит утечка/компрометация |
|---|---|---|
| Telegram bot token | n8n Credentials | чужой управляет ботом, читает превью, публикует от имени владельца |
| LLM API key (Gemini) | n8n Credentials | расход квоты/денег |
| Pinterest access token | n8n Credentials | публикация/удаление пинов в аккаунте |
| `SHLINK_API_KEY` | `.env` → Shlink + Credential `SVF Shlink API Key` | подмена affiliate-ссылок на чужие |
| `N8N_ENCRYPTION_KEY` | `.env` → контейнер n8n | расшифровка всех Credentials из БД/бэкапа |
| Amazon tracking tag | `.env` (не секрет) | подмена тега = чужая комиссия |
| Данные n8n (Data Tables, история запусков, медиа) | volume `n8n_data`, `media/` | утечка воронки и выручки; невелика |
| VPS | — | точка входа ко всему остальному |

## 2. От кого защищаем (модель нарушителя)

| Нарушитель | Возможности | Реалистичность |
|---|---|---|
| Сканер интернета / бот | дергает публичные URL, перебирает пути, шлёт мусор в webhook | **высокая** |
| Читатель публичного GitHub-репо | знает ID workflow и нод, структуру, пути | **высокая** (репо — портфолио) |
| Посторонний пользователь Telegram | находит бота, пишет ему команды | средняя |
| Вредоносный ввод через данные | `product_url`/`image_url` в таблице, ответ LLM, имя/подпись видео | средняя |
| Supply chain | скомпрометированный образ n8n/Shlink, npm-пакет | низкая, вне контроля |
| Владелец по ошибке | коммит `.env`, публикация вне `dry_run`, потеря ключа | **высокая** |

Вне рамок: целевая атака на VPS-провайдера, физический доступ, компрометация аккаунта Telegram самого владельца.

## 3. STRIDE — угрозы и меры

| | Угроза | Мера в проекте | Где |
|---|---|---|---|
| **S** Spoofing | Поддельный update в Telegram webhook | Секрет `X-Telegram-Bot-Api-Secret-Token` уникален для инстанса (сборка с солью), иначе 403 | `make prod-build` |
| | Чужой чат пишет боту | Фильтр `chatIds` в самом Telegram Trigger **и** повторная проверка в Code-ноде | `02_telegram_router` |
| **T** Tampering | Shell/FFmpeg-инъекция через текст баннера | Текст → base64 → файл → `drawtext=textfile=`; в командную строку пользовательский текст не попадает | `scripts/banner.sh`, `tests/banner.test.sh` |
| | Подмена affiliate-домена (`amazon.de.evil.com`) | Строгий allow-list витрин Amazon + `amzn.to`, якорь `$` в regex | `build_workflows.py` |
| | Битый/огромный видеофайл | `ffprobe`: пустой/битый/короткий файл, лимит длительности, таймаут, атомарная запись | `banner.sh` (коды 2–5) |
| **R** Repudiation | «Кто опубликовал и когда?» | Журнал `svf_events` (approved/published/…/workflow_error) + история запусков n8n | `svf_events` |
| **I** Info disclosure | Секрет в репо | Секреты только в Credentials, `.gitignore` для `.env`, gitleaks в CI, линтер ищет похожие на ключи строки в JSON | CI, `lint_workflows.js` |
| | Утечка через логи/HTML | Экранирование HTML в Telegram; обрезка **до** экранирования; токены не логируются | Code-ноды |
| | SSRF через `image_url`/`product_url` | Только `https://` на публичный домен; запрет IP-литералов, `localhost`, `*.local/internal/lan/arpa`, userinfo `@` | `publicHttps()` |
| **D** DoS | Флуд webhook / тяжёлый рендер | Только админ-чат запускает рендер; лимиты памяти контейнеров; таймаут FFmpeg; Telegram ≤ 20 MB; `limit_req` на прокси (`deploy/nginx.conf.example`) | compose, `banner.sh` |
| | Переполнение диска | Ретеншн медиа (`SVF_MEDIA_RETENTION_DAYS`), чистка истории запусков, проверка диска в healthcheck | `21_healthcheck` |
| **E** Elevation | Побег из контейнера | `no-new-privileges`, порты только на `127.0.0.1`, явный список env в контейнер (нет `env_file: .env` целиком) | `docker-compose.yml` |
| | Тестовые послабления в проде | `SVF_TEST_MODE` разрешает `http://127.0.0.1` только на e2e-стенде; healthcheck ругается, если включён | `21_healthcheck` |

### Почему соль для webhook

n8n 2.x вычисляет secret-token Telegram из `workflowId_nodeId`. В публичном репо эти ID видны → любой может прислать «настоящий» update. `tools/build_workflows.py --salt <random>` детерминированно меняет ID нод и webhook-пути, поэтому:

```bash
make prod-build          # = build_workflows.py --salt "$(openssl rand -hex 16)" --out build/workflows
# импортировать build/workflows/*.json, НЕ workflows/*.json
```

Соль не нужно хранить: при пересборке с новой солью просто переимпортируйте workflow и переактивируйте триггер (Telegram получит новый secret).

### Остаточные риски (принятые)

- Одобрение идёт кнопками в чате: n8n проверяет секрет webhook и user id (`approverIds`). В группе без `SVF_TELEGRAM_APPROVER_IDS` одобрить может любой участник (Healthcheck предупреждает). При откате на кнопки-ссылки (нет публичного HTTPS) ссылка — bearer-URL: кто увидел, тот может нажать.
- Ответ LLM считается недоверенным, но содержимое (тексты пина) проверяет человек перед публикацией.
- Образы `n8nio/n8n` и `shlinkio/shlink` закреплены по версии, но не по digest.

## 4. Ротация секретов

| Секрет | Когда | Как | Простой |
|---|---|---|---|
| Telegram token | утечка, смена владельца | `@BotFather` → `/revoke` → новый токен в Credential `SVF Telegram Bot` → деактивировать/активировать `02` (переустановит webhook) | ~1 мин |
| Gemini API key | раз в 90 дней / утечка | AI Studio → создать новый → Credential `SVF LLM API Key` → тест `01` вручную → удалить старый | 0 |
| Pinterest token | истекает сам (access ~30 дн., refresh ~1 год) | новый токен в Credential `SVF Pinterest Token`; при `401` в `11` статус `publish_failed` → повторить | 0 |
| `SHLINK_API_KEY` | утечка / раз в год | `docker compose exec shlink shlink api-key:generate` → новый в `.env` и в Credential `SVF Shlink API Key` → `docker compose up -d` → `shlink api-key:disable <старый>` | ~10 с |
| Webhook-соль | утечка `build/` или раз в год | `make prod-build` → импорт → переактивировать `02` | ~1 мин |
| `N8N_ENCRYPTION_KEY` | **только** при компрометации | ⚠️ Нельзя просто поменять: старые Credentials не расшифруются. Порядок: `n8n export:credentials --all --decrypted` (в защищённое место) → новый ключ в `.env` → пересоздать контейнер → `n8n import:credentials` → безопасно удалить экспорт. Альтернатива — заново ввести 4 Credentials руками | ~5 мин |

Правило: ключ хранится в менеджере паролей, не в чате/заметках. После любой ротации — ручной запуск `SVF 21 · Healthcheck`.

## 5. Чек-лист перед деплоем

**Секреты и репо**
- [ ] `.env` создан из `.env.example`, `N8N_ENCRYPTION_KEY` = `openssl rand -hex 32`, `SHLINK_API_KEY` = UUID, оба в менеджере паролей
- [ ] `git status` чист, `.env`, `media/`, `build/` в `.gitignore`; CI-job `secrets` (gitleaks) зелёный
- [ ] Импортированы **`build/workflows`** (с солью), а не `workflows/`

**Сеть**
- [ ] Порты n8n и Shlink слушают только `127.0.0.1` (`ss -tlnp`)
- [ ] Reverse proxy с HTTPS; для Shlink наружу только редиректы, `/rest/*` закрыт
- [ ] `limit_req` (nginx) или rate-limit (Caddy) на webhook-путь
- [ ] UFW/файрвол: открыты только 22, 80, 443; SSH по ключу, без пароля

**n8n**
- [ ] Владелец n8n с сильным паролем + 2FA, регистрация закрыта
- [ ] `SVF_TELEGRAM_ADMIN_CHAT_ID` = твой chat id; посторонний аккаунт получает тишину
- [ ] `SVF_TEST_MODE` не задан; `SVF_PUBLISH_MODE=dry_run` на первом прогоне
- [ ] Телеметрия выключена, история запусков чистится (compose уже задаёт)
- [ ] `SVF 21 · Healthcheck` вручную — без ошибок

**Данные**
- [ ] Бэкап тома `n8n_data` + `.env` (отдельно, зашифрованно), проверен restore
- [ ] Музыка в `media/music` — только с коммерческой лицензией; метка «Werbung · KI-Video» на ролике

## 6. Сообщить об уязвимости

Проект учебный/портфолио. Нашли проблему — откройте приватный Security Advisory в GitHub-репозитории (не публичный issue).
