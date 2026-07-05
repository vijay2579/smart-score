begin;
select plan(4);

-- bootstrap auth + app_user for FK constraints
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
  '11111111-1111-1111-1111-111111111101',
  'authenticated',
  'authenticated',
  'rls-test@example.com',
  crypt('password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

-- deactivate_expired_syllabus_search_reports runs without error
select lives_ok(
  $$ select public.deactivate_expired_syllabus_search_reports() $$,
  'deactivate_expired_syllabus_search_reports is callable'
);

-- Expired rows are marked inactive
insert into public.app_user (id, full_name, first_name, last_name)
values (
  '11111111-1111-1111-1111-111111111101',
  'RLS Test User',
  'RLS',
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
  is_active,
  expires_at
)
values (
  '11111111-1111-1111-1111-111111111102',
  '11111111-1111-1111-1111-111111111101',
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'Database Management Systems',
  'expired fixture',
  array['topic'],
  array['keyword'],
  0,
  '[]'::jsonb,
  true,
  now() - interval '1 day'
);

select is(
  public.deactivate_expired_syllabus_search_reports() >= 1,
  true,
  'at least one expired report deactivated'
);

select is(
  (
    select is_active
    from public.syllabus_search_report
    where id = '11111111-1111-1111-1111-111111111102'
  ),
  false,
  'expired report row is inactive'
);

-- Authenticated users cannot read another user's active report via RLS
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is_empty(
  $$
    select 1
    from public.syllabus_search_report
    where id = '11111111-1111-1111-1111-111111111102'
  $$,
  'other users cannot read inactive foreign reports'
);

select * from finish();
rollback;
