-- RPC grant hardening (found during end-to-end review):
-- * finalize_student_paper_contribution is only called by the
--   contribute-question-paper Edge Function with the service role key. It trusts
--   the caller-supplied p_uploader_id, so students must not be able to call it
--   directly (they could otherwise award themselves credits with a fake hash).
-- * admin_merge_subjects is called from the admin UI with the signed-in admin's
--   token; 20261220000000_fix_common_subject_links revoked it from authenticated,
--   which broke merging. The function already checks is_admin_user().
DO $$
DECLARE
  r regprocedure;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = 'finalize_student_paper_contribution'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r);
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) TO authenticated, service_role;
