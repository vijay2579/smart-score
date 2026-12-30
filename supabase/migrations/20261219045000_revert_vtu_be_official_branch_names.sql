-- Reverts 20261219044000_vtu_be_official_branch_names: restores the previous
-- (short) branch names and removes the five branches that migration added.
WITH be AS (
  SELECT p.id AS program_id
  FROM public.program p
  JOIN public.university u ON u.id = p.university_id
  WHERE u.name ILIKE '%Visvesvaraya Technological%' AND p.code = 'BE'
)
UPDATE public.branch b
SET name = v.previous, updated_at = now()
FROM (VALUES
  ('DS',     'DS'),
  ('TE',     'TE'),
  ('EC',     'EC'),
  ('AI & DS','AI & DS'),
  ('AI & ML','AI & ML'),
  ('CSIO',   'Computer Science & Engineering (Internet of Things)'),
  ('MLE',    'Medical Electronics'),
  ('MECHAT', 'Mechatronics Engineering'),
  ('AROB',   'Automation & Robotics'),
  ('CSBS',   'Computer Science & Business Systems')
) AS v(code, previous)
WHERE b.program_id IN (SELECT program_id FROM be)
  AND b.code = v.code
  AND b.name <> v.previous;

DELETE FROM public.branch b
WHERE b.code IN ('BMED', 'CSEB', 'IIOT', 'VLSI', 'EACT')
  AND NOT EXISTS (SELECT 1 FROM public.subject s WHERE s.branch_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM public.subject_branch sb WHERE sb.branch_id = b.id)
  AND NOT EXISTS (SELECT 1 FROM public.app_user au WHERE au.branch_id = b.id);
