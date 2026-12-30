# Smart Score — Manus test architecture

## Existing product and source provenance

The frontend remains the React 19 / React Router / Redux / Vite application imported from GitHub main, recorded in IMPORT_SOURCE.json. Preserve the UI. The original GitHub checkouts, AWS/Amplify deployment and Supabase projects are not modified.

For semantic syllabus search, use the deployed staging `syllabus-search` version 10 source retrieved read-only on 2026-12-30 as the exact baseline, not the older manual reference snapshot in src/z-important-dont-touch-manual-changes-only. Store its server implementation under supabase/functions in this Manus copy and record source metadata separately. Existing shared AI-settings/model-selection helpers are retained from the deployed function bundle.

## Backend boundaries and semantic search

No Manus database is enabled. Supabase `oxzejyvnegziudlolxow` is the only allowed database. All database checks are SELECT-only. Existing question embeddings are Gemini `gemini-embedding-001`, vector(768), already indexed for cosine distance. Do not regenerate the corpus or change ingestion/dedup logic.

A small shared semantic-retrieval module creates bounded query embeddings with the same model and dimensionality, validates finite nonzero vectors, and retrieves candidates through a new subject/university-scoped pgvector RPC. The new RPC is delivered in an unapplied migration, SECURITY INVOKER, callable only by the existing server service-role path. It never updates data. The Edge Function authenticates and authorizes the subject before any semantic lookup.

Hybrid retrieval unions lexical and semantic candidates by question ID, preserves existing lexical relevance as the primary score, and uses bounded cosine relevance to admit and rank semantic-only candidates. The initial cosine threshold of 0.70 is not yet calibrated against independent relevance labels. Distinct-question grouping, module caps and existing module top-up rules remain fixed to isolate this change in the comparison. The existing top-up can include questions from other modules and must not be mistaken for semantic retrieval evidence. Failures produce an explicit lexical-only fallback, not a hidden claim of semantic success. Search provenance is returned in the response and saved in the existing ai_report JSON (no schema change).

Networking-only acronym expansion is a small deterministic guard for “DLL” versus “Data Link Layer”; generic semantic matches are based on query embeddings, not a growing synonym dictionary. Query embeddings are generated server-side; no model credentials or corpus vectors are exposed to the browser.

## Retrospective evaluation

The existing prediction-retrospective-report flow is separate and unchanged. Its SQL uses prior appearances, repeat ranks and direct/normalized/0.93 cosine question matches. Do not reuse broad topic matches as exact-question hits. Local evaluation freezes one subject's distinct completed papers and one target, recomputes older-paper counts, and records query-input provenance. A Gemini key is needed for a real syllabus-query embedding test. A test using stored question vectors as proxies must be labeled as an ablation, not as a production semantic-syllabus result.

On 2026-12-30, the real controlled retrieval test completed for BCS302 (2022 scheme), holding out June 2026 from eight hash-distinct papers. Seven older papers supplied 115 canonical candidate questions. Both arms used the same manually frozen syllabus-only terms and actual deployed domain selection code, with prior-only frequencies. Five real Gemini query vectors were generated with the protected runtime key and used against an in-memory pgvector database containing the frozen staging vectors. Keyword retrieval admitted 99 candidates; hybrid retrieval admitted 100, including one semantic-only I/O question. Both selected exactly the same 40 question IDs, eight per module, with zero target hits and zero matched marks out of 200 listed marks. The complete older bank contained one target hit worth 10 marks. This is a retrieval-stage comparison, not an end-to-end paid report run; the separate predictor's existing SQL baseline remains zero out of 200 and its code is unchanged.

## Hosting and delivery

Keep the frontend build and current routes unchanged. Do not deploy the new RPC/Edge Function or publish this draft. The original hosting/proxy design notes were aspirational: the currently restored folder must be checked before assuming that a proxy or Node server exists. Keep secrets in protected runtime variables only. A saved local draft is not a live feature and is not in Version history until explicitly checkpointed.
