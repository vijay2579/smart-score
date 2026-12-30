-- Share links for Predicted Questions now expire 24 hours after they are created.
--  * syllabus_search_report.share_expires_at tracks the link's own expiry
--    (separate from the report's expires_at).
--  * create_syllabus_search_share re-uses a token only while it is still live;
--    once it has expired a brand-new token (with a fresh 24h window) is issued,
--    so an old, shared-around link stops working.
--  * get_shared_syllabus_report refuses expired share links.

alter table public.syllabus_search_report
  add column if not exists share_expires_at timestamptz;

comment on column public.syllabus_search_report.share_expires_at is
  'When the public share link stops working (24h after creation / renewal).';

-- Existing live links get a fresh 24-hour window starting now.
update public.syllabus_search_report
   set share_expires_at = now() + interval '24 hours'
 where share_token is not null
   and share_expires_at is null;

create index if not exists syllabus_search_report_share_expires_at_idx
  on public.syllabus_search_report (share_expires_at)
  where share_token is not null;

create or replace function public.create_syllabus_search_share(p_report_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  tok text;
  exp timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not coalesce((select s.enabled from public.report_share_settings s where s.id = 1), true)
     and not public.is_admin_user() then
    raise exception 'Sharing predicted questions links is turned off by the admin.' using errcode = 'P0001';
  end if;

  select share_token, share_expires_at into tok, exp
  from public.syllabus_search_report
  where id = p_report_id
    and user_id = auth.uid()
    and is_active = true
    and expires_at > now();

  if not found then
    raise exception 'Report not found or expired';
  end if;

  if tok is null or exp is null or exp <= now() then
    -- 32 hex chars, no pgcrypto dependency (gen_random_uuid is built into Postgres 13+).
    tok := replace(gen_random_uuid()::text, '-', '');
    update public.syllabus_search_report
       set share_token = tok,
           share_expires_at = now() + interval '24 hours',
           updated_at = now()
     where id = p_report_id;
  end if;

  return tok;
end;
$function$;

create or replace function public.revoke_syllabus_search_share(p_report_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.syllabus_search_report
     set share_token = null,
         share_expires_at = null,
         updated_at = now()
   where id = p_report_id
     and user_id = auth.uid()
     and share_token is not null;

  return found;
end;
$function$;

-- Public read. Not signed in: preview only (first 2 questions of every
-- module) with locked = true. Signed in: the full question set.
create or replace function public.get_shared_syllabus_report(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  r public.syllabus_search_report;
  signed_in boolean := auth.uid() is not null;
  qs jsonb;
  preview jsonb;
  total integer;
begin
  if p_token is null or length(p_token) < 16 then
    return null;
  end if;

  select * into r
  from public.syllabus_search_report
  where share_token = p_token
    and is_active = true
    and expires_at > now()
    and share_expires_at is not null
    and share_expires_at > now()
  limit 1;

  if not found then
    return null;
  end if;

  with items as (
    select elem.q, (ord.ordinality - 1) as pos
    from jsonb_array_elements(coalesce(r.questions, '[]'::jsonb)) with ordinality as ord(elem, ordinality)
    cross join lateral (select elem as q) elem
  )
  select jsonb_agg(
           jsonb_build_object(
             'id', q->>'id',
             'question_text', q->>'question_text',
             'marks', q->'marks',
             'topic_name', q->>'topic_name',
             'occurrence_count', q->'occurrence_count',
             'unit', coalesce(t.unit_number, 0),
             'pos', pos
           )
           order by coalesce(t.unit_number, 99), pos
         )
    into qs
  from items
  left join public.topic t on t.id = (items.q->>'topic_id')::uuid;

  qs := coalesce(qs, '[]'::jsonb);
  total := coalesce(r.question_count, jsonb_array_length(qs));

  if signed_in then
    preview := qs;
  else
    with ranked as (
      select q, row_number() over (partition by (q->>'unit') order by (q->>'pos')::int) as rn
      from jsonb_array_elements(qs) q
    )
    select jsonb_agg(q order by (q->>'unit')::int, (q->>'pos')::int)
      into preview
    from ranked
    where rn <= 2;
    preview := coalesce(preview, '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'report_id', r.id,
    'subject_id', r.subject_id,
    'subject_name', r.subject_name,
    'headline', r.headline,
    'question_count', total,
    'created_at', r.created_at,
    'expires_at', r.expires_at,
    'share_expires_at', r.share_expires_at,
    'locked', not signed_in,
    'questions', preview
  );
end;
$function$;

-- Admin list: now reports the link's own expiry and treats 24h-expired links as expired.
drop function if exists public.admin_list_report_share_links(text, text, integer, integer);

create function public.admin_list_report_share_links(
  p_search text default null,
  p_status text default 'all',        -- all | shared | active | expired | not_shared
  p_limit integer default 15,
  p_offset integer default 0
)
returns table (
  report_id uuid,
  subject_name text,
  question_count integer,
  user_id uuid,
  user_name text,
  user_phone text,
  share_token text,
  report_created_at timestamptz,
  link_updated_at timestamptz,
  report_expires_at timestamptz,
  share_expires_at timestamptz,
  report_is_active boolean,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can manage share links.';
  end if;

  return query
  select r.id,
         r.subject_name,
         r.question_count,
         r.user_id,
         u.full_name::text,
         u.phone::text,
         r.share_token,
         r.created_at,
         r.updated_at,
         r.expires_at,
         r.share_expires_at,
         r.is_active,
         count(*) over ()
  from public.syllabus_search_report r
  left join public.app_user u on u.id = r.user_id
  where (
          case coalesce(p_status, 'all')
            when 'shared' then r.share_token is not null
            when 'active' then r.share_token is not null
                               and r.is_active
                               and r.expires_at > now()
                               and r.share_expires_at is not null
                               and r.share_expires_at > now()
            when 'expired' then r.share_token is not null
                                and (not r.is_active
                                     or r.expires_at <= now()
                                     or r.share_expires_at is null
                                     or r.share_expires_at <= now())
            when 'not_shared' then r.share_token is null
            else true
          end
        )
    and (
          q is null
          or r.share_token ilike '%' || q || '%'
          or r.subject_name ilike '%' || q || '%'
          or u.full_name ilike '%' || q || '%'
          or u.phone ilike '%' || q || '%'
          or u.usn ilike '%' || q || '%'
        )
  order by r.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 15), 100))
  offset greatest(0, coalesce(p_offset, 0));
end;
$function$;

create or replace function public.admin_revoke_report_share_link(p_report_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can manage share links.';
  end if;

  update public.syllabus_search_report
     set share_token = null,
         share_expires_at = null,
         updated_at = now()
   where id = p_report_id
     and share_token is not null;

  return found;
end;
$function$;

grant execute on function public.admin_list_report_share_links(text, text, integer, integer) to authenticated;
grant execute on function public.admin_revoke_report_share_link(uuid) to authenticated;
