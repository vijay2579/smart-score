begin;
select plan(2);

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  '44444444-4444-4444-4444-444444444401',
  'authenticated',
  'authenticated',
  'preview-test@example.com',
  crypt('password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

insert into public.app_user (id, full_name, first_name, last_name)
values (
  '44444444-4444-4444-4444-444444444401',
  'Preview RPC User',
  'Preview',
  'Tester'
);

insert into public.syllabus_search_report (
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
  is_active,
  expires_at
)
values (
  '64c29b13-72b4-423b-b93e-875bc19dbd57',
  '44444444-4444-4444-4444-444444444401',
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'Database Management Systems',
  'Unit 1',
  array['ER Model'],
  array['normalization'],
  1,
  '[]'::jsonb,
  '{"headline":"Canonical preview"}'::jsonb,
  'Canonical preview',
  true,
  '2099-01-01 00:00:00+00'::timestamptz
)
on conflict (id) do update
set is_active = true,
    expires_at = '2099-01-01 00:00:00+00'::timestamptz;

set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select isnt(
  public.get_dashboard_preview_report(),
  null,
  'any authenticated user can read the canonical dashboard preview report'
);

select is(
  public.get_dashboard_preview_report()->>'headline',
  'Canonical preview',
  'preview RPC returns the seeded headline'
);

select * from finish();
rollback;
