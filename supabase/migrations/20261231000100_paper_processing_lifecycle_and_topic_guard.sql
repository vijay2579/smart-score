-- Batch A (Finding 7) & Batch B (Finding 3 DB guard + Finding 6 SQLSTATE preservation):
-- 1. Guard against NULL topic_id inside process_question_paper with an explicit
--    SQLSTATE 22023 validation error (missing_topic_for_question:<qnum>).
-- 2. Preserve SQLSTATE in the EXCEPTION handler so callers can distinguish
--    deterministic constraint/validation errors (22xxx / 23xxx) from transient errors.
-- 3. Atomically mark prior unresolved failed extraction issues as resolved when
--    a paper completes processing (leaving non-blocking 'flagged' warnings intact).
-- 4. Idempotently backfill resolved_at for already-completed papers that still
--    carry stale unresolved failed extraction issues.

CREATE OR REPLACE FUNCTION public.process_question_paper(
  p_paper_id uuid,
  p_university_id uuid,
  p_subject_id uuid,
  p_questions jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_question             JSONB;
  v_content              JSONB;
  v_topic_id             UUID;
  v_topic_name           TEXT;
  v_topic_cache          JSONB := '{}'::JSONB;
  v_question_id          UUID;
  v_embedding            VECTOR(768);
  v_match_question_id    UUID;
  v_match_similarity     NUMERIC;
  v_existing_media_fp    TEXT;
  v_incoming_media_fp    TEXT;
  v_cand                 RECORD;
  v_inserted             INT := 0;
  v_linked               INT := 0;
  v_new_topics           INT := 0;
  v_solutions            INT := 0;
  v_scheme_year          SMALLINT;
  v_scheme_id            UUID;
  v_prior_question_ids   UUID[];
  v_similarity_threshold CONSTANT NUMERIC := 0.88;  -- text similarity with compatible media
  v_strict_threshold     CONSTANT NUMERIC := 0.93;  -- text similarity regardless of media
BEGIN

  UPDATE question_paper
  SET processing_status = 'processing',
      processing_error = NULL,
      updated_at = NOW()
  WHERE id = p_paper_id;

  SELECT ARRAY_AGG(DISTINCT question_id) INTO v_prior_question_ids
  FROM question_appearance
  WHERE question_paper_id = p_paper_id;

  IF v_prior_question_ids IS NOT NULL THEN
    DELETE FROM question_appearance WHERE question_paper_id = p_paper_id;

    UPDATE question q
    SET occurrence_count = sub.remaining,
        is_active = (sub.remaining > 0)
    FROM (
      SELECT qid AS question_id,
             (SELECT COUNT(*) FROM question_appearance qa WHERE qa.question_id = qid) AS remaining
      FROM UNNEST(v_prior_question_ids) AS qid
    ) sub
    WHERE q.id = sub.question_id;
  END IF;

  SELECT s.year_start, s.id INTO v_scheme_year, v_scheme_id
  FROM question_paper qp
  JOIN subject_alias sa ON sa.id = qp.subject_alias_id
  JOIN scheme s ON s.id = sa.scheme_id
  WHERE qp.id = p_paper_id;

  FOR v_question IN SELECT * FROM jsonb_array_elements(p_questions)
  LOOP
    v_topic_id := NULLIF(v_question->>'topic_id', '')::UUID;
    v_content := v_question->'content';

    IF v_topic_id IS NULL THEN
      v_topic_name := NULLIF(TRIM(v_question->>'topic_name'), '');

      IF v_topic_name IS NOT NULL THEN
        IF v_topic_cache ? v_topic_name THEN
          v_topic_id := (v_topic_cache->>v_topic_name)::UUID;
        ELSE
          SELECT id INTO v_topic_id
          FROM topic
          WHERE subject_id = p_subject_id
            AND name = v_topic_name
          LIMIT 1;

          IF v_topic_id IS NULL THEN
            SELECT id INTO v_topic_id
            FROM topic
            WHERE subject_id = p_subject_id
              AND LOWER(name) = LOWER(v_topic_name)
            LIMIT 1;
          END IF;

          IF v_topic_id IS NULL THEN
            INSERT INTO topic (subject_id, name, unit_number, is_active)
            VALUES (
              p_subject_id,
              v_topic_name,
              NULLIF(v_question->>'topic_unit_number', '')::SMALLINT,
              TRUE
            )
            ON CONFLICT (subject_id, name) DO NOTHING
            RETURNING id INTO v_topic_id;

            IF v_topic_id IS NOT NULL THEN
              v_new_topics := v_new_topics + 1;
            ELSE
              SELECT id INTO v_topic_id
              FROM topic
              WHERE subject_id = p_subject_id
                AND name = v_topic_name
              LIMIT 1;
            END IF;
          END IF;

          IF v_topic_id IS NOT NULL THEN
            v_topic_cache := v_topic_cache || jsonb_build_object(v_topic_name, v_topic_id);
          END IF;
        END IF;
      END IF;
    END IF;

    v_embedding := NULL;
    IF v_question ? 'embedding'
       AND jsonb_typeof(v_question->'embedding') = 'array'
       AND jsonb_array_length(v_question->'embedding') > 0 THEN
      SELECT ('[' || string_agg(elem::text, ',') || ']')::VECTOR(768)
        INTO v_embedding
        FROM jsonb_array_elements_text(v_question->'embedding') AS elem;
    END IF;

    v_match_question_id := NULL;
    v_match_similarity := NULL;
    v_incoming_media_fp := question_media_fingerprint2(v_content);

    -- ── Matching (v2) ────────────────────────────────────────────
    -- Embeddings are computed from TEXT ONLY (never from image
    -- hashes / alt text / visual descriptions), so a question that
    -- carries a diagram matches by its wording. Media is checked
    -- with a tolerant fingerprint (normalised tables + perceptual
    -- hashes within a Hamming distance) instead of an exact sha256.
    IF v_embedding IS NOT NULL THEN
      FOR v_cand IN
        SELECT q.id, 1 - (q.embedding <=> v_embedding) AS sim,
               coalesce(q.media_fingerprint, '') AS mf
        FROM question q
        JOIN topic t ON t.id = q.topic_id
        WHERE t.subject_id = p_subject_id
          AND q.embedding IS NOT NULL
        ORDER BY q.embedding <=> v_embedding
        LIMIT 5
      LOOP
        IF v_cand.sim >= v_strict_threshold
           OR (v_cand.sim >= v_similarity_threshold
               AND media_fingerprint_match(v_cand.mf, v_incoming_media_fp)) THEN
          v_match_question_id := v_cand.id;
          v_match_similarity := round(v_cand.sim::numeric, 4);
          EXIT;
        END IF;
      END LOOP;
    END IF;

    -- Same media (identical table grid / visually identical diagram)
    -- even when the wording was re-phrased between papers.
    IF v_match_question_id IS NULL AND v_incoming_media_fp <> '' THEN
      SELECT q.id
        INTO v_match_question_id
        FROM question q
        JOIN topic t ON t.id = q.topic_id
        WHERE t.subject_id = p_subject_id
          AND media_fingerprint_match(q.media_fingerprint, v_incoming_media_fp)
          AND (v_embedding IS NULL OR 1 - (q.embedding <=> v_embedding) >= 0.80)
        ORDER BY q.created_at ASC
        LIMIT 1;
      IF v_match_question_id IS NOT NULL THEN
        v_match_similarity := NULL;
      END IF;
    END IF;

    IF v_match_question_id IS NOT NULL THEN
      v_question_id := v_match_question_id;

      UPDATE question
        SET occurrence_count = occurrence_count + 1,
            is_active = TRUE
        WHERE id = v_question_id;

      v_linked := v_linked + 1;

    ELSE
      IF v_topic_id IS NULL THEN
        RAISE EXCEPTION 'missing_topic_for_question:%', COALESCE(NULLIF(TRIM(v_question->>'question_number'), ''), 'unknown')
          USING ERRCODE = '22023';
      END IF;

      INSERT INTO question (
        university_id, topic_id, question_text, content,
        marks, question_type, concept, keywords,
        difficulty, ai_generated, is_active,
        embedding, occurrence_count, media_fingerprint
      ) VALUES (
        p_university_id,
        v_topic_id,
        TRIM(v_question->>'question_text'),
        v_content,
        NULLIF(v_question->>'marks', '')::SMALLINT,
        NULLIF(v_question->>'question_type', ''),
        NULLIF(v_question->>'concept', ''),
        CASE
          WHEN v_question ? 'keywords'
          THEN ARRAY(SELECT jsonb_array_elements_text(v_question->'keywords'))
          ELSE NULL
        END,
        NULLIF(v_question->>'difficulty', ''),
        FALSE,
        TRUE,
        v_embedding,
        1,
        nullif(v_incoming_media_fp, '')
      )
      RETURNING id INTO v_question_id;

      v_inserted := v_inserted + 1;

      IF v_question ? 'solution_text'
         AND NULLIF(v_question->>'solution_text', '') IS NOT NULL THEN
        INSERT INTO question_solution (
          question_id, solution_text, solution_type, generated_by_ai
        ) VALUES (
          v_question_id,
          v_question->>'solution_text',
          'ai',
          TRUE
        );
        v_solutions := v_solutions + 1;
      END IF;
    END IF;

    INSERT INTO question_appearance (
      question_id, question_paper_id, question_number,
      question_text, content, similarity_score, scheme_year, scheme_id
    ) VALUES (
      v_question_id,
      p_paper_id,
      NULLIF(v_question->>'question_number', ''),
      TRIM(v_question->>'question_text'),
      v_content,
      v_match_similarity,
      v_scheme_year,
      v_scheme_id
    )
    ON CONFLICT (question_id, question_paper_id) DO NOTHING;

  END LOOP;

  UPDATE question_paper
  SET processing_status = 'completed',
      processing_error  = NULL,
      total_questions   = (
        SELECT COUNT(*) FROM question_appearance WHERE question_paper_id = p_paper_id
      ),
      updated_at        = NOW()
  WHERE id = p_paper_id;

  -- Resolve prior failed extraction issues atomically with completion while
  -- keeping non-blocking 'flagged' warnings open for admin review.
  UPDATE public.paper_processing_issue
  SET resolved_at = NOW()
  WHERE question_paper_id = p_paper_id
    AND stage = 'extraction'
    AND outcome = 'failed'
    AND resolved_at IS NULL;

  INSERT INTO ai_processing_log (question_paper_id, status, error_message)
  VALUES (
    p_paper_id,
    'completed',
    format('inserted:%s linked:%s new_topics:%s solutions:%s',
           v_inserted, v_linked, v_new_topics, v_solutions)
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'paper_id', p_paper_id,
    'new_questions', v_inserted,
    'linked_existing', v_linked,
    'new_topics', v_new_topics,
    'ai_solutions', v_solutions
  );

EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'process_question_paper failed for paper_id=%: %', p_paper_id, SQLERRM
    USING ERRCODE = SQLSTATE;
END;
$function$;

-- Idempotent one-time backfill: close stale unresolved failed extraction
-- issues on papers that subsequently completed processing.
UPDATE public.paper_processing_issue ppi
SET resolved_at = COALESCE(qp.updated_at, NOW())
FROM public.question_paper qp
WHERE ppi.question_paper_id = qp.id
  AND ppi.stage = 'extraction'
  AND ppi.outcome = 'failed'
  AND ppi.resolved_at IS NULL
  AND qp.processing_status = 'completed';
