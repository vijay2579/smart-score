# Smart Score — Manus test architecture

## Existing product and source provenance

The frontend is the React 19 / React Router / Redux / Vite application imported from GitHub main and recorded in `IMPORT_SOURCE.json`. The working branch `feature/no-login-vtu-browsing` is based on GitHub main commit `c4757adf56c176cfcb7e4cef873516465f6a1483`; it preserves the local semantic-syllabus draft as its baseline. Original GitHub checkouts, AWS/Amplify deployment, and Supabase projects remain unmodified.

For semantic syllabus search, use the deployed staging `syllabus-search` version 10 source retrieved read-only on 2026-12-30 as the exact baseline, not the older manual reference snapshot in `src/z-important-dont-touch-manual-changes-only`. Store its server implementation under `supabase/functions` in this Manus copy and record source metadata separately. Existing shared AI-settings/model-selection helpers are retained from the deployed function bundle.

## No-login VTU catalog architecture

The public student entry is the Overview (`/` and `/dashboard`), with a local browse selection for the fixed VTU B.E. university/program, branch, semester, and subject. It is a catalog-only surface, not a question-paper reader. Keep administrator sign-in on its own route and keep admin, paid, user-bound, report, payment, credit, result, bookmark, and write routes protected.

Direct administrator sign-in defaults to the existing guarded `/admin/users` page; optional account sign-in defaults to Overview. A validated `next` path takes precedence for both. Catalog responses cap row counts, identifier and label lengths, scheme arrays, and the serialized response at 128 KiB of UTF-8. An oversized response becomes a generic unavailable error, not a partially exposed record.

Staging currently has authenticated-only SELECT policies on the relevant catalog/question tables. Plain browser `anon` queries return no catalog data. Supabase anonymous Auth is not used: it creates `auth.users` records and receives the `authenticated` role, whose existing policies can read paid question/paper rows. Instead, the branch may add a read-only `public-vtu-catalog` Edge Function that uses the server-only service-role key to validate the fixed VTU B.E. scope and return only active branch names/codes, semester numbers, and subject names/codes/scheme labels. It must not return questions, answers, paper records/URLs, pricing, user data, or mutations. The browser calls only this endpoint with the public anon key; credentials remain server-side.

This Edge Function is source-only in this task. Do not deploy it, alter Supabase policies/settings, or apply a migration. Until deployment of the endpoint is separately authorized, public catalog reads cannot be verified against the current authenticated-only policies; present that limitation rather than falling back to an empty or fabricated catalog. The existing dashboard's question/paper aggregation and all paid content endpoints must not be exposed as public substitutes.

## Backend boundaries and semantic search

No Manus database is enabled. Supabase `oxzejyvnegziudlolxow` is the only allowed database. All database checks are SELECT-only. Existing question embeddings are Gemini `gemini-embedding-001`, vector(768), already indexed for cosine distance. Do not regenerate the corpus or change ingestion/dedup logic.

A small shared semantic-retrieval module creates bounded query embeddings with the same model and dimensionality, validates finite nonzero vectors, and retrieves candidates through a new subject/university-scoped pgvector RPC. The new RPC is delivered in an unapplied migration, SECURITY INVOKER, callable only by the existing server service-role path. It never updates data. The Edge Function authenticates and authorizes the subject before any semantic lookup.

Hybrid retrieval unions lexical and semantic candidates by question ID, preserves existing lexical relevance as the primary score, and uses bounded cosine relevance to admit and rank semantic-only candidates. The initial cosine threshold of 0.70 is not yet calibrated against independent relevance labels. Distinct-question grouping, module caps, and existing module top-up rules remain fixed to isolate this change in the comparison. The existing top-up can include questions from other modules and must not be mistaken for semantic retrieval evidence. Failures produce an explicit lexical-only fallback, not a hidden claim of semantic success. Search provenance is returned in the response and saved in the existing `ai_report` JSON (no schema change).

Networking-only acronym expansion is a small deterministic guard for “DLL” versus “Data Link Layer”; generic semantic matches are based on query embeddings, not a growing synonym dictionary. Query embeddings are generated server-side; no model credentials or corpus vectors are exposed to the browser.

## Retrospective evaluation

The existing prediction-retrospective-report flow is separate and unchanged. Its SQL uses prior appearances, repeat ranks, and direct/normalized/0.93 cosine question matches. Local evaluation freezes one subject's distinct completed papers and one target, recomputes older-paper counts, and records query-input provenance. A Gemini key is needed for a real syllabus-query embedding test. A test using stored question vectors as proxies must be labeled as an ablation, not as a production semantic-syllabus result.

On 2026-12-30, the real controlled retrieval test completed for BCS302 (2022 scheme), holding out June 2026 from eight hash-distinct papers. Seven older papers supplied 115 canonical candidate questions. Both arms used the same manually frozen syllabus-only terms and actual deployed domain selection code, with prior-only frequencies. Five real Gemini query vectors were generated with the protected runtime key and used against an in-memory pgvector database containing the frozen staging vectors. Keyword retrieval admitted 99 candidates; hybrid retrieval admitted 100, including one semantic-only I/O question. Both selected exactly the same 40 question IDs, eight per module, with zero target hits and zero matched marks out of 200 listed marks. The complete older bank contained one target hit worth 10 marks. This is a retrieval-stage comparison, not an end-to-end paid report run; the separate predictor's existing SQL baseline remains zero out of 200 and its code is unchanged.

## Hosting and delivery

Keep changes on the requested local feature branch. Do not deploy the public catalog function, apply any migration, checkpoint to main, push to GitHub, or publish the site. Secrets stay in protected runtime variables only. The public catalog route cannot return real catalog data until its server endpoint is deployed and must surface a clear unavailable state until then. A saved local branch is not a live feature or a Version-history checkpoint.

## Local verification — 30 December 2026

The public catalog/route-policy suite passes 10/10, and the preserved semantic-syllabus suite passes 12/12. The frontend production build, focused new-function TypeScript check, changed-file ESLint excluding the existing Sidebar findings, and `git diff --check` pass. Sidebar still has three baseline lint errors; the broader backend typecheck still has unrelated repository errors. Focused route tests cover the shared routing policy, not a mounted browser or end-to-end OAuth flow.

Preview serves the current branch and its route manifest over HTTP. It is not a deployment, publication, or Version-history checkpoint. The new optional account/admin OAuth callback URLs must be allowed by Supabase before those login callbacks can be relied on; no Auth URL/settings update or login attempt was performed here. Actual no-login catalog requests remain unverified until the source-only Edge Function is separately approved and deployed to staging.
