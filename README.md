# Messy Lead Intake & Triage Pipeline

Live app (no login): https://lead-triage-eb7d3.containers.snapdeploy.app

The app runs on a free host that sleeps after 15 minutes idle, so the first request after a quiet spell can take about a minute.

Stack: Node.js + Express, Neon Postgres, Groq (`openai/gpt-oss-20b` via an OpenAI-compatible API), vanilla JS dashboard, Docker on SnapDeploy.

## Try the webhook

Bash / macOS / Linux / Git Bash:

```bash
curl -X POST https://lead-triage-eb7d3.containers.snapdeploy.app/api/ingest \
  -H "content-type: application/json" \
  -d '{"source":"email","raw_text":"Hi team, I am Rohan from Acme Logistics (rohan@acmelogistics.io). Looking to automate our invoice processing ASAP. Budget around $8k, need something live next month."}'
```

Windows PowerShell:

```powershell
$body = '{"source":"email","raw_text":"Hi team, I am Rohan from Acme Logistics (rohan@acmelogistics.io). Looking to automate our invoice processing ASAP. Budget around $8k, need something live next month."}'
Invoke-RestMethod -Method Post -Uri "https://lead-triage-eb7d3.containers.snapdeploy.app/api/ingest" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 5
```

Responses: `201` for a new lead, `200` with `"duplicate": true` for a repeat, `400` with `{"error": "..."}` if `raw_text` is missing, empty, or not a string.

## API

| Endpoint | Purpose |
|---|---|
| `POST /api/ingest` | Ingest one lead (`source`, `raw_text`, optional `external_id`) |
| `POST /api/ingest/csv` | Multipart upload (`file`), returns `job_id` |
| `GET /api/jobs/:id` | Per-row progress of a CSV job |
| `GET /api/leads?status=` | List leads, optionally filtered |
| `GET /api/leads/:id` | One lead with its full trace |
| `PATCH /api/leads/:id` | Edit extracted fields (NEEDS_REVIEW only) |
| `POST /api/leads/:id/approve` / `reject` / `retry-webhook` | Review actions |
| `GET` / `PUT /api/settings` | Outbound webhook URL |
| `GET /api/export?status=` | CSV export of the current view |

## Run locally

```bash
cp .env.example .env     # fill in DATABASE_URL and LLM_API_KEY
npm install
node --env-file=.env server.js
```

Requires Node 20.6 or newer. See `DECISIONS.md` for design choices.
