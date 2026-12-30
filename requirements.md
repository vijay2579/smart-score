# Smart Score — Manus test copy

## Product and current change

Maintain the separate Smart Score React frontend test copy and the existing visual design. The syllabus-search feature uses the existing Gemini 768-dimensional question embeddings and pgvector alongside lexical retrieval, so equivalent syllabus wording can return relevant questions. Explicitly support “Data Link Layer” / “DLL” within a networking subject without assuming DLL always means that in other subjects.

The student entry point is the Overview at `/` and `/dashboard`; a student must not be forced through the sign-in page or profile-completion form to browse. Treat the catalog as VTU B.E. only, and let visitors choose a VTU branch, semester, and subject. The public browse surface is limited to catalog labels and scheme metadata. It must not return question text, answers, paid-content status, paper URLs/PDFs, user data, or write capabilities.

Keep user-specific, paid, AI-report, payment/credit, bookmark, contribution, result-lookup, and admin actions behind their existing authentication/authorization checks. Public browsing must not create Supabase anonymous users or profiles. `/signin` must not be the student landing route; preserve a separate administrator sign-in route for admin access.

The public dashboard must scroll vertically on mobile and desktop even while the protected application shell keeps its own scroll lock. Use a compact, responsive catalog workspace with clear branch, semester, and scheme controls, a reachable subject list, and useful loading, empty, search-reset, and retry states. Populate it from existing staging catalog metadata, never synthetic subjects or statistics. Keep account sign-in optional and separate from browsing.

WhatsApp sharing uses a strictly validated app link for an existing predicted-question report with no automatic share-token expiry. The owner or an administrator can revoke it; while active, a shared report remains viewable beyond the normal 30-day personal report-history window. The share message contains only a short subject/count preview and the link—never a paper, PDF, answer payload, arbitrary URL, or file attachment. Recipients open a limited in-app preview; full report viewing follows the existing sign-in behavior. The current share RPC exposes predicted questions only, not stored model answers; do not invent or broaden answer access without a separately approved, entitlement-safe contract.

Public catalog reads must use a narrow server-side endpoint with a fixed VTU/BE scope and a whitelist response. Never expose the service-role key or query private tables directly from the browser. Do not expand this first public-browse scope to question or PDF delivery; that would require separate authorization and server-side entitlement enforcement.

Keep the question-bank scope tied to the authorized subject and university, preserve the current maximum of 40 distinct questions and 8 per module, and keep semantic search's existing authentication, credits, report-generation validation, and retention behavior. Semantic-only candidates must be accepted without keyword overlap. Preserve lexical retrieval when embedding generation is unavailable, and label the fallback rather than claiming semantic search succeeded.

## Evaluation

Compare before and after on one completed paper for a subject with at least six unique completed paper PDFs. Treat six as total papers including the target. Hold out the latest paper entirely; count distinct older paper appearances rather than lifetime occurrence counts. Keep the same query, corpus, paper cutoff, result limit, and match criteria for both arms. Report question hits, marks attached to matching paper questions, actual shortlist size, and relevant retrieval examples; do not claim a student's exam score or general predictive accuracy from one paper.

The previous-paper top-40 predictor and syllabus-search retrieval are separate paths. Evaluate and report them separately; do not change the predictor or its match threshold merely to manufacture an improvement. Use real stored data, not fabricated exam papers or embeddings. Disclose any missing query-embedding credential or unavailable runtime; a prototype/ablation is not a completed production before-and-after test.

## Safety boundaries

- The test copy and all database access target only staging Supabase `oxzejyvnegziudlolxow`. Never connect to former live Supabase `mbayhttlfcjixhkbmpoc`.
- The user authorizes database changes other than paper processing until their explicit go-ahead. Use this permission only for needed fixes. Do not initiate paper uploads, extraction, parsing, reprocessing, ingestion, corpus imports, or corpus migrations; do not copy PDF papers, question-bank rows, extracted questions, or embeddings into staging. Existing catalog metadata can be read without triggering processing. Do not create staging reports, consume search credits, or invoke staging share-token creation during implementation/tests; isolated synthetic fixtures are permitted.
- The permanent-sharing migration is already applied and must not be reapplied. Owners must retain revocation/deletion controls after the normal history window. The prepared pgvector migration remains unapplied because it is not required for the dashboard fix. Deploying the narrow read-only `public-vtu-catalog` endpoint is authorized as a necessary fix for no-login browsing; do not broaden catalog/question RLS or alter Auth settings.
- The current staging catalog/question RLS policies are authenticated-only. Do not work around them with Supabase anonymous Auth: its JWT has the authenticated role, creates Auth rows, and could expose paid question/paper data through existing policies.
- Preserve the feature work based on GitHub main `c4757adf56c176cfcb7e4cef873516465f6a1483`. Merging all completed code changes and pushing original GitHub `vijay2579/smart-score` main is explicitly authorized. Do not push Manus-managed main, switch the project's canonical repository, alter AWS/Amplify/custom-domain settings, or manually publish. The existing GitHub-connected AWS pipeline may build from the authorized main push.
- Do not add or alter `.env` files or store keys, access tokens, or service-role credentials in source files or artifacts. Use protected runtime inputs only.
- The inherited tracked `.env` points to the former project; do not use it for Preview or build output. Supply the staging URL and browser-safe publishable key through protected environment inputs, and fail development/build configuration clearly if the target is not the authorized staging project or the key is server-only.
- Keep administrator authorization and all existing account/paid-content protections intact.
- Share links must use validated report UUIDs and 32-hex tokens, have no automatic expiry, remain revocable by the owner/admin, reject malformed RPC data and already-expired legacy tokens, return only allowlisted preview fields, and never offer PDF or question-paper downloads on the shared route.

## Verification and delivery

Add focused tests for the public-catalog request/response contract, selection-state resets, route behavior, and actual mobile/desktop vertical scrolling. Verify real anonymous catalog reads and response allowlists without processing papers or creating accounts. Keep the semantic and permanent-sharing suites passing; check the frontend build, focused lint, and backend syntax/type checking where supported. Record the staging endpoint activation and distinguish Preview/GitHub delivery from a verified AWS deployment. Do not manually publish over `smart-score.in`.
