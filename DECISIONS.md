# DECISIONS

**Architecture.** One Express service serves the UI and API; Postgres (Neon free tier) holds leads, a per-lead audit trace (JSONB) and settings. Pipeline: validate -> dedupe -> LLM extract (Zod-validated) -> live DNS/HTTP enrich -> deterministic `route()` -> persist -> outbound webhook. The LLM never decides status. A single Postgres DB survives Render's ephemeral disk, unlike SQLite.

**CSV concurrency / rate limits.** Upload returns a job id immediately; rows run with concurrency 2, and every LLM call passes a global spacing gate (default 2.2 s, ~27 RPM, under Groq's free 30 RPM); 429s honor Retry-After. Headers are checked up front (400), max 100 rows / 1 MB. Each row succeeds or fails alone; the UI polls per-row state (done, duplicate, error with reason).

**Deduplication.** SHA-256 of whitespace/case-normalized `raw_text` (source excluded, so the same text via UI, CSV or webhook is one lead), enforced by a UNIQUE index plus `ON CONFLICT DO NOTHING`, so concurrent twins also collapse. The original lead is returned, flagged `duplicate`. Trade-off: near-duplicates are not caught.

**LLM reliability.** `response_format: json_object`, temperature 0, 20 s timeout, up to 3 attempts, Zod validation on every response. After that, a regex-only fallback extraction is stored and the lead goes to NEEDS_REVIEW, never dropped. Emails not literally present in the raw text are nulled (anti-hallucination); `missing_fields` is computed in code, not by the model. Lead text is delimited and declared untrusted (prompt injection).

**Security / hardening.** Keys only in server env. Body limit 100 KB, text cap 10k chars, strict Zod on reviewer edits, CSV cells prefixed against formula injection, UI escapes all output, per-IP 30 req/min cap. Website checks and the outbound webhook resolve DNS first and refuse private/loopback/link-local IPs, re-checked on each of max 3 manual redirects; 5 s timeout; only 64 KB of body read.

**Routing note.** Spec says AUTO_QUALIFIED needs a valid non-free email *or* a live site, so a free-email lead with a verified company site can qualify; reasons are written into the trace.

**Real bug fixed.** TODO: replace with a bug YOU hit and fixed while building (symptom, cause, fix).

**Next, with two more weeks.** Pin the resolved IP for the actual connection (closes DNS-rebinding gap); durable job queue (current jobs are in-memory); webhook retry with backoff and HMAC signing; fuzzy dedupe by email+company; auth/rate limits via an API key tier; tests for `route()` and the SSRF guard.
