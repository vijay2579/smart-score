-- User activity: page visits, dwell time, logins, device info (admin page "User activity").

create table if not exists public.user_activity_event (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('login', 'signup', 'logout', 'session_start', 'page_view', 'page_leave')),
  path text,
  page_title text,
  dwell_seconds integer check (dwell_seconds is null or (dwell_seconds >= 0 and dwell_seconds <= 86400)),
  session_id uuid,
  device_type text check (device_type is null or device_type in ('mobile', 'tablet', 'desktop')),
  os text,
  browser text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists user_activity_event_user_time_idx on public.user_activity_event (user_id, created_at desc);
create index if not exists user_activity_event_time_idx on public.user_activity_event (created_at desc);
create index if not exists user_activity_event_type_time_idx on public.user_activity_event (event_type, created_at desc);
create index if not exists user_activity_event_path_idx on public.user_activity_event (path) where event_type = 'page_leave';

alter table public.user_activity_event enable row level security;

drop policy if exists user_activity_insert_own on public.user_activity_event;
create policy user_activity_insert_own on public.user_activity_event
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists admin_read_user_activity on public.user_activity_event;
create policy admin_read_user_activity on public.user_activity_event
  for select to authenticated
  using (public.is_admin_user());

grant insert on public.user_activity_event to authenticated;
grant select on public.user_activity_event to authenticated;
grant usage, select on sequence public.user_activity_event_id_seq to authenticated;

