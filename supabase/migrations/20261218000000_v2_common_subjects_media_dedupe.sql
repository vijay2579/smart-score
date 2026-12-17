-- ============================================================
-- v2: common subjects + media-aware question de-duplication
-- Safe on an empty database and on an existing one (idempotent).
-- ============================================================

-- 1. subject_branch: which branches teach a subject (many-to-many)
CREATE TABLE IF NOT EXISTS subject_branch (
    subject_id UUID NOT NULL REFERENCES subject(id) ON DELETE CASCADE,
    branch_id  UUID NOT NULL REFERENCES branch(id)  ON DELETE CASCADE,
    source     TEXT NOT NULL DEFAULT 'manual',   -- legacy | code | title | vtu_common | manual
    created_at TIMESTAMP DEFAULT NOW(),
    PRIMARY KEY (subject_id, branch_id)
);
CREATE INDEX IF NOT EXISTS idx_subject_branch_branch ON subject_branch(branch_id);

INSERT INTO subject_branch (subject_id, branch_id, source)
SELECT id, branch_id, 'legacy' FROM subject WHERE branch_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 2. scheme code on the alias (normalised, unique per scheme)
ALTER TABLE subject_alias ADD COLUMN IF NOT EXISTS code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_alias_scheme_code
    ON subject_alias (scheme_id, upper(regexp_replace(code, '[^a-zA-Z0-9]', '', 'g')))
    WHERE code IS NOT NULL;

-- 3. merge audit log
CREATE TABLE IF NOT EXISTS subject_merge_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_subject_id UUID,
    source_subject_id UUID,
    merged_at TIMESTAMP DEFAULT NOW(),
    note TEXT
);

-- 4. question media columns
ALTER TABLE question ADD COLUMN IF NOT EXISTS media_kind TEXT NOT NULL DEFAULT 'none'
    CHECK (media_kind IN ('none','table','image','both'));
ALTER TABLE question ADD COLUMN IF NOT EXISTS media_fingerprint TEXT;
ALTER TABLE question ADD COLUMN IF NOT EXISTS embedding_model TEXT;
CREATE INDEX IF NOT EXISTS idx_question_media_fp ON question(media_fingerprint) WHERE media_fingerprint IS NOT NULL;

-- 5. perceptual-hash helpers ---------------------------------
-- dHash/pHash are 64-bit values; compare with Hamming distance.
CREATE OR REPLACE FUNCTION phash_distance(a BIGINT, b BIGINT) RETURNS INT
LANGUAGE sql IMMUTABLE AS $$ SELECT bit_count((a # b)::bit(64))::INT $$;

CREATE OR REPLACE FUNCTION hex_to_bigint(h TEXT) RETURNS BIGINT
LANGUAGE sql IMMUTABLE AS $$
  SELECT (('x' || lpad(right(regexp_replace(coalesce(h,''), '[^0-9a-fA-F]', '', 'g'), 16), 16, '0'))::bit(64)::BIGINT)
$$;

-- Tolerant fingerprint: normalised table grids + perceptual hashes
-- (sorted). Deliberately EXCLUDES sha256 image hashes, LLM alt text
-- and visual descriptions (all of which vary between scans).
CREATE OR REPLACE FUNCTION question_media_fingerprint2(p_content JSONB) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  WITH
  table_parts AS (
    SELECT string_agg('table:' || lower(regexp_replace(coalesce((
              SELECT string_agg(value, '|' ORDER BY ord)
              FROM jsonb_array_elements_text(tbl->'headers') WITH ORDINALITY AS h(value, ord)), ''), '\s+', ' ', 'g'))
              || ':' || lower(regexp_replace(coalesce((
              SELECT string_agg(row_line, ';' ORDER BY row_line) FROM (
                SELECT (SELECT string_agg(lower(regexp_replace(cell, '\s+', ' ', 'g')), '|' ORDER BY cell_ord)
                        FROM jsonb_array_elements_text(row_elem) WITH ORDINALITY AS c(cell, cell_ord)) AS row_line
                FROM jsonb_array_elements(tbl->'rows') AS r(row_elem)
              ) rows_sub WHERE row_line IS NOT NULL AND row_line <> ''), ''), '\s+', ' ', 'g')), ';' ORDER BY ord2) AS part
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'tables') = 'array' THEN p_content->'tables' ELSE '[]'::jsonb END)
         WITH ORDINALITY AS t(tbl, ord2)
    WHERE p_content IS NOT NULL AND p_content <> 'null'::jsonb
  ),
  phash_parts AS (
    SELECT string_agg(hex_to_bigint(p)::text, ',' ORDER BY hex_to_bigint(p)) AS part
    FROM (
      SELECT img->>'phash' AS p
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'images') = 'array' THEN p_content->'images' ELSE '[]'::jsonb END) img
      WHERE coalesce(img->>'phash','') <> ''
      UNION ALL
      SELECT v->>'phash' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'visuals') = 'array' THEN p_content->'visuals' ELSE '[]'::jsonb END) v
      WHERE coalesce(v->>'phash','') <> ''
    ) x
  )
  SELECT 't=' || coalesce((SELECT part FROM table_parts), '') || '|p=' || coalesce((SELECT part FROM phash_parts), '')
