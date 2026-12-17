# Student paper contribution: always store file, admin can view/delete

Staging (oxzejyvnegziudlolxow) now has the 4 contribution migrations (2026121222*) applied
via Management API (POST /v1/projects/{ref}/database/query with SUPABASE_ACCESS_TOKEN).
New migration 20261220070000_contribution_admin_delete.sql applied to staging:
 - storage.objects DELETE policy for admins on bucket student-paper-contributions
 - RPC admin_delete_student_paper_contribution(p_id uuid) -> jsonb {deleted, storage_path}

Function supabase/functions/contribute-question-paper/index.ts (currently v: deployed old code):
 - plan: storeFile() right after hash/previous checks (upsert true), storagePath var;
   recordFailure(..., storagePath); duplicate paths pass p_storage_path and call
   attachFileToContribution() (RPC sets storage_path NULL on duplicate); remove old
   late upload block (lines ~495-504); finalize duplicate branch keeps file; catch keeps file.
 - NOTE: python string patch failed because file mixes tabs/spaces -> use apply_patch with exact text.
Admin UI: src/pages/admin/AdminPaperContributionsPage.jsx (download for any storage_path,
 add Delete w/ ConfirmDialog), endpoint src/store/contentApi/endpoints/contributions.js
 (add deletePaperContribution mutation: storage.remove + rpc), export in index.js.
Deploy with token: SUPABASE_ACCESS_TOKEN=sbp_fc35... (user says valid 7 days; revoke later).

## Status (done, not committed)
- Function patched (tabs-safe script /tmp/patch_cqp.py): storeFile() before duplicate checks,
  recordFailure keeps path, duplicate branch attachFileToContribution(), no file deletion.
- RPC admin_delete_student_paper_contribution now also deletes storage.objects row (applied to staging).
- Admin page: Download PDF for any row with storage_path, Delete button + ConfirmDialog.
- RTK: useDeletePaperContributionMutation.
- Build + eslint OK. NOT deployed / committed. Needs deploy of contribute-question-paper to staging.
