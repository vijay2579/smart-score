-- Remove the CSBS (Computer Science & Business Systems) and CSD
-- (Computer Science & Design) B.E. branches. Removed only if nothing
-- (subject, membership, student) references them.
WITH be AS (
  SELECT p.id AS program_id
  FROM public.program p
  JOIN public.university u ON u.id = p.university_id
  WHERE u.name ILIKE '%Visvesvaraya Technological%' AND p.code = 'BE'
)
DELETE FROM public.branch b
WHERE b.program_id IN (SELECT program_id FROM be)
  AND b.code IN ('CSBS', 'CSD')
  AND NOT EXISTS (SELECT 1 FROM public.subject s WHERE s.branch_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM public.subject_branch sb WHERE sb.branch_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM public.app_user au WHERE au.branch_id = b.id);