$$;

CREATE OR REPLACE FUNCTION media_fingerprint_match(a TEXT, b TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  ta TEXT; tb TEXT; pa TEXT; pb TEXT; x TEXT;
BEGIN
  a := coalesce(a, ''); b := coalesce(b, '');
  IF a = b THEN RETURN TRUE; END IF;
  IF a = '' OR b = '' THEN RETURN FALSE; END IF;
  IF a !~ '^t=' OR b !~ '^t=' THEN RETURN FALSE; END IF;  -- legacy fingerprints: exact match only
  ta := split_part(split_part(a, '|p=', 1), 't=', 2);
  tb := split_part(split_part(b, '|p=', 1), 't=', 2);
  IF ta <> tb THEN RETURN FALSE; END IF;
  pa := split_part(a, '|p=', 2); pb := split_part(b, '|p=', 2);
  IF pa = '' AND pb = '' THEN RETURN TRUE; END IF;
  IF pa = '' OR pb = '' THEN RETURN FALSE; END IF;
  -- every image of a must be visually close (Hamming <= 10 of 64 bits) to some image of b
  FOREACH x IN ARRAY string_to_array(pa, ',') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM unnest(string_to_array(pb, ',')::bigint[]) y
      WHERE phash_distance(x::bigint, y) <= 10
    ) THEN RETURN FALSE; END IF;
  END LOOP;
  RETURN TRUE;
END $$;

-- 6. replacement matching RPC (see process_question_paper_v2.sql)
-- Function OID: 104079
CREATE OR REPLACE FUNCTION public.process_question_paper(p_paper_id uuid, p_university_id uuid, p_subject_id uuid, p_questions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_question          JSONB;
  v_content              JSONB;
  v_topic_id           UUID;
  v_topic_name         TEXT;
  v_topic_cache        JSONB := '{}'::JSONB;
  v_question_id        UUID;
  v_embedding           VECTOR(768);
  v_match_question_id   UUID;
  v_match_similarity     NUMERIC;
  v_existing_media_fp    TEXT;
  v_incoming_media_fp    TEXT;
  v_cand                RECORD;
  v_inserted            INT := 0;
  v_linked               INT := 0;
  v_new_topics           INT := 0;
  v_solutions             INT := 0;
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
  RAISE EXCEPTION 'process_question_paper failed for paper_id=%: %', p_paper_id, SQLERRM;
END;
$function$;

-- 7. appearance counts per scheme: count DISTINCT papers (a paper
--    shared by several branches must not be counted several times)
CREATE OR REPLACE FUNCTION public.get_question_appearance_counts_by_scheme(
  p_subject_id uuid, p_scheme_ids uuid[] DEFAULT NULL::uuid[])
RETURNS TABLE(question_id uuid, appearance_count bigint)
LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  SELECT qa.question_id, COUNT(DISTINCT qa.question_paper_id)::BIGINT
  FROM public.question_appearance qa
  JOIN public.question q ON q.id = qa.question_id
  JOIN public.topic t ON t.id = q.topic_id
  WHERE t.subject_id = p_subject_id
    AND (p_scheme_ids IS NULL OR array_length(p_scheme_ids, 1) IS NULL OR qa.scheme_id = ANY(p_scheme_ids))
  GROUP BY qa.question_id;
$$;

-- 8. admin merge: move everything from p_sources into p_target and delete the sources
CREATE OR REPLACE FUNCTION public.admin_merge_subjects(p_target uuid, p_sources uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE s uuid; moved jsonb := '{}'::jsonb; n int;
BEGIN
  FOREACH s IN ARRAY p_sources LOOP
    IF s = p_target THEN CONTINUE; END IF;
    -- branch links
    INSERT INTO subject_branch(subject_id, branch_id, source)
      SELECT p_target, branch_id, 'merge' FROM subject_branch WHERE subject_id = s ON CONFLICT DO NOTHING;
    -- topics
    UPDATE topic SET subject_id = p_target WHERE subject_id = s;
    -- aliases: keep one per scheme
    INSERT INTO subject_alias(subject_id, scheme_id, full_name, semester, code)
      SELECT p_target, scheme_id, full_name, semester, code FROM subject_alias WHERE subject_id = s
      ON CONFLICT (scheme_id, subject_id) DO NOTHING;
    DELETE FROM subject_alias WHERE subject_id = s;
    INSERT INTO subject_merge_log(target_subject_id, source_subject_id, note) VALUES (p_target, s, 'admin merge');
    DELETE FROM subject WHERE id = s;
  END LOOP;
  -- recompute occurrence counts for the target subject's questions
  UPDATE question q SET occurrence_count = c.n
  FROM (SELECT question_id, count(DISTINCT question_paper_id) n FROM question_appearance GROUP BY question_id) c
  WHERE q.id = c.question_id AND q.topic_id IN (SELECT id FROM topic WHERE subject_id = p_target);
  RETURN jsonb_build_object('merged', array_length(p_sources,1));
END $$;
