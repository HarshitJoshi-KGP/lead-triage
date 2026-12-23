# Lead Intake and Triage

[![tests](https://github.com/HarshitJoshi-KGP/lead-triage/actions/workflows/tests.yml/badge.svg)](https://github.com/HarshitJoshi-KGP/lead-triage/actions/workflows/tests.yml)

**[Live app](https://lead-triage-eb7d3.containers.snapdeploy.app)** (submit a message and see how it is sorted; the first visit after a quiet spell can take a minute)

Turns messy inbound messages into clean, checked sales leads. An LLM extracts the details, live lookups
verify the company, and fixed rules decide what happens next.

**Node.js · Express · PostgreSQL · Groq · Docker**

## How it works

```
form, webhook or CSV → remove duplicates → LLM extracts fields → check email domain and website
                     → fixed rules → AUTO_QUALIFIED / NEEDS_REVIEW / REJECTED → your webhook
```

* **The LLM never decides.** It only extracts fields. `route()` in `lib.js` sets the status.
* **No lead is lost.** If the LLM fails three times, a simple text match saves what it can and the lead
  goes to a person.
* **Every step is recorded.** Each lead keeps a trace of the lookups and the reason for its status.
* **Private by default.** Anyone can submit a message. Reading, exporting or changing leads needs the admin
  password, and stays closed if none is set.
* **Safe lookups.** Website checks and webhooks refuse private addresses, including after redirects.

A lead is qualified automatically when it is a sales or partnership request with confidence of at least
0.75, has an email, and has a valid business email domain or a live website. The reasoning behind this and
other choices is in [DECISIONS.md](DECISIONS.md).

## Try it

```bash
curl -X POST https://lead-triage-eb7d3.containers.snapdeploy.app/api/ingest \
  -H "content-type: application/json" \
  -d '{"source":"email","raw_text":"Hi team, I am Rohan from Acme Logistics (rohan@acmelogistics.io). Looking to automate our invoice processing ASAP. Budget around $8k, need something live next month."}'
```

This one goes to `NEEDS_REVIEW`, because `acmelogistics.io` does not exist. A lead with a real domain is
qualified.

<details>
<summary>Windows PowerShell</summary>

```powershell
$body = '{"source":"email","raw_text":"Hi team, I am Rohan from Acme Logistics (rohan@acmelogistics.io). Looking to automate our invoice processing ASAP. Budget around $8k, need something live next month."}'
Invoke-RestMethod -Method Post -Uri "https://lead-triage-eb7d3.containers.snapdeploy.app/api/ingest" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 5
```

</details>

## API

`POST /api/ingest` is public. Every other route needs a session from `POST /api/login`.

| Endpoint | What it does |
|---|---|
| `POST /api/ingest` | Add one lead (`source`, `raw_text`, optional `external_id`) |
| `POST /api/login`, `/api/logout` | Start or end an admin session (`password`) |
| `POST /api/ingest/csv` | Upload a CSV (`file`); returns a `job_id` |
| `GET /api/jobs/:id` | Progress of a CSV job, row by row |
| `GET /api/leads?status=` | List leads |
| `GET /api/leads/:id` | One lead with its full trace |
| `PATCH /api/leads/:id` | Correct fields while it needs review |
| `POST /api/leads/:id/approve`, `/reject`, `/retry-webhook` | Review actions |
| `GET`, `PUT /api/settings` | Where qualified leads are sent |
| `GET /api/export?status=` | Download as CSV |

`/api/ingest` returns `201` for a new lead, `200` with `"duplicate": true` for a repeat, and `400` if
`raw_text` is missing or empty.

## Run

Needs Node 20.6 or newer, a PostgreSQL database and a Groq key.

```bash
cp .env.example .env     # fill in DATABASE_URL, LLM_API_KEY and ADMIN_PASSWORD
npm install
node --env-file=.env server.js
```

To forward leads, paste any webhook URL (Slack, Discord, webhook.site) into the dashboard. Failed
deliveries are logged on the lead and can be retried.

## Test

```bash
npm test        # no database, network or key needed
```

Covers the admin login, the routing rules, the private-address guard, repair of LLM output, duplicate detection and CSV safety.

## Limitations

* One shared admin password, with no separate user accounts. The limit on wrong passwords is kept in memory.
* The tests cover the login and the rules, not the lead endpoints or the database.
* CSV jobs are kept in memory, so a restart loses the progress of a running upload.
* Reworded duplicates are not caught.
