-- v2 seed: minimal reference data (NO user/paper data).
-- Idempotent: safe to re-run. Mirrors the naming used on the live app.

INSERT INTO university (name, short_name, state, country)
SELECT 'Visvesvaraya Technological University', 'VTU', 'Karnataka', 'India'
WHERE NOT EXISTS (SELECT 1 FROM university WHERE short_name = 'VTU');

INSERT INTO program (university_id, name, code, duration_years, level, is_active)
SELECT u.id, 'Bachelor of Engineering', 'BE', 4, 'UG', true
FROM university u
WHERE u.short_name = 'VTU'
  AND NOT EXISTS (SELECT 1 FROM program p WHERE p.university_id = u.id AND p.code = 'BE');

INSERT INTO branch (program_id, name, code, is_common, is_active)
SELECT p.id, v.name, v.code, v.is_common, true
FROM program p
JOIN university u ON u.id = p.university_id AND u.short_name = 'VTU'
CROSS JOIN (VALUES
    ('AI & DS', 'AI & DS', false),
    ('AI & ML', 'AI & ML', false),
    ('CIVIL', 'Civil Engineering', false),
    ('COMMON', 'Common (1st Year)', true),
    ('CSE', 'Computer Science & Engineering', false),
    ('EC', 'EC', false),
    ('EEE', 'Electrical & Electronics Engineering', false),
    ('ISE', 'Information Science & Engineering', false),
    ('MECH', 'Mechanical Engineering', false)
) AS v(code, name, is_common)
WHERE p.code = 'BE'
  AND NOT EXISTS (SELECT 1 FROM branch b WHERE b.program_id = p.id AND b.code = v.code);

INSERT INTO scheme (university_id, program_id, name, year_start, year_end, is_active)
SELECT p.university_id, p.id, v.name, v.ys, v.ye, v.active
FROM program p
JOIN university u ON u.id = p.university_id AND u.short_name = 'VTU'
CROSS JOIN (VALUES
    ('2021 Scheme', 2021::smallint, 2021::smallint, false),
    ('2022 Scheme', 2022::smallint, 2024::smallint, false),
    ('2025 Scheme', 2025::smallint, NULL::smallint, true)
) AS v(name, ys, ye, active)
WHERE p.code = 'BE'
  AND NOT EXISTS (SELECT 1 FROM scheme s WHERE s.program_id = p.id AND s.name = v.name);
