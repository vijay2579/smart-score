begin;
select plan(5);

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
  '33333333-3333-3333-3333-333333333301',
  'authenticated',
  'authenticated',
  'credits-test@example.com',
  crypt('password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

insert into public.app_user (id, full_name, first_name, last_name)
values (
  '33333333-3333-3333-3333-333333333301',
  'Credits Test User',
  'Credits',
  'Tester'
);

-- Service-role path used by edge functions
select lives_ok(
  $$
    select public.consume_search_credit_for('33333333-3333-3333-3333-333333333301'::uuid)
  $$,
  'consume_search_credit_for runs for a new user'
);

select isnt_empty(
  $$
    select balance
    from public.user_search_credit
    where user_id = '33333333-3333-3333-3333-333333333301'
  $$,
  'user_search_credit row exists after consume'
);

-- add_search_credits (service only) increments balance
select lives_ok(
  $$
    select public.add_search_credits('33333333-3333-3333-3333-333333333301'::uuid, 3)
  $$,
  'add_search_credits runs'
);

select cmp_ok(
  (
    select balance::integer
    from public.user_search_credit
    where user_id = '33333333-3333-3333-3333-333333333301'
  ),
  '>=',
  3,
  'balance reflects included + purchased credits'
);

-- get_my_search_credits as the authenticated user
set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333301', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select isnt_empty(
  $$ select public.get_my_search_credits() $$,
  'get_my_search_credits returns data for authenticated user'
);

select * from finish();
rollback;
