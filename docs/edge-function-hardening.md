# Edge-function hardening (PDF processing)

Functions reviewed: handle-paper-upload, parse-question-paper, admin-import-papers,
retry-paper-processing, compare-question-paper, contribute-question-paper,
generate-model-papers, upload-payment-query-attachment, _shared/paper-metadata.ts.

## What was tightened
- Authorization: handle-paper-upload and parse-question-paper only accept the
  service-role caller (constant-time compare); retry-paper-processing only
  re-queues papers in `failed`; compare-question-paper reports are scoped to
  the caller's own reports (previously any user could read a report by UUID).
- PDF intake: MIME/extension, `%PDF-` magic bytes, size caps (25-50 MiB),
  page caps (40-200), UUID/path/traversal checks, bounded JSON bodies.
- AI calls: AbortController timeouts (45-120 s), max 1-3 retries with backoff,
  output-token limits, response-size caps, no partial JSON accepted.
- Numbers/text from PDFs/LLM: finite/range checked; invalid questions skipped.
- Status: failures only move `pending`/`processing` rows to `failed` with a
  clear `processing_error`; completed rows are never overwritten.
- Duplicates: file hash computed once, preflight before insert, no overwrite.
- Errors/logs: no raw stack traces or API bodies; secrets/JWTs redacted.

## Known remaining risks (need migrations or a separate worker)
1. generate-model-papers: concurrent runs can overlap (needs atomic DB claim).
2. PDF parsing is synchronous in-process; a malicious PDF can still use CPU.
3. Global hash dedupe across function instances is not atomic (needs a global
   unique index / dedupe RPC).
4. Hard worker kill / DB outage can leave a paper in `processing` until the
   10-minute stale-claim lease reclaims it.
5. Student contributions can stay `pending` without an automatic recovery.
