-- Admin can delete a student contribution (and its stored PDF).
-- The RPC removes the stored PDF and then the row (one call from the
-- admin page). The DELETE policy below additionally allows storage.remove()
-- from the admin client.
DROP POLICY IF EXISTS "admin_delete_student_paper_contribution_files" ON storage.objects;
CREATE POLICY "admin_delete_student_paper_contribution_files"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'student-paper-contributions' AND public.is_admin_user());

CREATE OR REPLACE FUNCTION public.admin_delete_student_paper_contribution(p_id UUID)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_path TEXT;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can delete contributions.';
  END IF;

  SELECT storage_path INTO v_path FROM public.student_paper_contribution WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contribution not found.';
  END IF;

  -- Remove the stored PDF too (the row is deleted last so a failure
  -- leaves the contribution intact and retryable).
  IF v_path IS NOT NULL THEN
    DELETE FROM storage.objects WHERE bucket_id = 'student-paper-contributions' AND name = v_path;
  END IF;

  DELETE FROM public.student_paper_contribution WHERE id = p_id;
  RETURN jsonb_build_object('deleted', true, 'storage_path', v_path);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_delete_student_paper_contribution(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_student_paper_contribution(UUID) TO authenticated;
