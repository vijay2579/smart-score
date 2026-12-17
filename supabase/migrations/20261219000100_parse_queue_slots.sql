-- 2026-12-19  Paper parsing is memory-heavy (PDF rasterisation + Gemini).
-- Firing N papers at once exhausted the Edge Function memory and the
-- workers were killed silently, leaving papers stuck in 'processing'.
-- A 2-slot queue serialises parsing; stale claims can be reclaimed.

CREATE TABLE IF NOT EXISTS public.paper_parse_slot (
  id INT PRIMARY KEY,
  paper_id UUID,
  locked_at TIMESTAMPTZ
);
INSERT INTO public.paper_parse_slot (id) VALUES (1), (2) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.acquire_paper_parse_slot(p_paper_id UUID, p_wait_seconds INT DEFAULT 0)
RETURNS INT
LANGUAGE plpgsql AS $$
DECLARE
  v_slot INT;
  v_deadline TIMESTAMPTZ := clock_timestamp() + make_interval(secs => greatest(p_wait_seconds, 0));
BEGIN
  LOOP
    SELECT id INTO v_slot
    FROM paper_parse_slot
    WHERE paper_id IS NULL
       OR paper_id = p_paper_id
       OR locked_at < clock_timestamp() - INTERVAL '10 minutes'
    ORDER BY id
    FOR UPDATE SKIP LOCKED
    LIMIT 1;

    IF v_slot IS NOT NULL THEN
      UPDATE paper_parse_slot SET paper_id = p_paper_id, locked_at = clock_timestamp() WHERE id = v_slot;
      RETURN v_slot;
    END IF;

    IF clock_timestamp() >= v_deadline THEN
      RETURN NULL;
    END IF;
    PERFORM pg_sleep(3);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.release_paper_parse_slot(p_slot INT, p_paper_id UUID)
RETURNS VOID
LANGUAGE sql AS $$
  UPDATE paper_parse_slot SET paper_id = NULL, locked_at = NULL WHERE id = p_slot AND paper_id = p_paper_id;
$$;

-- Allow reclaiming papers stuck in 'processing' (worker killed / crashed).
CREATE OR REPLACE FUNCTION public.claim_question_paper_for_processing(p_paper_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_current_status VARCHAR(20);
  v_updated_at TIMESTAMPTZ;
BEGIN
  SELECT processing_status, updated_at INTO v_current_status, v_updated_at
  FROM question_paper
  WHERE id = p_paper_id
  FOR UPDATE;

  IF v_current_status IS NULL THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Question paper not found');
  END IF;

  IF v_current_status IN ('pending', 'failed')
     OR (v_current_status = 'processing' AND v_updated_at < NOW() - INTERVAL '10 minutes') THEN
    UPDATE question_paper
    SET processing_status = 'processing',
        processing_error = NULL,
        updated_at = NOW()
    WHERE id = p_paper_id;

    INSERT INTO ai_processing_log (question_paper_id, status, error_message)
    VALUES (p_paper_id, 'processing', 'Paper claimed successfully by execution script.');

    RETURN jsonb_build_object('success', TRUE, 'previous_status', v_current_status);
  ELSE
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', format('Paper cannot be claimed. Current status is: %s', v_current_status)
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', FALSE, 'error', SQLERRM);
END;
$function$;
