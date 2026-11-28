# HANDOFF — передача проекта в Claude Code

> Один файл, с которого начинать. Дата передачи: 2026-11-27. Версия: 2.0.0 (см. `CHANGELOG.md`).

## 1. Что ты получаешь

Готовый и проверенный конвейер на n8n 2.49.8: товар → LLM-сценарий → ручная генерация видео (Grok/Pippit) → FFmpeg-баннер → Shlink/Amazon-ссылка → одобрение в Telegram → Pinterest → аналитика → KPI/ROI-отчёт.

| Проверка | Результат |
|---|---|
| E2E в живом n8n (Docker) с моками внешних API | **37/37** |
| Юнит-тесты Code-нод и KPI | 43/43 |
| `banner.sh` (sh + dash + образ n8n/busybox) | 26/26 |
| Валидация нод против n8n 2.49.8 + линтер | OK |
| Реальные Telegram / Gemini / Pinterest / Shlink | **не проверено** (нужны аккаунты) |

## 2. Порядок работы (для владельца)

1. Скачай `shoppable-video-factory.tar.gz` из Library → распакуй в `C:\Users\brueg\Desktop\projects\VideoContentFactory` (команда в `SETUP_GUIDE.md` §1).
2. В папке: `claude` → вставь: **«Прочитай HANDOFF.md и CLAUDE_CODE_PROMPT.md и действуй по ним»**.
3. Дальше Claude Code ведёт по шагам ниже, ручные шаги с секретами делаешь ты.

## 3. Пошаговый план для Claude Code

**Этап A — локально (без VPS)**
1. `git init`, первый коммит; проверить LF у `scripts/*.sh` (`git ls-files --eol scripts/`).
2. `make check` (или `npm run check` + `sh tests/banner.test.sh`) — всё должно быть зелёным.
3. Если есть Docker Desktop: `node tests/e2e/run_e2e.js` → 37/37.

**Этап B — деплой на VPS (`SETUP_GUIDE.md` §3–6)**, каждое действие на VPS — только после «да» владельца:
1. Telegram-бот, `.env` (сгенерировать `N8N_ENCRYPTION_KEY`, `SHLINK_API_KEY`).
2. Вариант A (отдельный стек `/opt/svf`) или B — спросить.
3. `make prod-build` → импортировать **`build/workflows`** (с солью), а не `workflows/`.
4. Credentials (4 штуки, имена точные), `00 Setup`.
5. Публикация строго по порядку: **19 → 11 → 10 → 22 → 02**, затем **01, 20, 21**. `90` не публиковать.
6. Reverse proxy: n8n-домен + Shlink-домен по `deploy/Caddyfile.example` или `deploy/nginx.conf.example` (у Shlink наружу только редиректы, `/rest/*` закрыт).
7. Бэкап: `sh scripts/backup.sh` + cron (`docs/RUNBOOK.md` §6–7).

**Этап C — первый прогон `dry_run`** по `SETUP_GUIDE.md` §7–8, потом `/stats`, ручной запуск `SVF 21 · Healthcheck`.

**Этап D — портфолио**
1. GitHub-репозиторий (без `.env`, `media/`, `build/`), включить Actions → бейдж CI в README.
2. `LICENSE` (MIT, имя владельца), скриншоты workflow из UI n8n, демо-видео 2–3 мин.

## 4. TODO (не сделано — бюджет)

Сделано 2026-11-27: `README.md` v2 (бейджи, команды, KPI, порядок импорта), `docs/ARCHITECTURE.md` (8 Mermaid-диаграмм), `docs/SECURITY.md` (STRIDE, ротация ключей, чек-лист деплоя), `docs/METRICS.md` (формулы KPI, A/B z-тест, пример отчёта, команды бота). Сделано позже 2026-11-27: `docs/RUNBOOK.md` + `scripts/backup.sh`, `docs/dashboard/` (Chart.js, `tools/demo_kpi.js`, скриншот в README, проверка актуальности в CI), `docs/adr/0001–0005`, `deploy/` (Caddy, nginx + `limit_req`), `SETUP_GUIDE.md` v2. После создания репозитория проверить рендер Mermaid на GitHub и заменить `KiBrueg/shoppable-video-factory` в бейдже CI на фактический owner/repo.

| Приоритет | Задача | Подсказка |
|---|---|---|
| 1 | Прогнать `scripts/backup.sh` и restore на VPS (§6 RUNBOOK) | в песочнице не было Docker-демона |
| 2 | Команда бота `/health` → запуск `SVF 21` из `02` (Execute Workflow + Execute Workflow Trigger в `21`), порядок публикации станет `21` до `02` | правка в `build_workflows.py` + e2e |
| 2 | Скриншоты workflow из UI n8n + демо-видео 2–3 мин для README | после деплоя |
| 3 | Одобрение прямо в чате: `chatApproval` + `approverIds` у Telegram-ноды (n8n 2.x) вместо ссылок | нужен Trigger с `callback_query` |
| 3 | Дашборд: подгружать все `media/reports/*.json` (тренд по неделям из реальных отчётов) | сейчас — один отчёт или демо |

## 5. Подводные камни

- Секреты только в n8n Credentials; в `.env` — лишь `N8N_ENCRYPTION_KEY` и `SHLINK_API_KEY`.
- `workflows/*.json` руками не править: `tools/build_workflows.py` → `make build` → `make lint test`.
- `SVF_TEST_MODE=true` — только для e2e-стенда (разрешает http://127.0.0.1).
- Telegram Bot API скачивает до 20 MB; у бота один webhook (не делить токен с другим n8n).
- Pinterest trial access = sandbox (пины не публичны).
