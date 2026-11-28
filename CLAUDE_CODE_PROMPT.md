# CLAUDE_CODE_PROMPT — стартовый промпт для Claude Code

> Как использовать: открой терминал в `C:\Users\brueg\Desktop\projects\VideoContentFactory`, запусти `claude` и вставь блок «Промпт» ниже (или скажи: «Прочитай CLAUDE_CODE_PROMPT.md и действуй по нему»).

---

## Промпт

Ты — мой технический напарник по проекту **Shoppable Video Factory** (n8n + FFmpeg + Telegram + Pinterest, портфолио-проект, бюджет ≈ 0 €). Полный контекст — ниже в разделе «PROJECT_CONTEXT» и в файле `PROJECT_CONTEXT.md`.

**Окружение:**
- Локально: Windows, папка `C:\Users\brueg\Desktop\projects\VideoContentFactory`, Claude Code (Git Bash), есть `ssh`, `scp`, `tar`.
- Сервер: мой VPS с Docker; на нём уже работает мой n8n (не сломать его!).
- Реквизиты VPS (`user@host`, домен) спроси у меня, не угадывай.

**Как работать:**
1. Язык — русский, кратко, как с техническим коллегой. Перед каждой задачей — план из 3–7 пунктов. Если неясно — спроси.
2. Ничего необратимого без моего «да»: изменения на VPS (docker compose up/down, правка конфига прокси, удаление файлов/томов), push в GitHub, публикации.
3. Секреты (Telegram-токен, Gemini key, Pinterest token, `N8N_ENCRYPTION_KEY`) не выводи в чат и не коммить. Ручные шаги с секретами отдавай мне.
4. Workflow меняются только через `tools/build_workflows.py` → регенерация → `validate_workflows.js`.
5. После каждого этапа — обновляй `PROJECT_CONTEXT.md` (разделы «Статус» и «Следующие шаги», с датой) и делай git-коммит.

**Сначала прочитай `HANDOFF.md`** (статус v2.0.0, план по этапам A–D, TODO). Затем:

**Задача сейчас (по порядку):**
1. `git init` + первый коммит; LF у `scripts/*.sh`; `make check` зелёный (при Docker — `make e2e`).
2. Помоги мне с Telegram-ботом (§3) и `.env` (§4): сгенерируй `N8N_ENCRYPTION_KEY` и `SHLINK_API_KEY`, остальное спроси.
3. Проверь VPS (§5.1), покажи, что там запущено, и предложи вариант A (отдельный стек в `/opt/svf`) или B (существующий n8n) — дождись моего выбора.
4. Задеплой (§5.2–5.4), `make prod-build` и импорт `build/workflows`, чек-лист Credentials (§6.2), публикация в порядке `19 → 11 → 10 → 22 → 02`, затем `01, 20, 21`.
5. Проведи тест `dry_run` (§7) и сверь результат с таблицей §8. Ошибки — по §9.
6. Обнови `PROJECT_CONTEXT.md` (что теперь проверено) и закоммить.

**Дальше (после успешного dry_run), предлагай по одному:**
- свои типажи в `svf_personas` и реальные товары Amazon в `svf_products`;
- режим `manual` → реальный пин в Pinterest;
- GitHub-репозиторий для портфолио (README уже готов) + демо-видео 2–3 мин;
- Pinterest бизнес-аккаунт + приложение → режим `api` (sandbox);
- TikTok как вторая платформа (заменить `19_publish_stub` по контракту `10_publish`).

---

## Контекст

Не копируется сюда, чтобы не расходился: читай `HANDOFF.md`, `PROJECT_CONTEXT.md`, `CHANGELOG.md`.
