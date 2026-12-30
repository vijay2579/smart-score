-- Align VTU B.E. branch names with the official programme titles listed on
-- vtu.ac.in/b-e-scheme-syllabus (2021/2022/2025 scheme tables), and add the
-- official programmes that were still missing.
-- Codes are unchanged: handle-paper-upload's vtu_resolve_branches matches
-- branches by code (letters only), not by name.

WITH be AS (
  SELECT p.id AS program_id
  FROM public.program p
  JOIN public.university u ON u.id = p.university_id
  WHERE u.name ILIKE '%Visvesvaraya Technological%' AND p.code = 'BE'
)
UPDATE public.branch b
SET name = v.official, updated_at = now()
FROM (VALUES
  ('DS',     'Data Science'),
  ('TE',     'Telecommunication Engineering'),
  ('EC',     'Electronics & Communication Engineering'),
  ('AI & DS','Artificial Intelligence & Data Science'),
  ('AI & ML','Artificial Intelligence & Machine Learning'),
  ('CSIO',   'Computer Science & Engineering (IoT)'),
  ('MLE',    'Medical Electronics Engineering'),
  ('MECHAT', 'Mechatronics'),
  ('AROB',   'Automation and Robotics'),
  ('CSBS',   'Computer Science & Business System')
) AS v(code, official)
WHERE b.program_id IN (SELECT program_id FROM be)
  AND b.code = v.code
  AND b.name <> v.official;

INSERT INTO public.branch (program_id, name, code, is_common, is_active)
SELECT p.id, v.name, v.code, false, true
FROM public.program p
JOIN public.university u ON u.id = p.university_id
CROSS JOIN (VALUES
  ('Biomedical Engineering',                                                          'BMED'),
  ('Computer Science & Engineering (IoT & Cyber Security including Block Chain Technology)', 'CSEB'),
  ('Industrial IoT',                                                                  'IIOT'),
  ('Electronics Engineering (VLSI Design and Technology)',                            'VLSI'),
  ('Electronics Communication (Advanced Communication Technology)',                   'EACT')
) AS v(name, code)
WHERE u.name ILIKE '%Visvesvaraya Technological%'
  AND p.code = 'BE'
  AND NOT EXISTS (
    SELECT 1 FROM public.branch b
    WHERE b.program_id = p.id AND (b.code = v.code OR lower(b.name) = lower(v.name))
  );
