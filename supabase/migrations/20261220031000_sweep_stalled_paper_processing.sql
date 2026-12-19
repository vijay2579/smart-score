-- Papers whose AI processing was cut off (Edge CPU/time limit, crash) used to
-- stay "processing" forever and never showed up on the Reprocess page. Sweep
-- them to "failed" every 10 minutes so the admin Retry extraction button
-- becomes available. Threshold: untouched for 15 minutes.
create extension if not exists pg_cron;

create or replace function public.sweep_stalled_paper_processing(p_stale_minutes integer default 15)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update public.question_paper qp
     set processing_status = 'failed',
         processing_error = 'Processing stalled (the AI run timed out or was cut off). Use "Retry extraction".',
         updated_at = now()
   where qp.processing_status in ('pending', 'processing')
     and qp.created_at < now() - make_interval(mins => p_stale_minutes)
     and qp.updated_at < now() - make_interval(mins => p_stale_minutes);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.sweep_stalled_paper_processing(integer) from public, anon, authenticated;

select cron.schedule('sweep-stalled-paper-processing', '*/10 * * * *', 'select public.sweep_stalled_paper_processing()');
