-- Add every B.E./B.Tech programme VTU offers (2021, 2022 and 2025 schemes,
-- see vtu.ac.in/b-e-scheme-syllabus) to the VTU Bachelor of Engineering
-- programme so students of any branch can sign up and find their papers.
-- Additive and idempotent: existing branches are left untouched; a branch is
-- only inserted when neither its code nor its name already exists.
INSERT INTO public.branch (program_id, name, code, is_common, is_active)
SELECT p.id, v.name, v.code, false, true
FROM public.program p
JOIN public.university u ON u.id = p.university_id
CROSS JOIN (VALUES
  ('Aeronautical Engineering',                      'AERO'),
  ('Aerospace Engineering',                         'AS'),
  ('Agricultural Engineering',                      'AGRI'),
  ('Automation & Robotics',                         'AROB'),
  ('Automobile Engineering',                        'AUTO'),
  ('Biotechnology',                                 'BT'),
  ('Chemical Engineering',                          'CHEM'),
  ('Civil & Infrastructure Engineering',            'CIE'),
  ('Computer & Communication Engineering',          'CCE'),
  ('Computer Engineering',                          'COMP'),
  ('Computer Science & Business Systems',           'CSBS'),
  ('Computer Science & Design',                     'CSD'),
  ('Computer Science & Engineering (Artificial Intelligence)',              'CSAI'),
  ('Computer Science & Engineering (Artificial Intelligence & Machine Learning)', 'CSCM'),
  ('Computer Science & Engineering (Cyber Security)',                      'CSCY'),
  ('Computer Science & Engineering (Data Science)',                        'CSDS'),
  ('Computer Science & Engineering (Internet of Things)',                  'CSIO'),
  ('Ceramics & Cement Technology',                  'CCT'),
  ('Construction Technology & Management',          'CTM'),
  ('Electronics & Computer Engineering',            'ENC'),
  ('Electronics & Instrumentation Engineering',     'EIE'),
  ('Electronics & Telecommunication Engineering',   'ETC'),
  ('Energy Engineering',                            'ENER'),
  ('Environmental Engineering',                     'ENVI'),
  ('Industrial & Production Engineering',           'IPE'),
  ('Industrial Engineering & Management',           'IEM'),
  ('Manufacturing Science & Engineering',           'MSE'),
  ('Marine Engineering',                            'MRNE'),
  ('Mechanical & Smart Manufacturing',              'MSM'),
  ('Mechatronics Engineering',                      'MECHAT'),
  ('Medical Electronics',                           'MLE'),
  ('Mining Engineering',                            'MIN'),
  ('Petrochem Engineering',                         'PCHEM'),
  ('Polymer Science & Technology',                  'PST'),
  ('Robotics & Artificial Intelligence',            'RAI'),
  ('Robotics & Automation',                         'RAUT'),
  ('Silk Technology',                               'SILK'),
  ('Smart Agritech',                                'SAGT'),
  ('Textile Technology',                            'TXT')
) AS v(name, code)
WHERE u.name ILIKE '%Visvesvaraya Technological%'
  AND p.code = 'BE'
  AND NOT EXISTS (
    SELECT 1 FROM public.branch b
    WHERE b.program_id = p.id
      AND (b.code = v.code OR lower(b.name) = lower(v.name))
  );