-- Overview + per-user aggregates for the admin page.
drop function if exists public.admin_get_user_activity(integer, text);
create or replace function public.admin_get_user_activity(p_days integer default 7, p_device text default null, p_include_admin boolean default false)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_days integer := greatest(1, least(365, coalesce(p_days, 7)));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_dev text := nullif(lower(trim(coalesce(p_device, ''))), '');
  v_overview jsonb;
  v_users jsonb;
  v_top_pages jsonb;
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can view user activity.';
  end if;

  return (
    with ev as (
      select e.* from public.user_activity_event e
      where e.created_at >= v_since
        and (v_dev is null or e.device_type = v_dev)
        and (p_include_admin or e.path is null or e.path not like '/admin%')
    )
    select jsonb_build_object(
      'overview', jsonb_build_object(
        'range_days', v_days,
        'include_admin', p_include_admin,
        'active_users', (select count(distinct user_id) from ev),
        'logins', (select count(*) from ev where event_type = 'login'),
        'login_users', (select count(distinct user_id) from ev where event_type = 'login'),
        'new_users', (
          select count(*) from public.app_user u
          where u.created_at >= v_since and exists (select 1 from ev where ev.user_id = u.id)
        ),
        'page_views', (select count(*) from ev where event_type = 'page_view'),
        'avg_page_seconds', coalesce((
          select round(avg(least(dwell_seconds, 1800)))::int from ev
          where event_type = 'page_leave' and dwell_seconds is not null and dwell_seconds between 2 and 1800
        ), 0),
        'active_today', (
          select count(distinct e.user_id) from public.user_activity_event e
          where e.created_at >= date_trunc('day', now())
            and (v_dev is null or e.device_type = v_dev)
        ),
        'logins_today', (
          select count(*) from public.user_activity_event e
          where e.created_at >= date_trunc('day', now()) and e.event_type = 'login'
            and (v_dev is null or e.device_type = v_dev)
        ),
        'device_mix', coalesce((
          select jsonb_object_agg(device_type, cnt) from (
            select device_type, count(distinct user_id) cnt from ev
            where device_type is not null group by device_type
          ) d
        ), '{}'::jsonb)
      ),
      'users', (
        select coalesce(jsonb_agg(p order by p->>'last_seen_at' desc), '[]'::jsonb)
        from (
          select jsonb_build_object(
            'user_id', x.user_id,
            'full_name', u.full_name,
            'phone', u.phone,
            'email', au.email,
            'branch', b.name,
            'semester', u.current_sem,
            'is_admin', coalesce(u.is_admin, false),
            'joined_at', u.created_at,
            'logins', x.logins,
            'page_views', x.page_views,
            'active_days', x.active_days,
            'total_seconds', x.total_seconds,
            'first_seen_at', x.first_seen_at,
            'last_seen_at', x.last_seen_at,
            'last_path', x.last_path,
            'device_type', x.device_type,
            'os', x.os,
            'browser', x.browser,
            'device_count', x.device_count,
            'top_pages', x.top_pages
          ) as p
          from (
            select
              ev.user_id,
              count(*) filter (where ev.event_type = 'login') as logins,
              count(*) filter (where ev.event_type = 'page_view') as page_views,
              count(distinct date_trunc('day', ev.created_at)) as active_days,
              coalesce(sum(least(ev.dwell_seconds, 1800)) filter (
                where ev.event_type = 'page_leave' and ev.dwell_seconds between 2 and 1800
              ), 0) as total_seconds,
              min(ev.created_at) as first_seen_at,
              max(ev.created_at) as last_seen_at,
              (array_agg(ev.path order by ev.created_at desc) filter (where ev.event_type = 'page_view'))[1] as last_path,
              (array_agg(ev.device_type order by ev.created_at desc) filter (where ev.device_type is not null))[1] as device_type,
              (array_agg(ev.os order by ev.created_at desc) filter (where ev.os is not null))[1] as os,
              (array_agg(ev.browser order by ev.created_at desc) filter (where ev.browser is not null))[1] as browser,
              count(distinct coalesce(ev.device_type, '') || '|' || coalesce(ev.os, '') || '|' || coalesce(ev.browser, '')) as device_count,
              (
                select coalesce(jsonb_agg(jsonb_build_object('path', tp.path, 'views', tp.views, 'seconds', tp.seconds) order by tp.views desc), '[]'::jsonb)
                from (
                  select ev2.path, count(*) as views, coalesce((
                    select round(avg(least(l.dwell_seconds, 1800))) from ev l
                    where l.user_id = ev.user_id and l.event_type = 'page_leave' and l.path = ev2.path
                      and l.dwell_seconds between 2 and 1800
                  ), 0)::int as seconds
                  from ev ev2
                  where ev2.user_id = ev.user_id and ev2.event_type = 'page_view' and ev2.path is not null
                  group by ev2.path
                  order by views desc
                  limit 5
                ) tp
              ) as top_pages
            from ev
            group by ev.user_id
            limit 500
          ) x
          left join public.app_user u on u.id = x.user_id
          left join auth.users au on au.id = x.user_id
          left join public.branch b on b.id = u.branch_id
        ) s
      ),
      'top_pages', (
        select coalesce(jsonb_agg(jsonb_build_object('path', pp.path, 'views', pp.views, 'users', pp.users, 'seconds', pp.seconds) order by pp.views desc), '[]'::jsonb)
        from (
          select v.path, count(*) as views, count(distinct v.user_id) as users, coalesce((
            select round(avg(least(l.dwell_seconds, 1800))) from public.user_activity_event l
            where l.path = v.path and l.event_type = 'page_leave' and l.created_at >= v_since
              and l.dwell_seconds between 2 and 1800 and (v_dev is null or l.device_type = v_dev)
          ), 0)::int as seconds
          from public.user_activity_event v
          where v.created_at >= v_since and v.event_type = 'page_view' and v.path is not null
            and (v_dev is null or v.device_type = v_dev)
            and (p_include_admin or v.path not like '/admin%')
          group by v.path
          order by views desc
          limit 15
        ) pp
      )
    )
  );
end;
$function$;

-- Recent event timeline for one user.
create or replace function public.admin_get_user_activity_timeline(p_user_id uuid, p_days integer default 30)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_days integer := greatest(1, least(365, coalesce(p_days, 30)));
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can view user activity.';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'event_type', e.event_type, 'path', e.path, 'dwell_seconds', e.dwell_seconds,
      'device_type', e.device_type, 'os', e.os, 'browser', e.browser, 'created_at', e.created_at
    ) order by e.created_at desc)
    from (
      select * from public.user_activity_event
      where user_id = p_user_id and created_at >= now() - make_interval(days => v_days)
      order by created_at desc
      limit 100
    ) e
  ), '[]'::jsonb);
end;
$function$;

grant execute on function public.admin_get_user_activity(integer, text, boolean) to authenticated;
grant execute on function public.admin_get_user_activity_timeline(uuid, integer) to authenticated;
