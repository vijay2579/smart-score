-- Admin "Reprocess" for a completed paper (e.g. extraction skipped question
-- numbers 4-7). retry-paper-processing only accepts failed papers, so this
-- admin-only helper moves a completed paper back to 'failed' first; the
-- admin UI then calls retry-paper-processing as usual, which re-claims and
-- re-parses the paper. process_question_paper replaces the paper's previous
-- question_appearance rows, so no duplicates are created.

create or replace function public.admin_reset_paper_for_reprocess(p_paper_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_status varchar(20);
begin
  if not public.is_admin_user() then
    raise exception 'Only admins can reprocess papers.';
  end if;

  select processing_status into v_status
  from public.question_paper
  where id = p_paper_id
  for update;

  if not found or v_status <> 'completed' then
    return false;
  end if;

  update public.question_paper
     set processing_status = 'failed',
         processing_error = 'Reprocess requested by admin (re-extracting questions).',
         updated_at = now()
   where id = p_paper_id;

  return true;
end;
$function$;

grant execute on function public.admin_reset_paper_for_reprocess(uuid) to authenticated;
