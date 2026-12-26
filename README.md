# Shoppable Video Factory (n8n)

**[🇩🇪 Deutsch](#deutsch) | [🇬🇧 English](#english)**

[![CI](https://github.com/KiBrueg/shoppable-video-factory/actions/workflows/ci.yml/badge.svg)](https://github.com/KiBrueg/shoppable-video-factory/actions/workflows/ci.yml)
![E2E](https://img.shields.io/badge/e2e-37%2F37-brightgreen)
![First dry_run](https://img.shields.io/badge/first%20live%20dry__run-2026--12--26-brightgreen)
![Unit tests](https://img.shields.io/badge/unit-43%2F43-brightgreen)
![banner.sh](https://img.shields.io/badge/banner.sh-26%2F26-brightgreen)
![n8n](https://img.shields.io/badge/n8n-2.49.8-EA4B71)
![Version](https://img.shields.io/badge/version-2.0.0-blue)

![Shoppable Video Banner Preview](docs/banner_example.png)

---

## 🖼️ Showcase / Portfolio

<table>
<tr>
<td><img src="docs/portfolio/showcase-phone-case.jpg" alt="Phone Case – Desktop Player"/></td>
<td><img src="docs/portfolio/showcase-dress-mobile.jpg" alt="Black Dress – Mobile Reels"/></td>
</tr>
<tr>
<td><img src="docs/portfolio/showcase-earbuds.jpg" alt="Earbuds – Desktop Player"/></td>
<td><img src="docs/portfolio/showcase-blazer.jpg" alt="Blazer – Desktop Player"/></td>
</tr>
</table>

*Mockups generated with Grok Imagine — same visual output the pipeline produces via `scripts/banner.sh` + FFmpeg.*

### 🎬 Demo

[![Before and after: input video and pipeline output with banner](docs/demo/preview.jpg)](docs/demo/after.mp4)

[▶ Input video](docs/demo/before.mp4) · [▶ Pipeline output with banner and ad label](docs/demo/after.mp4)

*Output of the second live `dry_run` (27 Dec 2026, product `#P2`): sent to the Telegram bot, rendered by FFmpeg, approved with one tap, status `published_dry_run`. Input generated with Pippit AI. The product is a placeholder and differs from the blazer in the video. Audio removed.*

---

<a id="deutsch"></a>
## 🇩🇪 Deutsch

Portfolio-Projekt: eine **n8n**-Pipeline, die aus einem Produkt ein kurzes vertikales Video mit Produktbanner erstellt, es als **Pinterest Video Pin** mit Affiliate-Link veröffentlicht und für jedes Video **KPIs/ROI** berechnet. Weitere Netzwerke sind als Stubs angebunden und werden einzeln aktiviert.

Oben: so sieht das von `scripts/banner.sh` erzeugte Video aus — die Produktkarte erscheint in den letzten Sekunden (Bild und Produkt sind synthetisch).

**KPI-Dashboard** ([docs/dashboard/index.html](docs/dashboard/index.html), öffnet per Doppelklick, Sprache DE/EN umschaltbar; die Demodaten sind synthetisch und mit demselben Code berechnet wie in n8n):

![KPI-Dashboard](docs/dashboard/screenshot.png)

### Was das Projekt zeigt

| Kompetenz | Wo zu finden |
|---|---|
| Orchestrierung: 10 Workflows, Sub-Workflows mit einheitlichem Vertrag, Error Workflow, Human-in-the-Loop | `workflows/`, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Workflow-as-Code: JSON wird aus Python generiert, Linter und Validator gegen die n8n-Node-Beschreibungen | `tools/` |
| Medien: FFmpeg-Skript (POSIX sh) — 9:16, Produktkarte, Kennzeichnung „Werbung", Musik | `scripts/banner.sh` |
| Messbarkeit: Event-Log, Funnel, CPM/CPC/EPC, ROI/ROAS, A/B-Test der Personas (z-Test + Bandit) | `22_kpi_report`, `/stats` |
| Zuverlässigkeit: LLM-Retries, Link-Fallback, Statusmaschine, Healthcheck, Retention | `21_healthcheck`, ARCHITECTURE §3 |
| Sicherheit: Secrets nur in Credentials, base64-Text in FFmpeg, SSRF-Filter, Salt für das Webhook-Secret | ARCHITECTURE §6 |
| Tests und CI: E2E in echtem n8n (Docker) mit API-Mocks, Unit-Tests, ShellCheck, gitleaks | `tests/`, `.github/workflows/ci.yml` |
| Betrieb: Runbook für Störungen, Backup/Restore, Rollback, Reverse-Proxy-Beispiele mit `limit_req` | [docs/RUNBOOK.md](docs/RUNBOOK.md), `scripts/backup.sh`, `deploy/` |
| Architekturentscheidungen: ADRs (warum Pinterest, n8n, Shlink, Data Tables, manueller Videoschritt) | [docs/adr/](docs/adr/README.md) |
| Kosten ≈ 0 €: self-hosted n8n + FFmpeg + Shlink, Gemini Free Tier, kostenloses Grok | — |

### Architektur (Kurzfassung)

```mermaid
flowchart LR
  A[01 Script generator<br/>cron 09:00] -->|LLM: Texte + Prompts| DT[(Data Tables)]
  A -->|Prompts #P id| TG[[Telegram]]
  TG -->|Video aus Grok| B[02 Telegram router]
  B -->|FFmpeg + Link + Vorschau ✅/❌| TG
  B -->|✅| C[10 Publish]
  C --> P[11 Pinterest]
  C --> S[19 Stub]
  N[20 Analytics<br/>cron 22:00] --> DT
  K[22 KPI report<br/>Mo 09:00, /stats] -->|Bericht| TG
  H[21 Healthcheck<br/>cron 08:30] -.-> TG
  E[90 Error handler] -.-> TG
```

Ausführlich — Systemkontext, Sequenz vom Produkt bis zum Pin, Statusmaschine, ER-Schema der Tabellen und CI/CD: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

| Workflow | Trigger | Funktion |
|---|---|---|
| `00_setup` | manuell (idempotent) | Medienordner, Data Tables `svf_products`, `svf_personas`, `svf_events`, Demodaten |
| `01_script_generator` | cron 09:00 | Produkt `new` → Persona (Bandit) → LLM → 2 Prompts an Telegram; LLM-Fehler → 3 Versuche → `script_failed` |
| `02_telegram_router` | Telegram Trigger | Video → Validierung → FFmpeg → Link → Vorschau → Freigabe → `10`; Bot-Befehle |
| `10_publish` | Sub-Workflow | Schutz vor Doppelveröffentlichung, Fan-out über `SVF_PLATFORMS`, `publish_failed` |
| `11_publish_pinterest` | Sub-Workflow | `dry_run` / `manual` / `api` (Pinterest API v5: media → S3 → poll → pin) |
| `19_publish_stub` | Sub-Workflow | Stub für TikTok / YouTube / Instagram |
| `20_analytics` | cron 22:00 | Shlink + Pinterest Analytics → Metriken, A/B der Personas, Snapshot in `svf_events` |
| `21_healthcheck` | cron 08:30 | Konfiguration, Speicherplatz, FFmpeg, Shlink, LLM, hängende Status, Medien-Retention |
| `22_kpi_report` | Mo 09:00, `/stats` | KPI/ROI → Telegram + `media/reports/kpi-*.json` |
| `90_error_handler` | Error Trigger | Alarm in Telegram + Event `workflow_error` |

Produktstatus: `new → scripted → rendering → awaiting_approval → published | published_manual | published_dry_run`; Fehler: `script_failed`, `render_failed`, `rejected`, `publish_failed` (bei den letzten drei kann ein neues Video gesendet werden).

### Bot-Befehle

| Befehl | Funktion |
|---|---|
| *Video als Antwort auf den Prompt `#P<id>`* | Banner rendern, Link, Vorschau mit ✅/❌ |
| `/stats [Tage]` (Alias `/kpi`) | KPI-Bericht für den Zeitraum, Standard 7 Tage (1–365) |
| `/revenue <Betrag> [#P<id>]` | Umsatz erfassen (aus dem Amazon-PartnerNet-Bericht) → ROI |
| `/pin #P<id> <url>` | manuell veröffentlichten Pin verknüpfen (Modus `manual`) |
| `/help` | Befehlsliste |

Der Bot antwortet nur dem Chat `SVF_TELEGRAM_ADMIN_CHAT_ID` (Filter im Trigger selbst + Prüfung im Code).

### KPIs und ROI

Wöchentlich und per `/stats` werden berechnet: Funnel nach Status; Qualität (Freigabequote, Erfolgsrate von Rendering und Veröffentlichung, medianer Zyklus „Skript → Pin"); Reichweite (Impressionen, Views, Saves, Klicks, CTR); Kosten (LLM nach Tokens, VPS, Dienste, manuelle Arbeit); Unit Economics (Kosten pro Video, CPM, CPC, EPC); Umsatz, Gewinn, **ROI/ROAS**; Automatisierungseffekt (eingesparte Stunden und €); A/B-Test der Personas mit z-Test. Das Kostenmodell wird in `.env` konfiguriert (`SVF_COST_*`, `SVF_HOURLY_RATE`, `SVF_MANUAL_MINUTES_PER_VIDEO`, `SVF_BASELINE_*`, `SVF_LLM_PRICE_*`). Die Formeln stehen in der Code-Node `Compute KPIs` (`tools/build_workflows.py`, Konstante `KPI_COMPUTE`), die Beschreibung in [docs/METRICS.md](docs/METRICS.md). Visualisierung: [docs/dashboard](docs/dashboard/index.html) mit Demodaten oder einem echten `media/reports/kpi-*.json`.

### Inbetriebnahme

Benötigt wird ein VPS mit Docker, Domain und HTTPS-Reverse-Proxy (der Telegram Trigger funktioniert nur über öffentliches HTTPS). Schritt für Schritt: **[SETUP_GUIDE.md](SETUP_GUIDE.md)**.

```bash
cp .env.example .env                 # Domains, Chat-ID, Veröffentlichungsmodus, N8N_ENCRYPTION_KEY, SHLINK_API_KEY
mkdir -p media/raw media/img media/out media/music media/personas media/reports
sudo chown -R 1000:1000 media        # n8n läuft als uid 1000
docker compose up -d --build         # n8n (+FFmpeg) und Shlink
make prod-build                      # Workflows mit eindeutigem Salt → build/workflows (nicht in git)
docker compose cp build/workflows n8n:/tmp/workflows
docker compose exec n8n n8n import:workflow --separate --input=/tmp/workflows
```

> Importiere **`build/workflows`**, nicht `workflows/`: ohne Salt lässt sich das Telegram-Webhook-Secret aus dem öffentlichen Repository berechnen.

**Credentials** (die Namen müssen übereinstimmen):

| Name | Typ | Wert |
|---|---|---|
| `SVF Telegram Bot` | Telegram API | Token von @BotFather |
| `SVF LLM API Key` | Header Auth | `Authorization: Bearer <Gemini API key>` |
| `SVF Shlink API Key` | Header Auth | `X-Api-Key: <SHLINK_API_KEY>` |
| `SVF Pinterest Token` | Header Auth | `Authorization: Bearer <token>` (nur Modus `api`) |

**Aktivierungsreihenfolge** (n8n 2.x verlangt, dass Sub-Workflows vor dem Eltern-Workflow veröffentlicht werden):

1. `00 Setup` manuell ausführen.
2. **`19 → 11 → 10 → 22 → 02`** veröffentlichen.
3. Danach **`01`, `20`, `21`**. `90` wird nicht veröffentlicht (ist als Error Workflow verknüpft).
4. Erster Durchlauf in `dry_run`: `01` manuell starten, dem Bot mit einem Video antworten, `/stats`.

### Veröffentlichungsmodi (`SVF_PUBLISH_MODE`)

- `dry_run` (Standard): Die gesamte Pipeline läuft, an Pinterest wird nichts gesendet.
- `manual`: Der Bot schickt das fertige Video, Titel, Beschreibung und Link; nach der manuellen Veröffentlichung `/pin #P<id> <url>`.
- `api`: Pinterest API v5. Erfordert ein Business-Konto und eine App in Pinterest Developers; Trial Access = nur Sandbox.

### Inhalte und Links

- **Manueller Schritt (~5 Min./Video):** Bild in Grok Imagine (Produktfoto + `image_prompt`) → Image-to-Video (`video_prompt`) → Video als Antwort an den Bot. Die kostenlosen Versionen von Grok/Pippit haben keine API, und Browser-Automatisierung würde gegen ihre ToS verstoßen. Daher 1 Produkt pro Tag.
- **Personas** (`svf_personas`): fiktive erwachsene Figuren; Auswahl per Epsilon-Greedy-Bandit (A-priori-Gewicht √TikTok-Views × tatsächliche Klickrate auf Pinterest).
- **Amazon PartnerNet:** direkter Link mit `tag=` ohne URL-Shortener (Amazon-Regel), der Pflichthinweis wird automatisch ergänzt. **Andere Shops:** Shlink + UTM; fällt Shlink aus, wird der lange Link verwendet.
- **Musik:** nur mit kommerzieller Lizenz in `media/music/`. **Kennzeichnung:** „Werbung · KI-Video" im Bild, „Werbung |" in der Beschreibung (UWG §5a, MStV §22, AI Act Art. 50).

### Wie getestet wurde

| Prüfung | Ergebnis |
|---|---|
| E2E in echtem n8n 2.49.8 (Docker) mit Mocks für Telegram/LLM/Shlink/Pinterest | **37/37** |
| Unit-Tests der Code-Nodes und der KPI-Engine (`node --test`) | **43/43** |
| `banner.sh` in sh, dash und im n8n-Image (busybox) | **26/26** |
| Node-Parameter gegen die Beschreibungen von n8n 2.49.8 + Workflow-Linter | OK |
| Erster echter Durchlauf in `dry_run` (26.12.2026, Docker auf einem Windows-Laptop) | **erfolgreich**: Produkt → Texte → Video per Telegram → FFmpeg-Banner (1080×1920, ca. 10 s) → Shlink-Kurzlink → Vorschau → Freigabe → `published_dry_run` |
| Echte Pinterest-API und LLM-Texte | noch nicht getestet; der Durchlauf nutzte Textvorlagen statt eines LLM |

E2E deckt ab: Setup ohne Duplikate, LLM → `scripted`, falsches Webhook-Secret → 403, FFmpeg 1080×1920, Shlink, Vorschau und Freigabe, Pinterest api (media → S3 → poll → pin), Bot-Befehle, Analytics, KPI-Datei, Healthcheck, defektes Video → `render_failed`, unbrauchbare LLM-Antwort → Wiederholung, fremder Chat wird ignoriert.

### Entwicklung

```bash
make build       # workflows/*.json werden aus tools/build_workflows.py generiert — nicht von Hand bearbeiten
make lint test   # Workflow-Linter + ShellCheck + Unit-Tests
make test-banner # Tests des FFmpeg-Skripts
make e2e         # E2E in echtem n8n (benötigt Docker + ffmpeg)
make validate    # Abgleich mit den Node-Beschreibungen von n8n 2.49.8
make dashboard   # Dashboard-Demodaten über den Produktionscode von SVF 22 (deterministisch, CI prüft Aktualität)
make check       # build + lint + test + test-banner + dashboard
```

Neue Plattform: Sub-Workflow nach dem Muster von `11` (Vertrag `{productId, videoPath, title, description, link}` → `{platform, status, postId, postUrl}`) + Regel im Switch von `10` + Name in `IMPLEMENTED` und `SVF_PLATFORMS`.

### Einschränkungen

- Die Telegram Bot API lädt maximal **20 MB** herunter → Videos 15–30 s, 720p+.
- Die Videogenerierung ist ein manueller Schritt (kostenlose Generatoren haben keine API).
- Pinterest Trial Access = Sandbox; öffentliche Pins erfordern Standard Access.
- Die Freigabe-Links von n8n funktionieren nicht für Bots (`isbot`) — in Telegram bzw. im Browser öffnen.

Dokumente (derzeit auf Russisch): [CHANGELOG.md](CHANGELOG.md) · [SETUP_GUIDE.md](SETUP_GUIDE.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SECURITY.md](docs/SECURITY.md) · [docs/METRICS.md](docs/METRICS.md) · [docs/RUNBOOK.md](docs/RUNBOOK.md) · [docs/adr/](docs/adr/README.md) · [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) · [HANDOFF.md](HANDOFF.md)

[⬆ nach oben](#shoppable-video-factory-n8n)

---

<a id="english"></a>
## 🇬🇧 English

Portfolio project: an **n8n** pipeline that turns a product into a short vertical video with a product banner, publishes it as a **Pinterest Video Pin** with an affiliate link and computes **KPIs/ROI** for every video. Other networks are wired in as stubs and are enabled one at a time.

Above: what a video rendered by `scripts/banner.sh` looks like — the product card appears in the last seconds (frame and product are synthetic).

**KPI dashboard** ([docs/dashboard/index.html](docs/dashboard/index.html), opens with a double click, DE/EN language toggle; the demo data is synthetic and computed by the same code as in n8n):

![KPI dashboard](docs/dashboard/screenshot-en.png)

### What the project demonstrates

| Skill | Where to look |
|---|---|
| Orchestration: 10 workflows, sub-workflows with a shared contract, Error Workflow, human-in-the-loop | `workflows/`, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Workflow-as-code: JSON is generated from Python, linter and validator against n8n node descriptions | `tools/` |
| Media: FFmpeg script (POSIX sh) — 9:16, product card, „Werbung" (ad) label, music | `scripts/banner.sh` |
| Measurability: event log, funnel, CPM/CPC/EPC, ROI/ROAS, persona A/B testing (z-test + bandit) | `22_kpi_report`, `/stats` |
| Reliability: LLM retries, link fallback, status machine, healthcheck, retention | `21_healthcheck`, ARCHITECTURE §3 |
| Security: secrets only in Credentials, base64 text in FFmpeg, SSRF filter, salted webhook secret | ARCHITECTURE §6 |
| Tests and CI: E2E in real n8n (Docker) with API mocks, unit tests, ShellCheck, gitleaks | `tests/`, `.github/workflows/ci.yml` |
| Operations: incident runbook, backup/restore, rollback, reverse proxy examples with `limit_req` | [docs/RUNBOOK.md](docs/RUNBOOK.md), `scripts/backup.sh`, `deploy/` |
| Engineering decisions: ADRs (why Pinterest, n8n, Shlink, Data Tables, manual video step) | [docs/adr/](docs/adr/README.md) |
| Cost ≈ €0: self-hosted n8n + FFmpeg + Shlink, Gemini free tier, free Grok | — |

### Architecture (overview)

```mermaid
flowchart LR
  A[01 Script generator<br/>cron 09:00] -->|LLM: copy + prompts| DT[(Data Tables)]
  A -->|prompts #P id| TG[[Telegram]]
  TG -->|video from Grok| B[02 Telegram router]
  B -->|FFmpeg + link + preview ✅/❌| TG
  B -->|✅| C[10 Publish]
  C --> P[11 Pinterest]
  C --> S[19 Stub]
  N[20 Analytics<br/>cron 22:00] --> DT
  K[22 KPI report<br/>Mon 09:00, /stats] -->|report| TG
  H[21 Healthcheck<br/>cron 08:30] -.-> TG
  E[90 Error handler] -.-> TG
```

In detail — system context, sequence from product to pin, status machine, ER schema of the tables and CI/CD: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

| Workflow | Trigger | What it does |
|---|---|---|
| `00_setup` | manual (idempotent) | media folders, Data Tables `svf_products`, `svf_personas`, `svf_events`, demo data |
| `01_script_generator` | cron 09:00 | product `new` → persona (bandit) → LLM → 2 prompts to Telegram; LLM failure → 3 attempts → `script_failed` |
| `02_telegram_router` | Telegram Trigger | video → validation → FFmpeg → link → preview → approval → `10`; bot commands |
| `10_publish` | sub-workflow | double-publish protection, fan-out over `SVF_PLATFORMS`, `publish_failed` |
| `11_publish_pinterest` | sub-workflow | `dry_run` / `manual` / `api` (Pinterest API v5: media → S3 → poll → pin) |
| `19_publish_stub` | sub-workflow | stub for TikTok / YouTube / Instagram |
| `20_analytics` | cron 22:00 | Shlink + Pinterest Analytics → metrics, persona A/B, snapshot to `svf_events` |
| `21_healthcheck` | cron 08:30 | config, disk, FFmpeg, Shlink, LLM, stuck statuses, media retention |
| `22_kpi_report` | Mon 09:00, `/stats` | KPI/ROI → Telegram + `media/reports/kpi-*.json` |
| `90_error_handler` | Error Trigger | Telegram alert + `workflow_error` event |

Product statuses: `new → scripted → rendering → awaiting_approval → published | published_manual | published_dry_run`; errors: `script_failed`, `render_failed`, `rejected`, `publish_failed` (for the last three a new video can be sent).

### Bot commands

| Command | What it does |
|---|---|
| *video as a reply to prompt `#P<id>`* | render banner, link, preview with ✅/❌ |
| `/stats [days]` (alias `/kpi`) | KPI report for the period, default 7 days (1–365) |
| `/revenue <amount> [#P<id>]` | record revenue (from the Amazon PartnerNet report) → ROI |
| `/pin #P<id> <url>` | link a manually published pin (`manual` mode) |
| `/help` | list of commands |

The bot only replies to the chat `SVF_TELEGRAM_ADMIN_CHAT_ID` (filter in the trigger itself + check in code).

### KPIs and ROI

Weekly and on `/stats` the following are computed: funnel by status; quality (approval rate, render and publish success rate, median "script → pin" cycle); reach (impressions, views, saves, clicks, CTR); costs (LLM by tokens, VPS, services, manual work); unit economics (cost per video, CPM, CPC, EPC); revenue, profit, **ROI/ROAS**; automation effect (hours and € saved); persona A/B with z-test. The cost model is configured in `.env` (`SVF_COST_*`, `SVF_HOURLY_RATE`, `SVF_MANUAL_MINUTES_PER_VIDEO`, `SVF_BASELINE_*`, `SVF_LLM_PRICE_*`). Formulas live in the `Compute KPIs` Code node (`tools/build_workflows.py`, constant `KPI_COMPUTE`), described in [docs/METRICS.md](docs/METRICS.md). Visualization: [docs/dashboard](docs/dashboard/index.html) with demo data or a real `media/reports/kpi-*.json`.

### Getting started

Requires a VPS with Docker, a domain and an HTTPS reverse proxy (the Telegram Trigger only works over public HTTPS). Step by step: **[SETUP_GUIDE.md](SETUP_GUIDE.md)**.

```bash
cp .env.example .env                 # domains, chat id, publish mode, N8N_ENCRYPTION_KEY, SHLINK_API_KEY
mkdir -p media/raw media/img media/out media/music media/personas media/reports
sudo chown -R 1000:1000 media        # n8n runs as uid 1000
docker compose up -d --build         # n8n (+FFmpeg) and Shlink
make prod-build                      # workflows with a unique salt → build/workflows (not in git)
docker compose cp build/workflows n8n:/tmp/workflows
docker compose exec n8n n8n import:workflow --separate --input=/tmp/workflows
```

> Import **`build/workflows`**, not `workflows/`: without the salt the Telegram webhook secret can be derived from the public repository.

**Credentials** (names must match):

| Name | Type | Value |
|---|---|---|
| `SVF Telegram Bot` | Telegram API | token from @BotFather |
| `SVF LLM API Key` | Header Auth | `Authorization: Bearer <Gemini API key>` |
| `SVF Shlink API Key` | Header Auth | `X-Api-Key: <SHLINK_API_KEY>` |
| `SVF Pinterest Token` | Header Auth | `Authorization: Bearer <token>` (`api` mode only) |

**Activation order** (n8n 2.x requires sub-workflows to be published before their parent):

1. Run `00 Setup` manually.
2. Publish **`19 → 11 → 10 → 22 → 02`**.
3. Then **`01`, `20`, `21`**. `90` is not published (it is attached as the Error Workflow).
4. First run in `dry_run`: start `01` manually, reply to the bot with a video, `/stats`.

### Publish modes (`SVF_PUBLISH_MODE`)

- `dry_run` (default): the whole pipeline runs, nothing is sent to Pinterest.
- `manual`: the bot sends the finished video, title, description and link; after publishing by hand, `/pin #P<id> <url>`.
- `api`: Pinterest API v5. Requires a business account and an app in Pinterest Developers; trial access = sandbox only.

### Content and links

- **Manual step (~5 min/video):** image in Grok Imagine (product photo + `image_prompt`) → image-to-video (`video_prompt`) → video as a reply to the bot. The free tiers of Grok/Pippit have no API, and browser automation would violate their ToS. Hence 1 product per day.
- **Personas** (`svf_personas`): fictional adult characters; selected by an epsilon-greedy bandit (prior weight √TikTok views × actual click-through rate on Pinterest).
- **Amazon PartnerNet:** direct link with `tag=` without a URL shortener (Amazon rule); the mandatory disclosure is added automatically. **Other shops:** Shlink + UTM; if Shlink fails, the long link is used.
- **Music:** commercially licensed only, in `media/music/`. **Labelling:** „Werbung · KI-Video" in the frame, „Werbung |" in the description (German UWG §5a, MStV §22, EU AI Act Art. 50).

### How it was tested

| Check | Result |
|---|---|
| E2E in real n8n 2.49.8 (Docker) with Telegram/LLM/Shlink/Pinterest mocks | **37/37** |
| Unit tests of Code nodes and the KPI engine (`node --test`) | **43/43** |
| `banner.sh` in sh, dash and the n8n image (busybox) | **26/26** |
| Node parameters against n8n 2.49.8 descriptions + workflow linter | OK |
| First real `dry_run` (26 Dec 2026, Docker on a Windows laptop) | **passed**: product → texts → video via Telegram → FFmpeg banner (1080×1920, about 10 s) → Shlink short link → preview → approval → `published_dry_run` |
| Real Pinterest API and LLM texts | not tested yet; this run used template texts instead of an LLM |

E2E covers: setup without duplicates, LLM → `scripted`, wrong webhook secret → 403, FFmpeg 1080×1920, Shlink, preview and approval, Pinterest api (media → S3 → poll → pin), bot commands, analytics, KPI file, healthcheck, broken video → `render_failed`, garbage LLM output → retry, foreign chat ignored.

### Development

```bash
make build       # workflows/*.json are generated from tools/build_workflows.py — do not edit by hand
make lint test   # workflow linter + ShellCheck + unit tests
make test-banner # FFmpeg script tests
make e2e         # E2E in real n8n (requires Docker + ffmpeg)
make validate    # check against n8n 2.49.8 node descriptions
make dashboard   # dashboard demo data via SVF 22 production code (deterministic, CI checks freshness)
make check       # build + lint + test + test-banner + dashboard
```

New platform: a sub-workflow modelled on `11` (contract `{productId, videoPath, title, description, link}` → `{platform, status, postId, postUrl}`) + a rule in the Switch of `10` + the name in `IMPLEMENTED` and `SVF_PLATFORMS`.

### Limitations

- The Telegram Bot API downloads at most **20 MB** → videos of 15–30 s, 720p+.
- Video generation is a manual step (free generators have no API).
- Pinterest trial access = sandbox; public pins require standard access.
- n8n approval links do not fire for bots (`isbot`) — open them in Telegram or a browser.

Documents (currently in Russian): [CHANGELOG.md](CHANGELOG.md) · [SETUP_GUIDE.md](SETUP_GUIDE.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SECURITY.md](docs/SECURITY.md) · [docs/METRICS.md](docs/METRICS.md) · [docs/RUNBOOK.md](docs/RUNBOOK.md) · [docs/adr/](docs/adr/README.md) · [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) · [HANDOFF.md](HANDOFF.md)

[⬆ back to top](#shoppable-video-factory-n8n)
