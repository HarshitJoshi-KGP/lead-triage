# Messy Lead Intake & Triage Pipeline

Live app: `https://YOUR-APP.onrender.com` (no login). Stack: Node 20 + Express, Postgres (Neon), Groq LLM (OpenAI-compatible), vanilla JS UI.

## Try the webhook
```bash
curl -X POST https://YOUR-APP.onrender.com/api/ingest \
  -H "content-type: application/json" \
  -d '{"source":"email","raw_text":"Hi, I am Rohan from Acme Logistics (rohan@acmelogistics.io). Want to automate invoice processing ASAP. Budget ~$8k, live next month."}'
```
Missing/empty/non-string `raw_text` returns `400 {"error": "..."}`. A duplicate returns `200` with the original lead; a new lead returns `201`.

## Other endpoints
`POST /api/ingest/csv` (multipart `file`) -> `{job_id}`, poll `GET /api/jobs/:id` · `GET /api/leads?status=` · `PATCH /api/leads/:id` · `POST /api/leads/:id/{approve,reject,retry-webhook}` · `GET|PUT /api/settings` · `GET /api/export?status=`

## Run / deploy
`cp .env.example .env`, fill values, `npm install && npm start`. On Render: Web Service, build `npm install`, start `npm start`, set the env vars from `.env.example`. Note Render free instances sleep after idle; open the URL once before evaluation.
