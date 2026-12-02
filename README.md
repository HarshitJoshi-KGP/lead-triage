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

Note: `acmelogistics.io` does not resolve in DNS, so this example is routed to `NEEDS_REVIEW`, with the failed lookups listed in `enrichment_errors`. A lead with a real, reachable domain (for example the FreightPulse sample, `freightpulse.com`) is routed to `AUTO_QUALIFIED`.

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

## Outbound webhook

Set any destination URL (webhook.site, Discord, Slack) in the **Outbound webhook** box on the dashboard. AUTO_QUALIFIED and approved leads are POSTed there, failed deliveries are logged on the lead, and each lead has a **Retry webhook** button. The URL currently saved in the live app is a free webhook.site inbox that expires around 8 December 2026; after that, deliveries are logged as failed (the lead is still saved) until a new URL is set.

## Run locally

```bash
cp .env.example .env     # fill in DATABASE_URL and LLM_API_KEY
npm install
node --env-file=.env server.js
```

Requires Node 20.6 or newer. See `DECISIONS.md` for design choices.
