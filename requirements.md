# Smart Score — Manus test copy

## Product and current change

Maintain the separate Smart Score React frontend test copy and existing visual design. Add semantic syllabus search using the existing Gemini 768-dimensional question embeddings and pgvector, alongside lexical retrieval, so equivalent syllabus wording can return relevant questions. Explicitly support “Data Link Layer” / “DLL” within a networking subject, without assuming DLL always means that in other subjects.

Keep the question-bank scope tied to the authorized subject and university, preserve the current maximum of 40 distinct questions and 8 per module, and keep existing authentication, credits, report-generation validation and retention behavior. Semantic-only candidates must be accepted without requiring a keyword overlap. Preserve lexical retrieval when embedding generation is unavailable, and label the fallback rather than claiming semantic search succeeded.

## Evaluation

Compare before and after on one completed paper for a subject with at least six unique completed paper PDFs. Treat six as total papers including the target. Hold out the latest paper entirely; count distinct older paper appearances rather than lifetime occurrence counts. Keep the same query, corpus, paper cutoff, result limit and match criteria for both arms. Report question hits, marks attached to matching paper questions, actual shortlist size and relevant retrieval examples; do not claim a student's exam score or general predictive accuracy from one paper.

The previous-paper top-40 predictor and syllabus-search retrieval are separate paths. Evaluate and report them separately; do not change the predictor or its match threshold merely to manufacture an improvement. Use real stored data, not fabricated exam papers or embeddings. Any missing query-embedding credential or unavailable runtime must be disclosed, and a prototype/ablation is not a completed production before-and-after test.

## Safety boundaries

- The test copy and all read-only database inspection target only Supabase `oxzejyvnegziudlolxow`.
- Never connect to former live Supabase `mbayhttlfcjixhkbmpoc`.
- Do not apply migrations, deploy functions, change database settings, create reports, consume search credits, modify user/paper data, or invoke database-writing application flows during implementation or testing.
- A new pgvector retrieval RPC may be supplied as an **unapplied migration file**. It is not permission to execute the file. Leave the original schema and migrations unchanged.
- Preserve original GitHub checkouts and branches. Work in this Manus copy; no GitHub push, AWS/Amplify changes, custom-domain changes or live publication.
- Do not store keys, access tokens or service-role credentials in source files, artifacts or Git. Use protected runtime input for a Gemini query-embedding key when a live embedding comparison requires it.
- Keep imported login and existing access controls unchanged.

## Verification and delivery

Add persistent focused tests for query-vector validation, subject-scoped acronym handling, semantic-only candidate admission, deterministic hybrid ranking, duplicate handling and lexical fallback. Check the frontend build and backend syntax/type checking where supported. Explain the implementation's local/unapplied status and any unverified runtime behavior. Save a comparison report with the real baseline, the evaluated after arm if available, and remaining activation requirements. Do not publish over smart-score.in.
