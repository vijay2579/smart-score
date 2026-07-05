-- E2E / local-dev catalog fixtures (fixed UUIDs for stable Playwright + pgTAP tests).
-- Safe to re-run: uses ON CONFLICT or existence checks where needed.

INSERT INTO public.university (id, name, short_name, state, country, is_active)
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'E2E Test University',
  'E2EU',
  'Karnataka',
  'India',
  true
)
ON CONFLICT (short_name) DO UPDATE
SET name = EXCLUDED.name,
    is_active = true;

INSERT INTO public.program (id, university_id, name, code, duration_years, level, is_active)
VALUES (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Computer Science E2E',
  'CSE',
  4,
  'UG',
  true
)
ON CONFLICT (university_id, code) DO UPDATE
SET name = EXCLUDED.name,
    is_active = true;

INSERT INTO public.branch (id, program_id, name, code, is_active)
VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'Computer Science',
  'CS',
  true
)
ON CONFLICT (program_id, code) DO UPDATE
SET name = EXCLUDED.name,
    is_active = true;

INSERT INTO public.scheme (id, university_id, program_id, name, year_start, year_end, is_active)
VALUES (
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '2022',
  2022,
  2026,
  true
)
ON CONFLICT (university_id, program_id, name) DO UPDATE
SET is_active = true;

INSERT INTO public.subject (
  id,
  university_id,
  program_id,
  branch_id,
  canonical_name,
  full_name,
  is_active
)
VALUES (
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'DBMS',
  'Database Management Systems',
  true
)
ON CONFLICT (university_id, program_id, branch_id, canonical_name) DO UPDATE
SET full_name = EXCLUDED.full_name,
    is_active = true;

INSERT INTO public.engineering_colleges (canonical_name, short_name, city, kea_code, is_active)
VALUES ('E2E Engineering College', 'E2EC', 'Bengaluru', 'E001', true)
ON CONFLICT (canonical_name) DO UPDATE
SET short_name = EXCLUDED.short_name,
    city = EXCLUDED.city,
    is_active = true;

-- Dashboard onboarding preview row (optional; dashboard UI uses static demo JSON).
INSERT INTO public.syllabus_search_report (
  id,
  user_id,
  subject_id,
  subject_name,
  syllabus_text,
  extracted_topics,
  extracted_keywords,
  question_count,
  questions,
  ai_report,
  headline,
  model_used,
  is_active,
  expires_at
)
SELECT
  '64c29b13-72b4-423b-b93e-875bc19dbd57'::uuid,
  u.id,
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::uuid,
  'Database Management Systems',
  'Unit 1: Introduction to DBMS',
  ARRAY['ER Model', 'Normalization'],
  ARRAY['primary key', 'foreign key'],
  2,
  '[]'::jsonb,
  '{"headline":"E2E preview report","summary":"Seeded for RPC tests"}'::jsonb,
  'E2E preview report',
  'e2e-seed',
  true,
  '2099-01-01 00:00:00+00'::timestamptz
FROM public.app_user u
ORDER BY u.created_at
LIMIT 1
ON CONFLICT (id) DO UPDATE
SET is_active = true,
    expires_at = '2099-01-01 00:00:00+00'::timestamptz,
    headline = EXCLUDED.headline;
