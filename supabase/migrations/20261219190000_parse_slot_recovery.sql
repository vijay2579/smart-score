-- Fixes papers "waiting in the queue" / getting stuck:
--
-- 1. Parse slots were only reclaimed after 10 minutes, so when a worker was
--    killed at the 150s edge limit its slot sat locked and the next paper
--    waited up to 110s for a slot (then got "Parse queue busy"). A slot is
--    now free again when its owner is no longer 'processing' (the worker
--    died / was requeued) or after 5 minutes.
-- 2. Requeueing / admin reprocessing now releases the parse slot held by
--    that paper immediately.
-- 3. admin_reset_paper_for_reprocess accepts any paper that is not actively
--    being parsed (completed, failed, pending, stale processing), so
--    "Reprocess" also works on papers stuck in 'pending'.

CREATE OR REPLACE FUNCTION public.acquire_paper_parse_slot(p_paper_id UUID, p_wait_seconds INT DEFAULT 0)
RETURNS INT
LANGUAGE plpgsql AS $$
DECLARE
  v_slot INT;
  v_deadline TIMESTAMPTZ := clock_timestamp() + make_interval(secs => greatest(p_wait_seconds, 0));
BEGIN
  LOOP
    SELECT s.id INTO v_slot
    FROM public.paper_parse_slot s
    WHERE s.paper_id IS NULL
       OR s.paper_id = p_paper_id
       OR s.locked_at < clock_timestamp() - INTERVAL '5 minutes'
       OR NOT EXISTS (
            SELECT 1 FROM public.question_paper qp
            WHERE qp.id = s.paper_id
              AND qp.processing_status = 'processing'
              AND qp.updated_at > clock_timestamp() - INTERVAL '5 minutes'
          )
    ORDER BY s.id
    FOR UPDATE SKIP LOCKED
    LIMIT 1;

    IF v_slot IS NOT NULL THEN
      UPDATE public.paper_parse_slot SET paper_id = p_paper_id, locked_at = clock_timestamp() WHERE id = v_slot;
      RETURN v_slot;
    END IF;

    IF clock_timestamp() >= v_deadline THEN
      RETURN NULL;
    END IF;
    PERFORM pg_sleep(3);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_requeue_stuck_papers(p_min_age interval DEFAULT '3 minutes')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  n integer;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins';
  END IF;

  UPDATE public.question_paper
     SET processing_status = 'failed',
         processing_error = 'Parse stopped before finishing (staging worker wall-clock limit); requeued.'
   WHERE processing_status IN ('processing', 'pending')
     AND updated_at < now() - p_min_age;
  GET DIAGNOSTICS n = ROW_COUNT;

  UPDATE public.paper_parse_slot s
     SET paper_id = NULL, locked_at = NULL
   WHERE s.paper_id IS NOT NULL
     AND NOT EXISTS (
           SELECT 1 FROM public.question_paper qp
           WHERE qp.id = s.paper_id AND qp.processing_status = 'processing'
         );

  RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_reset_paper_for_reprocess(p_paper_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_status varchar(20);
  v_updated timestamptz;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can reprocess papers.';
  END IF;

  SELECT processing_status, updated_at INTO v_status, v_updated
  FROM public.question_paper
  WHERE id = p_paper_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Actively being parsed right now: leave it alone.
  IF v_status = 'processing' AND v_updated > now() - interval '5 minutes' THEN
    RETURN false;
  END IF;

  UPDATE public.question_paper
     SET processing_status = 'failed',
         processing_error = 'Reprocess requested by admin (re-extracting questions).',
         updated_at = now()
   WHERE id = p_paper_id;

  UPDATE public.paper_parse_slot
     SET paper_id = NULL, locked_at = NULL
   WHERE paper_id = p_paper_id;

  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_reset_paper_for_reprocess(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_requeue_stuck_papers(interval) TO authenticated;
