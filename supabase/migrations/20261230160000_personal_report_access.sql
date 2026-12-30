-- Personal saved Predicted Questions access contract.
--
-- Browser reads must use the owner-derived RPCs below.  Direct SELECT remains
-- available only to an authenticated owner who is entitled to the full report;
-- the RPCs are the only owner path for an unpaid preview.  No question-bank,
-- academic, or sharing RLS policy is changed here.

DROP POLICY IF EXISTS own_active_syllabus_search_reports
  ON public.syllabus_search_report;

CREATE POLICY own_active_syllabus_search_reports
  ON public.syllabus_search_report
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    AND is_active = true
    AND (expires_at > now()
      OR (share_token IS NOT NULL AND share_expires_at IS NULL))
    AND (
      -- Existing administrator authorization remains a full-report grant.
      public.is_admin_user()
      -- A missing/invalid master setting fails closed for priced subjects.
      OR EXISTS (
        SELECT 1
        FROM public.paywall_settings ps
        WHERE ps.id = 1
          AND ps.payments_enabled IS FALSE
      )
      -- No active pricing row preserves the existing free-subject behavior.
      OR NOT EXISTS (
        SELECT 1
        FROM public.subject_pricing sp
        WHERE sp.subject_id = syllabus_search_report.subject_id
          AND sp.is_active IS TRUE
      )
      -- Only a currently active, unexpired service-issued subscription grants
      -- the paid subject entitlement.
      OR EXISTS (
        SELECT 1
        FROM public.subscription s
        WHERE s.user_id = auth.uid()
          AND s.subject_id = syllabus_search_report.subject_id
          AND s.status = 'active'
          AND s.expires_at > now()
      )
    )
  );

-- The table is not a public report proxy.  Keep the authenticated owner grant
-- for entitled direct reads and make the browser-role boundary explicit.
REVOKE SELECT ON TABLE public.syllabus_search_report FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.syllabus_search_report TO authenticated, service_role;

-- Return only fields safe for a full own report.  In particular, this strips
-- prompts, model internals, and any future unreviewed ai_report keys.
CREATE OR REPLACE FUNCTION public.personal_report_safe_ai_report(p_ai_report jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_ai_report IS NULL OR jsonb_typeof(p_ai_report) <> 'object' THEN NULL::jsonb
    ELSE (
      SELECT jsonb_object_agg(entry.key, entry.value)
      FROM jsonb_each(p_ai_report) AS entry(key, value)
      WHERE entry.key IN (
        'headline', 'summary', 'scoreOutlook', 'priorityTopics',
        'studyPlan', 'examTips', 'gaps', 'timeCrunchSummary',
        'questionPriorities', 'studyPlans', 'examDayStrategy',
        'quickWins', 'retrieval'
      )
    )
  END;
$$;

-- A report question is an opaque JSON object in the existing table.  This
-- projection deliberately emits only the question identity/text and display
-- metadata required by the report UI.  It never emits answers, prompt/query
-- fields, or arbitrary future JSON keys.  Duplicate IDs are collapsed before
-- the six/forty cap is applied.
CREATE OR REPLACE FUNCTION public.personal_report_safe_questions(
  p_questions jsonb,
  p_limit integer
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH source AS (
    SELECT value AS raw, ordinality AS position,
           NULLIF(btrim(value->>'id'), '') AS question_id,
           NULLIF(btrim(value->>'question_text'), '') AS question_text
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_questions) = 'array' THEN p_questions ELSE '[]'::jsonb END
    ) WITH ORDINALITY
  ),
  ranked AS (
    SELECT raw, position, question_id, question_text,
           row_number() OVER (PARTITION BY question_id ORDER BY position) AS duplicate_rank
    FROM source
    WHERE question_id IS NOT NULL
      AND question_text IS NOT NULL
      AND length(question_text) <= 4000
      AND question_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  ),
  clean AS (
    SELECT jsonb_strip_nulls(jsonb_build_object(
      'id', question_id,
      'question_text', left(question_text, 4000),
      'marks', CASE
        WHEN raw->>'marks' ~ '^[0-9]+$' THEN (raw->>'marks')::integer
        ELSE NULL
      END,
      'topic_id', NULLIF(btrim(raw->>'topic_id'), ''),
      'topic_name', left(NULLIF(btrim(raw->>'topic_name'), ''), 240),
      'occurrence_count', CASE
        WHEN raw->>'occurrence_count' ~ '^[0-9]+$' THEN (raw->>'occurrence_count')::integer
        ELSE NULL
      END,
      'question_type', left(NULLIF(raw->>'question_type', ''), 80),
      'difficulty', left(NULLIF(raw->>'difficulty', ''), 80),
      'unit_number', CASE
        WHEN raw->>'unit_number' ~ '^[0-9]+$' THEN (raw->>'unit_number')::integer
        ELSE NULL
      END
    )) AS question,
    position,
    row_number() OVER (ORDER BY position) AS clean_rank
    FROM ranked
    WHERE duplicate_rank = 1
  )
  SELECT COALESCE(
    jsonb_agg(question ORDER BY position)
      FILTER (WHERE clean_rank <= GREATEST(0, LEAST(COALESCE(p_limit, 0), 40))),
    '[]'::jsonb
  )
  FROM clean;
