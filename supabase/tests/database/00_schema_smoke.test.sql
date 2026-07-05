begin;
select plan(12);

-- Core tables
select has_table('public', 'syllabus_search_report', 'syllabus_search_report exists');
select has_table('public', 'user_search_credit', 'user_search_credit exists');
select has_table('public', 'search_credit_order', 'search_credit_order exists');
select has_table('public', 'subscription', 'subscription exists');

-- Critical columns on syllabus reports
select has_column('public', 'syllabus_search_report', 'ai_report', 'ai_report column exists');
select has_column('public', 'syllabus_search_report', 'expires_at', 'expires_at column exists');
select has_column('public', 'syllabus_search_report', 'is_active', 'is_active column exists');

-- RPCs used by the app / edge functions
select has_function('public', 'get_my_search_credits', 'get_my_search_credits exists');
select has_function('public', 'consume_search_credit_for', array['uuid'], 'consume_search_credit_for exists');
select has_function('public', 'deactivate_expired_syllabus_search_reports', 'deactivate_expired exists');
select has_function('public', 'get_dashboard_preview_report', 'get_dashboard_preview_report exists');
select has_function('public', 'complete_search_credit_order', array['uuid', 'uuid', 'text', 'text'], 'complete_search_credit_order exists');

-- RLS enabled on sensitive tables
select ok(
  (
    select c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'syllabus_search_report'
  ),
  'RLS enabled on syllabus_search_report'
);

select * from finish();
rollback;
