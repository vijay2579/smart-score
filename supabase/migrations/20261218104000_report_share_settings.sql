-- Admin switch for "Share predicted questions" links.
-- enabled = true (default): any student can create a share link.
-- enabled = false: creating new links is blocked for students (admins keep access);
--                  existing links keep working until the owner or an admin stops them.

create table if not exists public.report_share_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.report_share_settings (id, enabled)
values (1, true)
on conflict (id) do nothing;

alter table public.report_share_settings enable row level security;

drop policy if exists read_report_share_settings on public.report_share_settings;
create policy read_report_share_settings on public.report_share_settings
  for select using (true);

drop policy if exists admin_manage_report_share_settings on public.report_share_settings;
create policy admin_manage_report_share_settings on public.report_share_settings
  for all using (public.is_admin_user()) with check (public.is_admin_user());

grant select on public.report_share_settings to anon, authenticated;
grant insert, update on public.report_share_settings to authenticated;

-- Owner creates (or re-uses) a share token for one of their active reports.
-- Blocked when the admin switch is off (admins are exempt).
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

  if not coalesce((select s.enabled from public.report_share_settings s where s.id = 1), true)
     and not public.is_admin_user() then
    raise exception 'Sharing predicted questions links is turned off by the admin.' using errcode = 'P0001';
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
