# Shoppable Video Factory (n8n)

[![CI](https://github.com/KiBrueg/shoppable-video-factory-public/actions/workflows/ci.yml/badge.svg)](https://github.com/KiBrueg/shoppable-video-factory-public/actions/workflows/ci.yml)
![E2E](https://img.shields.io/badge/e2e-37%2F37-brightgreen)
![Unit tests](https://img.shields.io/badge/unit-43%2F43-brightgreen)
![banner.sh](https://img.shields.io/badge/banner.sh-26%2F26-brightgreen)
![n8n](https://img.shields.io/badge/n8n-2.49.8-EA4B71)
![Version](https://img.shields.io/badge/version-2.0.0-blue)

Portfolio-Projekt: eine **n8n**-Pipeline, die aus einem Produkt ein kurzes vertikales Video mit Produktbanner erstellt, es als **Pinterest Video Pin** mit Affiliate-Link veröffentlicht und für jedes Video **KPIs/ROI** berechnet. Weitere Netzwerke sind als Stubs angebunden und werden einzeln aktiviert.

![Banner in den letzten Sekunden des Videos](docs/banner_example.png)

**KPI-Dashboard** ([docs/dashboard/index.html](docs/dashboard/index.html), öffnet per Doppelklick; die Demodaten sind synthetisch und mit demselben Code berechnet wie in n8n):

![KPI-Dashboard](docs/dashboard/screenshot.png)

## Was das Projekt zeigt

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

## Architektur (Kurzfassung)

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

## Bot-Befehle

| Befehl | Funktion |
|---|---|
| *Video als Antwort auf den Prompt `#P<id>`* | Banner rendern, Link, Vorschau mit ✅/❌ |
| `/stats [Tage]` (Alias `/kpi`) | KPI-Bericht für den Zeitraum, Standard 7 Tage (1–365) |
| `/revenue <Betrag> [#P<id>]` | Umsatz erfassen (aus dem Amazon-PartnerNet-Bericht) → ROI |
| `/pin #P<id> <url>` | manuell veröffentlichten Pin verknüpfen (Modus `manual`) |
| `/help` | Befehlsliste |

Der Bot antwortet nur dem Chat `SVF_TELEGRAM_ADMIN_CHAT_ID` (Filter im Trigger selbst + Prüfung im Code).

## KPIs und ROI

Wöchentlich und per `/stats` werden berechnet: Funnel nach Status; Qualität (Freigabequote, Erfolgsrate von Rendering und Veröffentlichung, medianer Zyklus „Skript → Pin"); Reichweite (Impressionen, Views, Saves, Klicks, CTR); Kosten (LLM nach Tokens, VPS, Dienste, manuelle Arbeit); Unit Economics (Kosten pro Video, CPM, CPC, EPC); Umsatz, Gewinn, **ROI/ROAS**; Automatisierungseffekt (eingesparte Stunden und €); A/B-Test der Personas mit z-Test. Das Kostenmodell wird in `.env` konfiguriert (`SVF_COST_*`, `SVF_HOURLY_RATE`, `SVF_MANUAL_MINUTES_PER_VIDEO`, `SVF_BASELINE_*`, `SVF_LLM_PRICE_*`). Die Formeln stehen in der Code-Node `Compute KPIs` (`tools/build_workflows.py`, Konstante `KPI_COMPUTE`), die Beschreibung in [docs/METRICS.md](docs/METRICS.md). Visualisierung: [docs/dashboard](docs/dashboard/index.html) mit Demodaten oder einem echten `media/reports/kpi-*.json`.

## Inbetriebnahme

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

## Veröffentlichungsmodi (`SVF_PUBLISH_MODE`)

- `dry_run` (Standard): Die gesamte Pipeline läuft, an Pinterest wird nichts gesendet.
- `manual`: Der Bot schickt das fertige Video, Titel, Beschreibung und Link; nach der manuellen Veröffentlichung `/pin #P<id> <url>`.
- `api`: Pinterest API v5. Erfordert ein Business-Konto und eine App in Pinterest Developers; Trial Access = nur Sandbox.

## Inhalte und Links

- **Manueller Schritt (~5 Min./Video):** Bild in Grok Imagine (Produktfoto + `image_prompt`) → Image-to-Video (`video_prompt`) → Video als Antwort an den Bot. Die kostenlosen Versionen von Grok/Pippit haben keine API, und Browser-Automatisierung würde gegen ihre ToS verstoßen. Daher 1 Produkt pro Tag.
- **Personas** (`svf_personas`): fiktive erwachsene Figuren; Auswahl per Epsilon-Greedy-Bandit (A-priori-Gewicht √TikTok-Views × tatsächliche Klickrate auf Pinterest).
- **Amazon PartnerNet:** direkter Link mit `tag=` ohne URL-Shortener (Amazon-Regel), der Pflichthinweis wird automatisch ergänzt. **Andere Shops:** Shlink + UTM; fällt Shlink aus, wird der lange Link verwendet.
- **Musik:** nur mit kommerzieller Lizenz in `media/music/`. **Kennzeichnung:** „Werbung · KI-Video" im Bild, „Werbung |" in der Beschreibung (UWG §5a, MStV §22, AI Act Art. 50).

## Wie getestet wurde

| Prüfung | Ergebnis |
|---|---|
| E2E in echtem n8n 2.49.8 (Docker) mit Mocks für Telegram/LLM/Shlink/Pinterest | **37/37** |
| Unit-Tests der Code-Nodes und der KPI-Engine (`node --test`) | **43/43** |
| `banner.sh` in sh, dash und im n8n-Image (busybox) | **26/26** |
| Node-Parameter gegen die Beschreibungen von n8n 2.49.8 + Workflow-Linter | OK |
| Echte Telegram- / Gemini- / Shlink- / Pinterest-APIs | nicht getestet (Konten erforderlich) |

E2E deckt ab: Setup ohne Duplikate, LLM → `scripted`, falsches Webhook-Secret → 403, FFmpeg 1080×1920, Shlink, Vorschau und Freigabe, Pinterest api (media → S3 → poll → pin), Bot-Befehle, Analytics, KPI-Datei, Healthcheck, defektes Video → `render_failed`, unbrauchbare LLM-Antwort → Wiederholung, fremder Chat wird ignoriert.

## Entwicklung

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

## Einschränkungen

- Die Telegram Bot API lädt maximal **20 MB** herunter → Videos 15–30 s, 720p+.
- Die Videogenerierung ist ein manueller Schritt (kostenlose Generatoren haben keine API).
- Pinterest Trial Access = Sandbox; öffentliche Pins erfordern Standard Access.
- Die Freigabe-Links von n8n funktionieren nicht für Bots (`isbot`) — in Telegram bzw. im Browser öffnen.

Dokumente (derzeit auf Russisch): [CHANGELOG.md](CHANGELOG.md) · [SETUP_GUIDE.md](SETUP_GUIDE.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SECURITY.md](docs/SECURITY.md) · [docs/METRICS.md](docs/METRICS.md) · [docs/RUNBOOK.md](docs/RUNBOOK.md) · [docs/adr/](docs/adr/README.md) · [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) · [HANDOFF.md](HANDOFF.md)
