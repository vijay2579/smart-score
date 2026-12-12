CREATE OR REPLACE FUNCTION public.get_student_custom_contribution_papers(
  p_branch_id UUID,
  p_scheme_id UUID,
  p_semester SMALLINT,
  p_custom_subject_name TEXT
)
RETURNS TABLE (id UUID, year SMALLINT, session TEXT, exam_variant TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT contribution.id, contribution.year, contribution.session, contribution.exam_variant
  FROM public.student_paper_contribution contribution
  WHERE auth.uid() IS NOT NULL
	AND contribution.status = 'accepted'
	AND contribution.subject_alias_id IS NULL
	AND contribution.branch_id = p_branch_id
	AND contribution.scheme_id = p_scheme_id
	AND contribution.semester = p_semester
	AND lower(trim(contribution.custom_subject_name)) = lower(trim(p_custom_subject_name))
  ORDER BY contribution.year DESC, contribution.session;
$$;

REVOKE ALL ON FUNCTION public.get_student_custom_contribution_papers(UUID, UUID, SMALLINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_custom_contribution_papers(UUID, UUID, SMALLINT, TEXT) TO authenticated;
