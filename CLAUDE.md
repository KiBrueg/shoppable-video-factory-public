# CLAUDE.md — Shoppable Video Factory

Читай при старте:
0. `HANDOFF.md` — что сделано, план и TODO.
1. `PROJECT_CONTEXT.md` — решения, архитектура, статус. Источник правды.
2. `SETUP_GUIDE.md` — пошаговый деплой и тест `dry_run`.
3. `CLAUDE_CODE_PROMPT.md` — роль и порядок работы.
4. При сбоях на VPS — `docs/RUNBOOK.md`; решения — `docs/adr/`.

Правила:
- Язык: русский, кратко, по-технически. Перед каждой задачей — короткий план. Неясно — спроси.
- `workflows/*.json` не править руками: правки в `tools/build_workflows.py` → `make build` → `make lint test` (+ `make e2e` при Docker).
- На сервер импортировать сборку с солью: `make prod-build` → `build/workflows`.
- Публикация в n8n 2.x: `19 → 11 → 10 → 22 → 21 → 02`, затем `01, 20`.
- Секреты (токены, ключи) — только в n8n Credentials. Никогда в git, `$env`, логи, чат.
- `scripts/banner.sh` — POSIX sh, LF. Тексты в FFmpeg только через base64.
- Действия на VPS (docker, proxy, удаление) — сначала показать команду и получить подтверждение.
- После значимого изменения обновлять разделы 7–8 `PROJECT_CONTEXT.md` (с датой).
