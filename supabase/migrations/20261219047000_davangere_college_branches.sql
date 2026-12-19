-- Add the B.E. branches offered by engineering colleges in Davangere that are
-- not yet in the VTU B.E. branch list. Source: KCET 2025 seat matrix (KEA) for
-- UBDT College of Engineering, GM Institute of Technology and Jain Institute of
-- Technology, and BIET's published B.E. course list (BIET also offers Civil,
-- CSE, ISE, AI & ML, Data Science, ECE, EEE and Mechanical, which already exist).
-- Names follow the official VTU titles (vtu.ac.in/b-e-scheme-syllabus).
-- Additive and idempotent: inserts only when neither code nor name exists.
INSERT INTO public.branch (program_id, name, code, is_common, is_active)
SELECT p.id, v.name, v.code, false, true
FROM public.program p
JOIN public.university u ON u.id = p.university_id
CROSS JOIN (VALUES
  ('Biotechnology',                            'BT'),
  ('Chemical Engineering',                     'CHEM'),
  ('Computer Science & Business Systems',      'CSBS'),
  ('Computer Science & Design',                'CSD'),
  ('Electronics & Instrumentation Engineering','EIE'),
  ('Robotics & Artificial Intelligence',       'RAI'),
  ('Textile Technology',                       'TXT')
) AS v(name, code)
WHERE u.name ILIKE '%Visvesvaraya Technological%'
  AND p.code = 'BE'
  AND NOT EXISTS (
    SELECT 1 FROM public.branch b
    WHERE b.program_id = p.id
      AND (b.code = v.code OR lower(b.name) = lower(v.name))
  );
