-- Traffic analytics for AdSense preparation.
--
-- One row per page view by every visitor (signed in or anonymous), written
-- only by the `track-visit` edge function with the service role. The table has
-- RLS enabled and no policies, so browsers can neither read nor write it.
-- Admins read aggregates through admin_get_traffic / admin_get_adsense_readiness.

create table if not exists public.page_visit (
  id bigint generated always as identity primary key,
  visitor_id uuid not null,
  user_id uuid null,
  session_id uuid not null,
  path text not null,
  page_title text,
  referrer text,
  referrer_host text,
  source text not null default 'direct',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  device_type text,
  os text,
  browser text,
  user_agent text,
  -- Short salted SHA-256 of the IP; the raw IP is never stored.
  ip_hash text,
  country text,
  is_bot boolean not null default false,
  is_admin_view boolean not null default false,
  is_new_visitor boolean not null default false,
  leave_token uuid,
  dwell_seconds integer,
  scrolled_pct smallint,
  created_at timestamptz not null default now()
);

create index if not exists page_visit_created_idx on public.page_visit (created_at);
create index if not exists page_visit_visitor_created_idx on public.page_visit (visitor_id, created_at);
create index if not exists page_visit_session_idx on public.page_visit (session_id);
create index if not exists page_visit_path_created_idx on public.page_visit (path, created_at);
create index if not exists page_visit_ip_hash_idx on public.page_visit (ip_hash);

alter table public.page_visit enable row level security;
revoke all on public.page_visit from anon, authenticated;

-- Resolves a preset to [start, end) timestamps in the admin's local timezone
-- and the equally long window just before it (for change comparisons).
create or replace function public.admin_traffic_range(
  p_preset text,
  p_start timestamptz,
  p_end timestamptz,
  p_tz text
-- Output names must differ from the input parameter names.
) returns table (r_start timestamptz, r_end timestamptz, prev_start timestamptz, prev_end timestamptz)
language plpgsql stable as $$
declare
  tz text := coalesce(nullif(p_tz, ''), 'Asia/Kolkata');
  day0 date;
  s timestamptz;
  e timestamptz;
  len interval;
begin
  perform set_config('timezone', tz, true);
  day0 := (now() at time zone tz)::date;
  case coalesce(p_preset, 'today')
    when 'today' then s := day0::timestamp; e := now();
    when 'yesterday' then s := (day0 - 1)::timestamp; e := day0::timestamp;
    when 'week' then s := (day0 - (extract(isodow from day0)::int - 1))::timestamp; e := now();
    when 'month' then s := date_trunc('month', day0)::timestamp; e := now();
    when '7d' then s := (day0 - 6)::timestamp; e := now();
    when '30d' then s := (day0 - 29)::timestamp; e := now();
    when 'custom' then
      s := coalesce(p_start, day0::timestamp);
      e := coalesce(p_end, now());
      if e - s > interval '366 days' then
        raise exception 'Range too long (max 366 days)';
      end if;
      if e <= s then
        raise exception 'End must be after start';
      end if;
    else
      raise exception 'Unknown preset %', p_preset;
  end case;
  -- Date-only inputs (midnight) cover the whole end day.
  if p_end is not null and p_end::time = time '00:00:00' then
    e := p_end + interval '1 day';
  end if;
  len := e - s;
  return query select s, e, s - len, s;
end;
$$;

create or replace function public.admin_get_traffic(
  p_preset text default 'today',
  p_start timestamptz default null,
  p_end timestamptz default null,
  p_device text default null,
  p_include_admin boolean default false,
  p_tz text default 'Asia/Kolkata'
) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare
  r record;
  res jsonb;
