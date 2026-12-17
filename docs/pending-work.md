# Pending work (v2-common-subjects, staging only)

Not committed, pushed or deployed to production. Only staging (`oxzejyvnegziudlolxow`) has been changed.

## To do
1. **Revoke the Supabase token** `sbp_fc35...7818` (Dashboard > Account settings > Access tokens). It is not needed any more.
2. **Deploy the frontend** (profile page: one Name field, no University/Program; iPhone fixes) from the Manus project or your hosting.
3. **Catalog extras (optional):** add category, credits and semester-per-branch for the 211 vtu_course rows from the parsed scheme PDFs. Needs ~211 rows pasted and a checksum check.
4. **Update catalog when VTU publishes** the 2025 scheme PDFs for 5th-8th semester (only 1st-4th exist for most branches now).
5. **Production:** port the migrations and the two edge functions (handle-paper-upload v4, admin-import-papers v3) to production when you approve.
6. **Git:** decide whether to commit/push the branch (never touched `main`).
7. **Stash@{0}** ("mobile local changes before v2-common-subjects"): apply or drop.
8. **Test harness** (`harness.html`, `vite.harness.config.mjs`, `src/__harness__/`): delete or keep for re-testing. Re-run with `python3 scripts/ios-profile-check.py` (vite harness must be running on port 5199).
9. **Real iPhone check** of the profile page (tests used the Safari engine on a computer; keyboard was simulated).
10. **Lint (optional):** 3 pre-existing errors in SearchableSelect.jsx and 2 in DetailsPage.jsx (not caused by recent changes).
11. **Minor UI:** long committed values in select fields truncate under the clear (x) button.

## Done
- vtu_course catalog: 211 verified common courses, 11 branches, tolerant lookups (OCR/suffix/family).
- Shared normalizer `vtu-normalize.ts` covering all semester/code/scheme/title spellings (tests pass).
- Edge functions deployed to staging: handle-paper-upload (v4), admin-import-papers (v3).
- iPhone fixes for the profile page (keyboard-aware dropdowns, 16px inputs, 44px taps).
- Single Name field; University (VTU) and Program (B.E.) hardcoded in staging DB defaults.
