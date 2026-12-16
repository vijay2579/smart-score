# smart-score v2 — staging handoff

## Projects
| | Live (untouched) | Staging (new) |
|---|---|---|
| Supabase ref | mbayhttlfcjixhkbmpoc | oxzejyvnegziudlolxow ("staging", ap-southeast-1) |
| Status | live, read-only use only | schema + seed applied, 12 functions deployed |

An earlier test project (czfckkoqhhlenzgshwkw) was abandoned because its organisation is
restricted (`exceed_egress_quota`).

## What is deployed on staging
- Tables from `supabase/schema/01_schema.sql` + `02_permissions.sql` (structure only, no data)
- `migrations/20261218000000_v2_common_subjects_media_dedupe.sql` — `subject_branch`, `subject_alias.code`,
  perceptual-hash media matching, `process_question_paper` v2, `admin_merge_subjects`
- `migrations/20261218000100_v2_seed_base_data.sql` — VTU / BE / 9 branches / 2022 + 2025 schemes
- `migrations/20261218000200_v2_subject_options_rpcs.sql` — `get_subject_options`, `get_subject_semester_options`
- Edge functions: handle-paper-upload, parse-question-paper, admin-import-papers, retry-paper-processing,
  compare-question-paper, contribute-question-paper, syllabus-search, get-payment-query-attachment-url,
  upload-payment-query-attachment, fetch-vtu-result, generate-model-papers, prediction-retrospective-report
- NOT deployed: Razorpay functions (create-payment-order, create-credit-order, verify-payment,
  verify-credit-payment, razorpay-webhook) — waiting for keys

## Deploying functions from your machine
```
supabase link --project-ref oxzejyvnegziudlolxow
supabase functions deploy <name> --project-ref oxzejyvnegziudlolxow
# or all: bash deploy_functions.sh (update PAT/ref inside)
```
Database migrations: `python3 apply_sql.py <file.sql>` (uses `/home/ubuntu/.secrets/sb_pat_staging.env`).

## Secrets still needed
- `GEMINI_API_KEY` on the staging project (`supabase secrets set GEMINI_API_KEY=... --project-ref ...`)
- Razorpay keys later

## Upload layout (v2)
`VTU/BE/<scheme>/<BRANCH>/<N>th_SEM/<CODE>/<file>.pdf` e.g.
`VTU/BE/2022 Scheme/CSE/3th_SEM/BCS302/scheme-2022-2025-DEC.pdf`, with `-SUPPLEMENTARY` / `-MAKEUP`
suffixes. Admin UI: /admin/import-papers (drag PDFs, review, import).

## Auth on staging
Email confirmation disabled (autoconfirm) so test signups work; Google sign-in needs an OAuth client.
Site URL set to https://staging.smart-score.in.