begin
  if not public.is_admin_user() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into r from admin_traffic_range(p_preset, p_start, p_end, p_tz);

  with base as (
    select v.id, v.visitor_id, v.user_id, v.session_id, v.path, v.page_title,
           v.source, v.referrer_host, v.referrer, v.device_type, v.os, v.browser,
           v.country, v.is_bot, v.dwell_seconds, v.scrolled_pct, v.created_at,
           (v.created_at at time zone p_tz)::date as day,
           date_trunc('hour', v.created_at at time zone p_tz) as hour
    from public.page_visit v
    where (p_include_admin or v.is_admin_view = false)
      and (p_device is null or p_device = '' or v.device_type = p_device)
      and v.created_at >= r.prev_start
      and v.created_at < r.r_end
  ),
  humans as (select * from base where not is_bot),
  cur as (select * from humans where created_at >= r.r_start),
  prv as (select * from humans where created_at < r.r_start),
  first_seen as (select visitor_id, min(created_at) fs from humans group by 1),
  sess as (
    select session_id, count(*) n, coalesce(sum(least(coalesce(dwell_seconds, 0), 3600)), 0) s
    from cur group by 1
  ),
  ov as (
    select
      (select count(distinct visitor_id) from cur) as visitors,
      (select count(*) from cur) as page_views,
      (select count(*) from sess) as sessions,
      (select count(*) from (select distinct c.visitor_id from cur c join first_seen f on f.visitor_id = c.visitor_id where f.fs >= r.r_start) x) as new_visitors,
      (select count(*) from cur where user_id is not null) as signed_in_views,
      (select count(distinct visitor_id) from cur where user_id is not null) as signed_in_visitors,
      (select coalesce(avg(dwell_seconds), 0) from cur where dwell_seconds is not null) as avg_seconds,
      (select coalesce(sum(s) / nullif(count(*), 0), 0) from sess) as avg_session_seconds,
      (select count(*) from sess where n = 1) as bounced_sessions,
      (select coalesce(avg(scrolled_pct), 0) from cur where scrolled_pct is not null) as avg_scroll
  ),
  ov_prev as (
    select
      (select count(distinct visitor_id) from prv) as visitors,
      (select count(*) from prv) as page_views,
      (select count(distinct session_id) from prv) as sessions
  )
  select jsonb_build_object(
    'range', jsonb_build_object('start', r.r_start, 'end', r.r_end, 'preset', coalesce(p_preset, 'today'), 'tz', p_tz),
    'previous', jsonb_build_object('start', r.prev_start, 'end', r.prev_end),
    'overview', (select to_jsonb(o) from ov o),
    'previousOverview', (select to_jsonb(o) from ov_prev o),
    'botsFiltered', (select count(*) from base where is_bot),
    'daily', (
      select coalesce(jsonb_agg(d order by d->>'day'), '[]'::jsonb) from (
        select jsonb_build_object(
                 'day', to_char(g::date, 'YYYY-MM-DD'),
                 'visitors', (select count(distinct visitor_id) from cur where day = g::date),
                 'page_views', (select count(*) from cur where day = g::date),
                 'sessions', (select count(distinct session_id) from cur where day = g::date)
               ) as d
        from generate_series(r.r_start::date, (r.r_end - interval '1 microsecond')::date, interval '1 day') g
      ) days
    ),
    'hourly', (
      select coalesce(jsonb_agg(h order by h->>'hour'), '[]'::jsonb) from (
        select jsonb_build_object(
                 'hour', to_char(g, 'YYYY-MM-DD"T"HH24:00'),
                 'visitors', (select count(distinct visitor_id) from cur where hour = g),
                 'page_views', (select count(*) from cur where hour = g)
               ) as h
        from generate_series(date_trunc('day', r.r_start at time zone p_tz), date_trunc('hour', r.r_end at time zone p_tz), interval '1 hour') g
        where r.r_end - r.r_start <= interval '2 days'
      ) hours
    ),
    'pages', (
      select coalesce(jsonb_agg(p order by p->>'views' desc), '[]'::jsonb) from (
        select jsonb_build_object(
                 'path', c.path,
                 'title', (array_agg(c.page_title order by c.created_at desc) filter (where c.page_title is not null))[1],
                 'views', count(*),
                 'visitors', count(distinct c.visitor_id),
                 'sessions', count(distinct c.session_id),
                 'avgSeconds', round(coalesce(avg(c.dwell_seconds) filter (where c.dwell_seconds is not null), 0)),
                 'scroll', round(coalesce(avg(c.scrolled_pct) filter (where c.scrolled_pct is not null), 0)),
                 'bounced', count(*) filter (where s.n = 1)
               ) as p
        from cur c join sess s on s.session_id = c.session_id
        group by c.path
        order by count(*) desc
        limit 50
      ) x
    ),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(device_type, 'unknown'), 'views', n, 'visitors', u) order by n desc), '[]'::jsonb) from (select device_type, count(*) n, count(distinct visitor_id) u from cur group by 1) x),
    'os', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(os, 'Unknown'), 'views', n, 'visitors', u) order by n desc), '[]'::jsonb) from (select os, count(*) n, count(distinct visitor_id) u from cur group by 1) x),
    'browsers', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(browser, 'Unknown'), 'views', n, 'visitors', u) order by n desc), '[]'::jsonb) from (select browser, count(*) n, count(distinct visitor_id) u from cur group by 1) x),
    'countries', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(country, 'Unknown'), 'views', n, 'visitors', u) order by n desc), '[]'::jsonb) from (select country, count(*) n, count(distinct visitor_id) u from cur group by 1) x),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('name', source, 'views', n, 'visitors', u) order by n desc), '[]'::jsonb) from (select source, count(*) n, count(distinct visitor_id) u from cur group by 1) x),
    'referrers', (
      select coalesce(jsonb_agg(jsonb_build_object('name', rh, 'views', n, 'visitors', u, 'sample', rfirst) order by n desc), '[]'::jsonb) from (
        select referrer_host rh, count(*) n, count(distinct visitor_id) u,
               (array_agg(referrer order by created_at desc))[1] rfirst
        from cur where referrer_host is not null
        group by 1
        order by 2 desc
        limit 25
      ) x
    )
  ) into res;
  return res;
