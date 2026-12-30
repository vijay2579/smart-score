-- Every paper gets at most 5 minutes of AI processing.
-- 1) parse-question-paper stops a run at 5 min and marks it failed (no retry),
--    so it lands on the admin Reprocess page with "Retry extraction".
-- 2) The sweeper runs every 2 minutes with a 5-minute threshold as a backstop
--    for runs that get killed before they can write the failure themselves.
create or replace function public.sweep_stalled_paper_processing(p_stale_minutes integer default 5)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update public.question_paper qp
     set processing_status = 'failed',
         processing_error = 'Processing exceeded the 5-minute limit and was stopped. Use "Retry extraction".',
         updated_at = now()
   where qp.processing_status in ('pending', 'processing')
     and qp.created_at < now() - make_interval(mins => p_stale_minutes)
     and qp.updated_at < now() - make_interval(mins => p_stale_minutes);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.sweep_stalled_paper_processing(integer) from public, anon, authenticated;

select cron.unschedule('sweep-stalled-paper-processing');
select cron.schedule('sweep-stalled-paper-processing', '*/2 * * * *', 'select public.sweep_stalled_paper_processing()');
