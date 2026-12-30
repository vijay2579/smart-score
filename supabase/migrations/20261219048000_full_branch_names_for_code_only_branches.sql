-- Show full names for branches that currently only carry their short code as
-- the name. Codes are unchanged (paper matching and subject_branch use codes).
-- Official VTU titles: vtu.ac.in/b-e-scheme-syllabus.
-- Davangere college branches (BT, CHEM, CSBS, CSD, EIE, RAI, TXT) already have
-- full names. Idempotent: only rows whose name still equals the code are updated.
UPDATE public.branch b
SET name = v.name, updated_at = now()
FROM (VALUES
  ('AI & DS', 'Artificial Intelligence & Data Science'),
  ('AI & ML', 'Artificial Intelligence & Machine Learning'),
  ('DS',      'Data Science'),
  ('EC',      'Electronics & Communication Engineering'),
  ('TE',      'Telecommunication Engineering')
) AS v(code, name)
WHERE b.code = v.code
  AND b.name = b.code;