$$;

-- Full-access predicate shared by both owner RPCs.  It intentionally treats a
-- missing/NULL payments row as enabled (fail closed) and an absent active
-- pricing row as free (the established subject-pricing semantics).
CREATE OR REPLACE FUNCTION public.personal_report_access_state(
  p_owner_id uuid,
  p_subject_id uuid,
  p_question_count integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_admin boolean := false;
  v_payments_enabled boolean := true;
  v_subject_priced boolean := false;
  v_subscription boolean := false;
  v_full_access boolean := false;
  v_total integer := GREATEST(0, LEAST(COALESCE(p_question_count, 0), 40));
BEGIN
  -- This helper is safe to call only for the current authenticated owner.
  -- The caller-side RPCs also perform the same owner check before selecting a
  -- row, so no client-provided account identifier becomes authority.
  IF v_uid IS NULL OR p_owner_id IS NULL OR v_uid <> p_owner_id THEN
    RETURN jsonb_build_object(
      'payments_enabled', true,
      'subject_priced', true,
      'has_subscription', false,
      'is_admin', false,
      'full_access', false,
      'preview_locked', true,
      'preview_limit', 6,
      'max_questions', 40,
      'total_questions', v_total,
      'returned_questions', 0,
      'subscription_required', true
    );
  END IF;

  v_admin := COALESCE(public.is_admin_user(), false);

  SELECT COALESCE(ps.payments_enabled, true)
    INTO v_payments_enabled
  FROM public.paywall_settings ps
  WHERE ps.id = 1
  LIMIT 1;

  -- No row or a NULL/invalid setting remains fail-closed as payments ON.
  v_payments_enabled := COALESCE(v_payments_enabled, true);

  SELECT EXISTS (
    SELECT 1
    FROM public.subject_pricing sp
    WHERE sp.subject_id = p_subject_id
      AND sp.is_active IS TRUE
  )
    INTO v_subject_priced;

  SELECT EXISTS (
    SELECT 1
    FROM public.subscription s
    WHERE s.user_id = v_uid
      AND s.subject_id = p_subject_id
      AND s.status = 'active'
      AND s.expires_at > now()
  )
    INTO v_subscription;

  v_full_access := v_admin
    OR NOT v_payments_enabled
    OR NOT v_subject_priced
    OR v_subscription;

  RETURN jsonb_build_object(
    'payments_enabled', v_payments_enabled,
    'subject_priced', v_subject_priced,
    'has_subscription', v_subscription,
    'is_admin', v_admin,
    'full_access', v_full_access,
    'preview_locked', (NOT v_full_access AND v_total > 6),
    'preview_limit', 6,
    'max_questions', 40,
    'total_questions', v_total,
    'returned_questions', CASE WHEN v_full_access THEN v_total ELSE LEAST(v_total, 6) END,
    'subscription_required', (v_payments_enabled AND v_subject_priced AND NOT v_subscription AND NOT v_admin)
  );
END;
$$;

-- Metadata-only list.  No questions, ai_report, summary, priority text,
-- syllabus query, share token, or extracted query payload crosses this RPC.
CREATE OR REPLACE FUNCTION public.get_my_syllabus_search_reports(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS SETOF jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_row record;
  v_total integer;
  v_access jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  FOR v_row IN
    SELECT r.id, r.user_id, r.subject_id, r.subject_name, r.headline,
           r.question_count, r.expires_at, r.created_at,
           r.questions,
           (r.share_token IS NOT NULL AND r.share_expires_at IS NULL) AS kept_while_shared
    FROM public.syllabus_search_report r
    WHERE r.user_id = v_uid
      AND r.is_active = true
      AND (r.expires_at > now()
        OR (r.share_token IS NOT NULL AND r.share_expires_at IS NULL))
    ORDER BY r.created_at DESC
    LIMIT v_limit OFFSET v_offset
  LOOP
    -- Count the sanitized distinct population internally; no question-bearing
    -- value is included in the returned list row.
    v_total := jsonb_array_length(public.personal_report_safe_questions(v_row.questions, 40));
    v_access := public.personal_report_access_state(v_uid, v_row.subject_id, v_total);

    RETURN NEXT jsonb_build_object(
      'id', v_row.id,
      'subject_id', v_row.subject_id,
      'subject_name', v_row.subject_name,
      'headline', v_row.headline,
      'question_count', v_total,
      'expires_at', v_row.expires_at,
      'created_at', v_row.created_at,
      'kept_while_shared', COALESCE(v_row.kept_while_shared, false),
      'access', v_access
    );
  END LOOP;
END;
$$;

-- Owner detail.  The report row is selected using auth.uid(), not a client
-- userId.  Unpaid priced owners receive six distinct sanitized questions and
-- NULL analytics; full AI analytics are emitted only for full-eligible access.
CREATE OR REPLACE FUNCTION public.get_my_syllabus_search_report(p_report_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.syllabus_search_report%ROWTYPE;
  v_all_questions jsonb;
  v_total integer;
  v_access jsonb;
  v_full_access boolean;
  v_return_limit integer;
  v_questions jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_report_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT r.*
    INTO v_row
  FROM public.syllabus_search_report r
  WHERE r.id = p_report_id
    AND r.user_id = v_uid
    AND r.is_active = true
    AND (r.expires_at > now()
      OR (r.share_token IS NOT NULL AND r.share_expires_at IS NULL))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Count the same sanitized, de-duplicated question population that can be
  -- returned; this avoids a client-facing lifetime/duplicate occurrence count.
  v_all_questions := public.personal_report_safe_questions(v_row.questions, 40);
  v_total := jsonb_array_length(v_all_questions);
  v_access := public.personal_report_access_state(v_uid, v_row.subject_id, v_total);
  v_full_access := COALESCE((v_access->>'full_access')::boolean, false);
  v_return_limit := CASE WHEN v_full_access THEN 40 ELSE 6 END;
  v_questions := public.personal_report_safe_questions(v_row.questions, v_return_limit);

  -- Keep the detail contract flat and stable for the generator response and
  -- browser normalizer; the nested access object is an internal calculation.
  RETURN jsonb_build_object(
    'id', v_row.id,
    'subject_id', v_row.subject_id,
    'subject_name', v_row.subject_name,
    'headline', v_row.headline,
    'syllabus_text', v_row.syllabus_text,
    'extracted_topics', COALESCE(v_row.extracted_topics, ARRAY[]::text[]),
    'extracted_keywords', COALESCE(v_row.extracted_keywords, ARRAY[]::text[]),
    'question_count', v_total,
    'questions', v_questions,
    'ai_report', CASE
      WHEN v_full_access THEN public.personal_report_safe_ai_report(v_row.ai_report)
      ELSE NULL::jsonb
    END,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at,
    'model_used', v_row.model_used,
    'kept_while_shared', (v_row.share_token IS NOT NULL AND v_row.share_expires_at IS NULL),
    'preview_locked', COALESCE((v_access->>'preview_locked')::boolean, true),
    'total_questions', COALESCE((v_access->>'total_questions')::integer, v_total),
    'returned_questions', jsonb_array_length(v_questions),
    'preview_limit', COALESCE((v_access->>'preview_limit')::integer, 6),
    'max_questions', COALESCE((v_access->>'max_questions')::integer, 40),
    'payments_enabled', COALESCE((v_access->>'payments_enabled')::boolean, true),
    'subject_priced', COALESCE((v_access->>'subject_priced')::boolean, true),
    'has_subscription', COALESCE((v_access->>'has_subscription')::boolean, false),
    'is_admin', COALESCE((v_access->>'is_admin')::boolean, false),
    'full_access', v_full_access,
    'subscription_required', COALESCE((v_access->>'subscription_required')::boolean, true)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.personal_report_safe_ai_report(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.personal_report_safe_questions(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.personal_report_access_state(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_syllabus_search_reports(integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_syllabus_search_report(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_my_syllabus_search_reports(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_syllabus_search_report(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_my_syllabus_search_reports(integer, integer) IS
  'Owner-derived metadata-only list for saved Predicted Questions reports; never returns ai_report or questions.';
COMMENT ON FUNCTION public.get_my_syllabus_search_report(uuid) IS
  'Owner-derived saved report projection; unpaid priced owners receive six sanitized questions and no AI analytics.';
