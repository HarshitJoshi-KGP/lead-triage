# DECISIONS

**Architecture.** One Express service serves the dashboard and API. Pipeline: validate, dedupe, LLM extraction (Zod-validated), live DNS/HTTP enrichment, deterministic `route()`, persist, outbound webhook. The LLM never sets the status. Neon Postgres stores leads and a per-lead audit trace (JSONB). Routing follows the spec: AUTO_QUALIFIED needs SALES/PARTNERSHIP, confidence >= 0.75, an email, and either a valid non-free email domain or a live site.

**CSV concurrency and rate limits.** An upload returns a job id; rows run two at a time, and every LLM call passes a global gate spacing calls 2.2 s apart (about 27/min, under Groq's free limit). Headers, size (1 MB) and row count (100) are checked up front. Each row succeeds or fails alone, and the UI polls per-row status.

**Deduplication.** SHA-256 of whitespace/case-normalized `raw_text` (source excluded, so the same text via UI, CSV or webhook is one lead), enforced by a UNIQUE index and `ON CONFLICT DO NOTHING`, so concurrent twins also collapse. The original lead is returned with `duplicate: true`. Near-duplicates are not caught.

**LLM reliability.** JSON mode, temperature 0, 20 s timeout, three attempts, Zod validation. If all fail, a regex-only fallback is saved and the lead goes to NEEDS_REVIEW, never dropped. Emails not literally in the text are nulled, and `missing_fields` is computed in code.

**Security.** Keys live in server env only. Body limit 100 KB, text cap 10k chars, 30 requests/min per IP, UI output escaped, CSV export guards formula injection. Website checks and the outbound webhook resolve DNS first and refuse private/loopback addresses, re-checked on each of at most 3 redirects, with a 5 s timeout and 64 KB read cap. Dependencies are on patched versions (multer 2.x, after npm audit flagged 1.x).

**Access.** Only `POST /api/ingest` is public. One guard covers every route after it, so a new route is closed unless it is deliberately placed above. The session is a signed cookie (12 hours, HttpOnly, SameSite=Strict) with no table to store, and changing `ADMIN_PASSWORD` ends every session. Five wrong passwords lock an address out for 15 minutes. With no password set, admin routes return 503.

**Real bugs fixed.**
1. Valid leads fell back to NEEDS_REVIEW with confidence 0. The model returned `budget` as a number, and for spam `urgency: null`; my strict schema rejected both. Retries at temperature 0 repeated the identical output. Fix: coerce numbers to strings and default nulls toward the safe side (LOW, UNKNOWN, 0), while still rejecting real garbage.
2. After deploying, every extraction failed with HTTP 404. The host had pre-filled variables from `.env.example`, so the container asked for a Llama model my key cannot use. I found it only after adding Groq's error body to the trace. Fix: correct the variable, change the default model, remove stale values from `.env.example`.

**Next, with two more weeks.** Pin the resolved IP for the actual connection (DNS rebinding); check the site title against the extracted company, since `brightline.com` is live but unrelated and a Wix "not connected" 404 domain still qualified on its email DNS; send the validation error back to the model on retry; durable job queue (jobs are in memory); webhook backoff and HMAC signing; separate user accounts; endpoint tests.
