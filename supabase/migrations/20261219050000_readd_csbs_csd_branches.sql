-- Re-add CSBS (Computer Science & Business Systems) and CSD (Computer
-- Science & Design) B.E. branches, removed by 20261219049000. Idempotent.
INSERT INTO public.branch (program_id, name, code, is_common, is_active)
SELECT p.id, v.name, v.code, false, true
FROM public.program p
JOIN public.university u ON u.id = p.university_id
CROSS JOIN (VALUES
  ('Computer Science & Business Systems', 'CSBS'),
  ('Computer Science & Design',           'CSD')
) AS v(name, code)
WHERE u.name ILIKE '%Visvesvaraya Technological%'
  AND p.code = 'BE'
  AND NOT EXISTS (
    SELECT 1 FROM public.branch b
    WHERE b.program_id = p.id
      AND (b.code = v.code OR lower(b.name) = lower(v.name))
  );
