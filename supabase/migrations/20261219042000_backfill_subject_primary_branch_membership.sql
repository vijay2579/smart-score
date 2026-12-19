-- Every active subject must be visible to students of its own primary branch.
-- Some subjects created before subject_branch was introduced have no row for
-- subject.branch_id, which hides them from get_subject_options /
-- get_subject_semester_options and blocks student contributions in that branch.
-- Additive and idempotent: existing rows are left untouched.
INSERT INTO public.subject_branch (subject_id, branch_id, source)
SELECT s.id, s.branch_id, 'primary_backfill'
FROM public.subject s
WHERE s.branch_id IS NOT NULL
  AND s.is_active = true
  AND NOT EXISTS (
    SELECT 1 FROM public.subject_branch sb
    WHERE sb.subject_id = s.id AND sb.branch_id = s.branch_id
  )
ON CONFLICT (subject_id, branch_id) DO NOTHING;
