-- Admin control over shared Predicted Questions links.
--  * admin_list_report_share_links: every report that was shared (or is shareable),
--    with owner, status and link token. Admin-only.
--  * admin_revoke_report_share_link: turns a share link off (token cleared), so the
--    old link stops working everywhere. Admin-only.

create or replace function public.admin_list_report_share_links(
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
            when 'expired' then r.share_token is not null
                                and (not r.is_active or r.expires_at <= now())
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
         updated_at = now()
   where id = p_report_id
     and share_token is not null;

  return found;
end;
$function$;

grant execute on function public.admin_list_report_share_links(text, text, integer, integer) to authenticated;
grant execute on function public.admin_revoke_report_share_link(uuid) to authenticated;