end;
$$;

-- Snapshot used by the "AdSense readiness" card: how much real traffic has been
-- collected so far and the quality signals advertisers care about.
create or replace function public.admin_get_adsense_readiness(p_tz text default 'Asia/Kolkata')
returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare
  res jsonb;
begin
  if not public.is_admin_user() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  with h as (
    select * from public.page_visit
    where not is_bot and not is_admin_view and created_at >= now() - interval '90 days'
  ),
  s28 as (select * from h where created_at >= now() - interval '28 days'),
  s7 as (select * from s28 where created_at >= now() - interval '7 days'),
  p7 as (select * from s28 where created_at < now() - interval '7 days')
  select jsonb_build_object(
    'firstDay', (select to_char(min((created_at at time zone p_tz)::date), 'YYYY-MM-DD') from h),
    'daysTracked', (select count(distinct (created_at at time zone p_tz)::date) from h),
    'visitors7', (select count(distinct visitor_id) from s7),
    'views7', (select count(*) from s7),
    'visitors28', (select count(distinct visitor_id) from s28),
    'views28', (select count(*) from s28),
    'viewsDaily7', round((select count(*) from s7) / 7.0),
    'visitorsPrev7', (select count(distinct visitor_id) from p7),
    'visitors', (select count(distinct visitor_id) from h),
    'sessions', (select count(distinct session_id) from h),
    'mobileShare', round(100.0 * (select count(*) from s28 where device_type = 'mobile') / nullif((select count(*) from s28), 0)),
    'signedInShare', round(100.0 * (select count(*) from s28 where user_id is not null) / nullif((select count(*) from s28), 0)),
    'engagedPages', (
      select count(*) from (
        select path from s28 where dwell_seconds is not null
        group by path having count(*) >= 5 and avg(dwell_seconds) >= 30
      ) x
    ),
    'avgSeconds', round(coalesce((select avg(dwell_seconds) from s28 where dwell_seconds is not null), 0)),
    'botsFiltered28', (select count(*) from public.page_visit where is_bot and created_at >= now() - interval '28 days'),
    'daysWithTraffic14', (select count(distinct (created_at at time zone p_tz)::date) from h where created_at >= now() - interval '14 days'),
    'newVisitors28', (
      select count(*) from (
        select visitor_id, min(created_at) fs from h group by 1 having min(created_at) >= now() - interval '28 days'
      ) x
    )
  ) into res;
  return res;
end;
$$;

grant execute on function public.admin_get_traffic(text, timestamptz, timestamptz, text, boolean, text) to authenticated;
grant execute on function public.admin_get_adsense_readiness(text) to authenticated;
