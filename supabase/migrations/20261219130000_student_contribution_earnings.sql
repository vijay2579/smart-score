-- Student-facing earnings summary for question-paper uploads.
-- Returns only the caller's own contributions (SECURITY DEFINER + auth.uid()).

CREATE OR REPLACE FUNCTION public.get_my_paper_contribution_earnings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_credits_per_paper int;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(s.credits_per_paper, 1) INTO v_credits_per_paper
  FROM public.paper_contribution_settings s WHERE s.id = 1;
  v_credits_per_paper := COALESCE(v_credits_per_paper, 1);

  SELECT jsonb_build_object(
    'total_earned', COALESCE(SUM(c.credits_awarded) FILTER (WHERE c.status = 'accepted'), 0),
    'total_uploads', COUNT(*),
    'accepted_count', COUNT(*) FILTER (WHERE c.status = 'accepted'),
    'pending_count', COUNT(*) FILTER (WHERE c.status = 'pending'),
    'duplicate_count', COUNT(*) FILTER (WHERE c.status = 'duplicate'),
    'rejected_count', COUNT(*) FILTER (WHERE c.status = 'rejected'),
    'failed_count', COUNT(*) FILTER (WHERE c.status = 'failed'),
    'potential_pending', COUNT(*) FILTER (WHERE c.status = 'pending') * v_credits_per_paper,
    'credits_per_paper', v_credits_per_paper,
    'items', COALESCE((
      SELECT jsonb_agg(x.item ORDER BY x.ord DESC)
      FROM (
        SELECT jsonb_build_object(
          'id', c.id,
          'status', c.status,
          'credits_awarded', COALESCE(c.credits_awarded, 0),
          'subject_name', COALESCE(sa.full_name, c.custom_subject_name, 'Unknown subject'),
          'subject_code', sa.code,
          'custom_subject', c.subject_alias_id IS NULL,
          'semester', c.semester,
          'year', c.year,
          'session', c.session,
          'exam_variant', c.exam_variant,
          'file_name', c.file_name,
          'failure_detail', c.failure_detail,
          'created_at', c.created_at,
          'reviewed_at', c.reviewed_at
        ) AS item,
        c.created_at AS ord
        FROM public.student_paper_contribution c
        LEFT JOIN public.subject_alias sa ON sa.id = c.subject_alias_id
        WHERE c.uploader_id = v_uid
        ORDER BY c.created_at DESC
        LIMIT 50
      ) x
    ), '[]'::jsonb)
  ) INTO v_result
  FROM public.student_paper_contribution c
  WHERE c.uploader_id = v_uid;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_paper_contribution_earnings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_paper_contribution_earnings() TO authenticated;

NOTIFY pgrst, 'reload schema';
