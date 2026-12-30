-- Share links for saved Predicted Questions reports.
-- A share link shows a public preview (2 questions per module); the full
-- 40 questions are returned only to signed-in users.

alter table public.syllabus_search_report
  add column if not exists share_token text;

create unique index if not exists syllabus_search_report_share_token_key
  on public.syllabus_search_report (share_token)
  where share_token is not null;

-- Owner creates (or re-uses) a share token for one of their active reports.
create or replace function public.create_syllabus_search_share(p_report_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  tok text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select share_token into tok
  from public.syllabus_search_report
  where id = p_report_id
    and user_id = auth.uid()
    and is_active = true
    and expires_at > now();

  if not found then
    raise exception 'Report not found or expired';
  end if;

  if tok is null then
    -- 32 hex chars, no pgcrypto dependency (gen_random_uuid is built into Postgres 13+).
    tok := replace(gen_random_uuid()::text, '-', '');
    update public.syllabus_search_report
       set share_token = tok, updated_at = now()
     where id = p_report_id;
  end if;

  return tok;
end;
$function$;

create or replace function public.revoke_syllabus_search_share(p_report_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.syllabus_search_report
     set share_token = null, updated_at = now()
   where id = p_report_id
     and user_id = auth.uid();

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
    'locked', not signed_in,
    'questions', preview
  );
end;
$function$;

grant execute on function public.create_syllabus_search_share(uuid) to authenticated;
grant execute on function public.revoke_syllabus_search_share(uuid) to authenticated;
grant execute on function public.get_shared_syllabus_report(text) to anon, authenticated;
