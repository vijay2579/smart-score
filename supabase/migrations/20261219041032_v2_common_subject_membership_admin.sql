-- Common-subject branch membership, student contribution validation, and admin controls.
-- This is additive: prior migrations are intentionally left unchanged.

-- The app may read branch membership for subject selection, but clients must not
-- write memberships directly. All edits go through the admin-checked RPC below.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.subject_branch FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.subject_branch TO anon, authenticated;
DROP POLICY IF EXISTS admin_read_subject_branch ON public.subject_branch;
DROP POLICY IF EXISTS subject_branch_read_authenticated ON public.subject_branch;
CREATE POLICY subject_branch_read_authenticated ON public.subject_branch
  FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.admin_set_subject_manual_branches(
  p_subject_id UUID,
  p_branch_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_program_id UUID;
  v_branch_ids UUID[] := ARRAY[]::UUID[];
  v_invalid_count INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_subject_id IS NULL THEN
    RAISE EXCEPTION 'Subject is required';
  END IF;
  SELECT program_id INTO v_program_id FROM public.subject WHERE id = p_subject_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject not found';
  END IF;

		SELECT COALESCE(array_agg(DISTINCT selected.branch_id), ARRAY[]::UUID[])
		  INTO v_branch_ids
		FROM unnest(COALESCE(p_branch_ids, ARRAY[]::UUID[])) AS selected(branch_id);

  SELECT count(*) INTO v_invalid_count
  FROM unnest(v_branch_ids) AS selected(branch_id)
  LEFT JOIN public.branch b ON b.id = selected.branch_id
  WHERE b.id IS NULL OR b.program_id <> v_program_id OR b.is_active IS DISTINCT FROM TRUE;
  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Every selected branch must be active and belong to the subject program';
  END IF;

  DELETE FROM public.subject_branch sb
  WHERE sb.subject_id = p_subject_id
    AND sb.source = 'manual'
    AND NOT (sb.branch_id = ANY(v_branch_ids));

  INSERT INTO public.subject_branch(subject_id, branch_id, source)
  SELECT p_subject_id, selected.branch_id, 'manual'
  FROM unnest(v_branch_ids) AS selected(branch_id)
  ON CONFLICT (subject_id, branch_id) DO NOTHING;

  RETURN jsonb_build_object('subject_id', p_subject_id, 'manual_branch_ids', to_jsonb(v_branch_ids));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_subject_manual_branches(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_subject_manual_branches(UUID, UUID[]) TO authenticated;

-- Admin-only merge. Alias rows are re-parented in place so paper and contribution
-- foreign keys remain valid; aliases with conflicting scheme/code identities are
-- rejected rather than silently discarded.
CREATE OR REPLACE FUNCTION public.admin_merge_subjects(p_target UUID, p_sources UUID[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_source UUID;
  v_target_program UUID;
  v_target_university UUID;
  v_merged INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_target IS NULL OR p_sources IS NULL OR cardinality(p_sources) = 0 THEN
    RAISE EXCEPTION 'Choose a target subject and at least one source subject';
  END IF;
  IF p_target = ANY(p_sources) OR array_position(p_sources, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'The target cannot also be a source and source IDs cannot be null';
  END IF;
		IF cardinality(p_sources) <> (SELECT count(DISTINCT source_id) FROM unnest(p_sources) AS source_ids(source_id)) THEN
		  RAISE EXCEPTION 'Duplicate source subject IDs are not allowed';
		END IF;

  SELECT program_id, university_id INTO v_target_program, v_target_university
  FROM public.subject WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target subject not found'; END IF;

		FOREACH v_source IN ARRAY p_sources LOOP
		  PERFORM 1 FROM public.subject WHERE id = v_source FOR UPDATE;
		  IF NOT FOUND THEN
			RAISE EXCEPTION 'Source subject % not found', v_source;
		  END IF;
    IF NOT EXISTS (SELECT 1 FROM public.subject WHERE id = v_source AND program_id = v_target_program AND university_id = v_target_university) THEN
      RAISE EXCEPTION 'Subjects must belong to the same university and program';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.subject_alias source_alias
      JOIN public.subject_alias target_alias
        ON target_alias.subject_id = p_target
       AND target_alias.scheme_id = source_alias.scheme_id
       AND upper(regexp_replace(target_alias.code, '[^a-zA-Z0-9]', '', 'g')) = upper(regexp_replace(source_alias.code, '[^a-zA-Z0-9]', '', 'g'))
      WHERE source_alias.subject_id = v_source AND source_alias.code IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Source and target contain the same scheme/code alias; resolve that alias before merging';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.subscription s
      JOIN public.subscription t ON t.user_id = s.user_id AND t.subject_id = p_target
      WHERE s.subject_id = v_source
    ) THEN RAISE EXCEPTION 'A user has subscriptions to both subjects; resolve the duplicate subscription before merging'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.payment_order_item s
      JOIN public.payment_order_item t ON t.payment_order_id = s.payment_order_id AND t.subject_id = p_target
      WHERE s.subject_id = v_source
    ) THEN RAISE EXCEPTION 'An order contains both subjects; resolve the duplicate order items before merging'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.model_question_paper s
      JOIN public.model_question_paper t ON t.paper_number = s.paper_number AND t.subject_id = p_target
      WHERE s.subject_id = v_source
    ) THEN RAISE EXCEPTION 'Both subjects have a generated paper with the same number; resolve the duplicate before merging'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.prediction_retrospective_report s
      JOIN public.prediction_retrospective_report t
        ON t.scheme_key = s.scheme_key AND t.latest_paper_id = s.latest_paper_id AND t.subject_id = p_target
      WHERE s.subject_id = v_source
    ) THEN RAISE EXCEPTION 'Both subjects have the same prediction report cache key; resolve it before merging'; END IF;

    INSERT INTO public.subject_branch(subject_id, branch_id, source)
    SELECT p_target, branch_id, 'merge'
    FROM public.subject_branch WHERE subject_id = v_source
    ON CONFLICT (subject_id, branch_id) DO NOTHING;

    UPDATE public.topic SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.subject_alias SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.payment_order SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.payment_order_item SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.subscription SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.syllabus_search_report SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.model_question_paper SET subject_id = p_target WHERE subject_id = v_source;
    UPDATE public.prediction_retrospective_report SET subject_id = p_target WHERE subject_id = v_source;

    -- Pricing is one row per subject. Keep the target's current rule when both
    -- subjects have one; otherwise carry the source rule over to the target.
    UPDATE public.subject_pricing SET subject_id = p_target
    WHERE subject_id = v_source
      AND NOT EXISTS (SELECT 1 FROM public.subject_pricing WHERE subject_id = p_target);
    DELETE FROM public.subject_pricing WHERE subject_id = v_source;

    INSERT INTO public.subject_merge_log(target_subject_id, source_subject_id, note)
    VALUES (p_target, v_source, 'admin merge');
    DELETE FROM public.subject WHERE id = v_source;
    v_merged := v_merged + 1;
  END LOOP;

  UPDATE public.question q SET occurrence_count = c.n
  FROM (
    SELECT question_id, count(DISTINCT question_paper_id) n
    FROM public.question_appearance GROUP BY question_id
  ) c
  WHERE q.id = c.question_id
    AND q.topic_id IN (SELECT id FROM public.topic WHERE subject_id = p_target);

  RETURN jsonb_build_object('merged', v_merged, 'target_subject_id', p_target);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.finalize_student_paper_contribution(
  p_uploader_id UUID,
  p_idempotency_key UUID,
  p_subject_alias_id UUID,
  p_branch_id UUID,
  p_scheme_id UUID,
  p_semester SMALLINT,
  p_custom_subject_name TEXT,
  p_file_name TEXT,
  p_storage_path TEXT,
  p_file_hash TEXT,
  p_metadata JSONB,
  p_year SMALLINT,
  p_session TEXT,
  p_exam_variant TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.student_paper_contribution%ROWTYPE;
  v_duplicate_contribution UUID;
  v_duplicate_paper UUID;
  v_reward SMALLINT;
  v_inserted public.student_paper_contribution%ROWTYPE;
  v_balance INTEGER;
  v_subject_key TEXT;
  v_matching_alias_id UUID;
  v_new_contribution_id UUID;
  v_subject_id UUID;
BEGIN
  IF p_uploader_id IS NULL OR p_idempotency_key IS NULL OR p_branch_id IS NULL OR p_scheme_id IS NULL
	 OR p_semester IS NULL OR p_semester NOT BETWEEN 1 AND 10
	 OR p_file_hash IS NULL OR p_file_hash !~ '^[0-9a-f]{64}$'
	 OR ((p_subject_alias_id IS NULL) = (NULLIF(trim(p_custom_subject_name), '') IS NULL)) THEN
	RAISE EXCEPTION 'Invalid paper contribution request';
  END IF;

  IF p_subject_alias_id IS NOT NULL AND NOT EXISTS (
	SELECT 1 FROM public.subject_alias alias
	JOIN public.subject subject ON subject.id = alias.subject_id
	WHERE alias.id = p_subject_alias_id AND alias.scheme_id = p_scheme_id
	  AND alias.semester = p_semester AND EXISTS (SELECT 1 FROM public.subject_branch membership WHERE membership.subject_id = subject.id AND membership.branch_id = p_branch_id)
	  AND subject.is_active = true
  ) THEN
	RAISE EXCEPTION 'Selected subject does not match the academic context';
  END IF;
  IF p_subject_alias_id IS NULL AND NOT EXISTS (
	SELECT 1 FROM public.branch branch
	JOIN public.program program ON program.id = branch.program_id
	JOIN public.scheme scheme ON scheme.program_id = program.id AND scheme.university_id = program.university_id
	WHERE branch.id = p_branch_id AND scheme.id = p_scheme_id AND branch.is_active = true
  ) THEN
	RAISE EXCEPTION 'Selected academic context is invalid';
  END IF;

  v_subject_key := COALESCE(p_subject_alias_id::text, lower(trim(p_custom_subject_name)));
  IF p_subject_alias_id IS NOT NULL THEN
    SELECT subject_id INTO v_subject_id FROM public.subject_alias WHERE id = p_subject_alias_id;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_uploader_id::text || ':' || p_idempotency_key::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(COALESCE(v_subject_id::text, p_branch_id::text) || ':' || p_scheme_id::text || ':' || p_semester::text || ':' || COALESCE(v_subject_id::text, v_subject_key), 0));

  SELECT * INTO v_existing
  FROM public.student_paper_contribution
  WHERE uploader_id = p_uploader_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
	IF v_existing.branch_id <> p_branch_id OR v_existing.scheme_id <> p_scheme_id OR v_existing.semester <> p_semester
	   OR COALESCE(v_existing.subject_alias_id::text, lower(v_existing.custom_subject_name)) <> v_subject_key THEN
	  RAISE EXCEPTION 'Idempotency key cannot be reused for another subject';
	END IF;
	IF v_existing.file_hash <> p_file_hash THEN
	  RAISE EXCEPTION 'Idempotency key cannot be reused for another file';
	END IF;
	IF v_existing.status <> 'failed' THEN
	  RETURN jsonb_build_object('status', v_existing.status, 'contribution_id', v_existing.id,
		'credits_awarded', v_existing.credits_awarded, 'idempotent_replay', true);
	END IF;
  END IF;

  IF p_subject_alias_id IS NOT NULL THEN
	PERFORM pg_advisory_xact_lock(hashtextextended(p_subject_alias_id::text, 0));
	SELECT id INTO v_duplicate_paper FROM public.question_paper
	WHERE subject_alias_id IN (SELECT id FROM public.subject_alias WHERE subject_id = v_subject_id AND scheme_id = p_scheme_id AND semester = p_semester) AND (
	  (file_hash IS NOT NULL AND file_hash = p_file_hash)
	  OR (p_year IS NOT NULL AND p_session IS NOT NULL AND year = p_year
		AND lower(session) = lower(p_session) AND upper(exam_variant) = upper(COALESCE(p_exam_variant, 'REGULAR')))
	) LIMIT 1;
  ELSE
	FOR v_matching_alias_id IN
	  SELECT alias.id FROM public.subject_alias alias
	  JOIN public.subject subject ON subject.id=alias.subject_id
	  WHERE alias.scheme_id=p_scheme_id AND alias.semester=p_semester AND EXISTS (SELECT 1 FROM public.subject_branch membership WHERE membership.subject_id=subject.id AND membership.branch_id=p_branch_id)
		AND (lower(trim(subject.full_name))=lower(trim(p_custom_subject_name))
		  OR lower(trim(subject.canonical_name))=lower(trim(p_custom_subject_name)))
	  ORDER BY alias.id
	LOOP
	  PERFORM pg_advisory_xact_lock(hashtextextended(v_matching_alias_id::text, 0));
	END LOOP;
	SELECT paper.id INTO v_duplicate_paper
	FROM public.question_paper paper
	JOIN public.subject_alias alias ON alias.id=paper.subject_alias_id
	JOIN public.subject subject ON subject.id=alias.subject_id
	WHERE alias.scheme_id=p_scheme_id AND alias.semester=p_semester AND EXISTS (SELECT 1 FROM public.subject_branch membership WHERE membership.subject_id=subject.id AND membership.branch_id=p_branch_id)
	  AND (lower(trim(subject.full_name))=lower(trim(p_custom_subject_name))
		OR lower(trim(subject.canonical_name))=lower(trim(p_custom_subject_name)))
	  AND ((paper.file_hash IS NOT NULL AND paper.file_hash=p_file_hash)
		OR (p_year IS NOT NULL AND p_session IS NOT NULL AND paper.year=p_year
		  AND lower(paper.session)=lower(p_session) AND upper(paper.exam_variant)=upper(COALESCE(p_exam_variant,'REGULAR'))))
	LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NULL THEN
	SELECT contribution.id INTO v_duplicate_contribution
	FROM public.student_paper_contribution contribution
	LEFT JOIN public.subject_alias alias ON alias.id=contribution.subject_alias_id
	LEFT JOIN public.subject subject ON subject.id=alias.subject_id
	WHERE contribution.scheme_id=p_scheme_id AND contribution.semester=p_semester
	      AND ((p_subject_alias_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.subject_alias candidate_alias WHERE candidate_alias.id=contribution.subject_alias_id AND candidate_alias.subject_id=v_subject_id))
	        OR (p_subject_alias_id IS NULL AND contribution.branch_id=p_branch_id))
	  AND contribution.status IN ('accepted','pending')
	  AND (contribution.uploader_id<>p_uploader_id OR contribution.idempotency_key<>p_idempotency_key)
	  AND (COALESCE(contribution.subject_alias_id::text,lower(contribution.custom_subject_name))=v_subject_key
	          OR (p_subject_alias_id IS NOT NULL AND contribution.subject_alias_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.subject_alias candidate_alias WHERE candidate_alias.id=contribution.subject_alias_id AND candidate_alias.subject_id=v_subject_id))
			OR (p_subject_alias_id IS NULL AND contribution.subject_alias_id IS NOT NULL
			  AND (lower(trim(subject.full_name))=lower(trim(p_custom_subject_name))
				OR lower(trim(subject.canonical_name))=lower(trim(p_custom_subject_name))))
			OR (p_subject_alias_id IS NOT NULL AND contribution.subject_alias_id IS NULL AND EXISTS (
			  SELECT 1 FROM public.subject_alias selected_alias
			  JOIN public.subject selected_subject ON selected_subject.id=selected_alias.subject_id
			  WHERE selected_alias.id=p_subject_alias_id
				AND lower(trim(contribution.custom_subject_name)) IN
				  (lower(trim(selected_subject.full_name)),lower(trim(selected_subject.canonical_name))))))
	  AND (contribution.file_hash=p_file_hash OR (p_year IS NOT NULL AND p_session IS NOT NULL AND contribution.year=p_year
			AND lower(contribution.session)=lower(p_session) AND upper(contribution.exam_variant)=upper(COALESCE(p_exam_variant,'REGULAR'))))
	LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NOT NULL OR v_duplicate_contribution IS NOT NULL THEN
	IF v_existing.id IS NOT NULL THEN
	  UPDATE public.student_paper_contribution SET year=p_year, session=p_session,
		exam_variant=upper(COALESCE(p_exam_variant, 'REGULAR')), file_name=left(p_file_name,255),
		storage_path=NULL, file_hash=p_file_hash, extracted_metadata=COALESCE(p_metadata,'{}'::jsonb),
		status='duplicate', duplicate_question_paper_id=v_duplicate_paper,
		duplicate_contribution_id=v_duplicate_contribution, failure_detail=NULL, credits_awarded=0
	  WHERE id=v_existing.id;
	  v_inserted.id := v_existing.id;
	ELSE
	  v_new_contribution_id := gen_random_uuid();
	  INSERT INTO public.student_paper_contribution (id,uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,
		custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,extracted_metadata,status,
		duplicate_question_paper_id,duplicate_contribution_id)
	  VALUES (v_new_contribution_id,p_uploader_id,p_idempotency_key,p_subject_alias_id,p_branch_id,p_scheme_id,p_semester,
		NULLIF(trim(p_custom_subject_name),''),p_year,p_session,upper(COALESCE(p_exam_variant,'REGULAR')),
		left(p_file_name,255),NULL,p_file_hash,COALESCE(p_metadata,'{}'::jsonb),'duplicate',v_duplicate_paper,v_duplicate_contribution);
	  v_inserted.id := v_new_contribution_id;
	END IF;
	RETURN jsonb_build_object('status','duplicate','contribution_id',v_inserted.id,'credits_awarded',0);
  END IF;

  IF p_storage_path IS NULL OR p_file_name IS NULL OR p_year IS NULL OR p_session IS NULL THEN
	RAISE EXCEPTION 'Paper file or required header metadata is missing';
  END IF;

  IF p_subject_alias_id IS NULL THEN
	IF v_existing.id IS NOT NULL THEN
	  UPDATE public.student_paper_contribution SET year=p_year,session=p_session,
		exam_variant=upper(COALESCE(p_exam_variant,'REGULAR')),file_name=left(p_file_name,255),storage_path=p_storage_path,
		file_hash=p_file_hash,extracted_metadata=COALESCE(p_metadata,'{}'::jsonb),status='pending',
		duplicate_question_paper_id=NULL,duplicate_contribution_id=NULL,failure_detail=NULL,credits_awarded=0
	  WHERE id=v_existing.id;
	  v_inserted.id := v_existing.id;
	ELSE
	  v_new_contribution_id := gen_random_uuid();
	  INSERT INTO public.student_paper_contribution (id,uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,
		custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,extracted_metadata,status,credits_awarded)
	  VALUES (v_new_contribution_id,p_uploader_id,p_idempotency_key,NULL,p_branch_id,p_scheme_id,p_semester,
		NULLIF(trim(p_custom_subject_name),''),p_year,p_session,upper(COALESCE(p_exam_variant,'REGULAR')),
		left(p_file_name,255),p_storage_path,p_file_hash,COALESCE(p_metadata,'{}'::jsonb),'pending',0);
	  v_inserted.id := v_new_contribution_id;
	END IF;
	RETURN jsonb_build_object('status','pending','contribution_id',v_inserted.id,'credits_awarded',0);
  END IF;

  v_reward := (SELECT credits_per_paper
    FROM public.paper_contribution_settings WHERE id = 1 AND enabled = true);
  IF v_reward IS NULL OR v_reward NOT IN (1, 2) THEN RAISE EXCEPTION 'Paper contributions are currently disabled'; END IF;

  IF v_existing.id IS NOT NULL THEN
	UPDATE public.student_paper_contribution SET year=p_year,session=p_session,
	  exam_variant=upper(COALESCE(p_exam_variant,'REGULAR')),file_name=left(p_file_name,255),storage_path=p_storage_path,
	  file_hash=p_file_hash,extracted_metadata=COALESCE(p_metadata,'{}'::jsonb),status='accepted',
	  duplicate_question_paper_id=NULL,duplicate_contribution_id=NULL,failure_detail=NULL,credits_awarded=v_reward
	WHERE id=v_existing.id;
	v_inserted.id := v_existing.id;
  ELSE
	v_new_contribution_id := gen_random_uuid();
	INSERT INTO public.student_paper_contribution (id,uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,
	  custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,extracted_metadata,status,credits_awarded)
	VALUES (v_new_contribution_id,p_uploader_id,p_idempotency_key,p_subject_alias_id,p_branch_id,p_scheme_id,p_semester,
	  NULLIF(trim(p_custom_subject_name),''),p_year,p_session,upper(COALESCE(p_exam_variant,'REGULAR')),
	  left(p_file_name,255),p_storage_path,p_file_hash,COALESCE(p_metadata,'{}'::jsonb),'accepted',v_reward);
	v_inserted.id := v_new_contribution_id;
  END IF;

  INSERT INTO public.user_search_credit (user_id,balance,included_granted,updated_at)
  VALUES (p_uploader_id,v_reward,0,now())
  ON CONFLICT (user_id) DO UPDATE SET balance=public.user_search_credit.balance+EXCLUDED.balance,updated_at=now();
  v_balance := (SELECT balance FROM public.user_search_credit WHERE user_id=p_uploader_id);

  RETURN jsonb_build_object('status','accepted','contribution_id',v_inserted.id,'credits_awarded',v_reward,'balance',v_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_student_paper_contribution(
  p_contribution_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contribution public.student_paper_contribution%ROWTYPE;
  v_duplicate_contribution UUID;
  v_duplicate_paper UUID;
  v_reward SMALLINT;
  v_balance INTEGER;
  v_subject_key TEXT;
  v_matching_alias_id UUID;
  v_subject_id UUID;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Administrator access required'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'Invalid review decision'; END IF;

  SELECT * INTO v_contribution
  FROM public.student_paper_contribution
  WHERE id = p_contribution_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paper contribution not found'; END IF;
  IF v_contribution.subject_alias_id IS NOT NULL THEN
    SELECT subject_id INTO v_subject_id FROM public.subject_alias WHERE id = v_contribution.subject_alias_id;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
	COALESCE(v_subject_id::text, v_contribution.branch_id::text) || ':' || v_contribution.scheme_id::text || ':' || v_contribution.semester::text || ':' ||
	COALESCE(v_subject_id::text, v_contribution.subject_alias_id::text, lower(v_contribution.custom_subject_name)), 0));
  SELECT * INTO v_contribution
  FROM public.student_paper_contribution
  WHERE id = p_contribution_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paper contribution not found'; END IF;
  IF v_contribution.status <> 'pending' THEN RAISE EXCEPTION 'Only pending contributions can be reviewed'; END IF;
  v_subject_key := COALESCE(v_contribution.subject_alias_id::text, lower(v_contribution.custom_subject_name));

  IF p_decision = 'reject' THEN
    UPDATE public.student_paper_contribution
    SET status='rejected', reviewed_at=now(), reviewed_by=auth.uid()
    WHERE id=v_contribution.id;
    RETURN jsonb_build_object('status','rejected','credits_awarded',0);
  END IF;

  IF v_contribution.subject_alias_id IS NOT NULL THEN
	PERFORM pg_advisory_xact_lock(hashtextextended(v_contribution.subject_alias_id::text, 0));
	SELECT id INTO v_duplicate_paper FROM public.question_paper
	WHERE subject_alias_id IN (SELECT id FROM public.subject_alias WHERE subject_id=v_subject_id AND scheme_id=v_contribution.scheme_id AND semester=v_contribution.semester) AND (
	  (file_hash IS NOT NULL AND file_hash=v_contribution.file_hash)
	  OR (year=v_contribution.year AND lower(session)=lower(v_contribution.session)
		AND upper(exam_variant)=upper(v_contribution.exam_variant))
	) LIMIT 1;
  ELSE
	FOR v_matching_alias_id IN
	  SELECT alias.id FROM public.subject_alias alias
	  JOIN public.subject subject ON subject.id=alias.subject_id
	  WHERE alias.scheme_id=v_contribution.scheme_id AND alias.semester=v_contribution.semester
		AND EXISTS (SELECT 1 FROM public.subject_branch membership WHERE membership.subject_id=subject.id AND membership.branch_id=v_contribution.branch_id)
		AND (lower(trim(subject.full_name))=lower(trim(v_contribution.custom_subject_name))
		  OR lower(trim(subject.canonical_name))=lower(trim(v_contribution.custom_subject_name)))
	  ORDER BY alias.id
	LOOP
	  PERFORM pg_advisory_xact_lock(hashtextextended(v_matching_alias_id::text, 0));
	END LOOP;
	SELECT paper.id INTO v_duplicate_paper
	FROM public.question_paper paper
	JOIN public.subject_alias alias ON alias.id=paper.subject_alias_id
	JOIN public.subject subject ON subject.id=alias.subject_id
	WHERE alias.scheme_id=v_contribution.scheme_id AND alias.semester=v_contribution.semester
	  AND EXISTS (SELECT 1 FROM public.subject_branch membership WHERE membership.subject_id=subject.id AND membership.branch_id=v_contribution.branch_id)
	  AND (lower(trim(subject.full_name))=lower(trim(v_contribution.custom_subject_name))
		OR lower(trim(subject.canonical_name))=lower(trim(v_contribution.custom_subject_name)))
	  AND ((paper.file_hash IS NOT NULL AND paper.file_hash=v_contribution.file_hash)
		OR (paper.year=v_contribution.year AND lower(paper.session)=lower(v_contribution.session)
		  AND upper(paper.exam_variant)=upper(v_contribution.exam_variant)))
	LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NULL THEN
	SELECT contribution.id INTO v_duplicate_contribution
	FROM public.student_paper_contribution contribution
	LEFT JOIN public.subject_alias alias ON alias.id=contribution.subject_alias_id
	LEFT JOIN public.subject subject ON subject.id=alias.subject_id
	WHERE contribution.id<>v_contribution.id
	  AND contribution.scheme_id=v_contribution.scheme_id AND contribution.semester=v_contribution.semester
	  AND ((v_contribution.subject_alias_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.subject_alias candidate_alias WHERE candidate_alias.id=contribution.subject_alias_id AND candidate_alias.subject_id=v_subject_id))
	    OR (v_contribution.subject_alias_id IS NULL AND contribution.branch_id=v_contribution.branch_id))
	  AND contribution.status='accepted'
	  AND (COALESCE(contribution.subject_alias_id::text,lower(contribution.custom_subject_name))=v_subject_key
		OR (v_contribution.subject_alias_id IS NOT NULL AND contribution.subject_alias_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.subject_alias candidate_alias WHERE candidate_alias.id=contribution.subject_alias_id AND candidate_alias.subject_id=v_subject_id))
		OR (v_contribution.subject_alias_id IS NULL AND contribution.subject_alias_id IS NOT NULL
		  AND (lower(trim(subject.full_name))=lower(trim(v_contribution.custom_subject_name))
			OR lower(trim(subject.canonical_name))=lower(trim(v_contribution.custom_subject_name))))
		OR (v_contribution.subject_alias_id IS NOT NULL AND contribution.subject_alias_id IS NULL AND EXISTS (
		  SELECT 1 FROM public.subject_alias selected_alias
		  JOIN public.subject selected_subject ON selected_subject.id=selected_alias.subject_id
		  WHERE selected_alias.id=v_contribution.subject_alias_id
			AND lower(trim(contribution.custom_subject_name)) IN
			  (lower(trim(selected_subject.full_name)),lower(trim(selected_subject.canonical_name))))))
	  AND (contribution.file_hash=v_contribution.file_hash OR
		(contribution.year=v_contribution.year AND lower(contribution.session)=lower(v_contribution.session)
		  AND upper(contribution.exam_variant)=upper(v_contribution.exam_variant)))
	LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NOT NULL OR v_duplicate_contribution IS NOT NULL THEN
    UPDATE public.student_paper_contribution
    SET status='duplicate', duplicate_question_paper_id=v_duplicate_paper,
      duplicate_contribution_id=v_duplicate_contribution, credits_awarded=0,
      reviewed_at=now(), reviewed_by=auth.uid()
    WHERE id=v_contribution.id;
    RETURN jsonb_build_object('status','duplicate','credits_awarded',0);
  END IF;

  v_reward := (SELECT credits_per_paper
    FROM public.paper_contribution_settings WHERE id=1 AND enabled=true);
  IF v_reward IS NULL OR v_reward NOT IN (1,2) THEN RAISE EXCEPTION 'Paper contribution rewards are currently disabled'; END IF;

  UPDATE public.student_paper_contribution
  SET status='accepted', credits_awarded=v_reward, reviewed_at=now(), reviewed_by=auth.uid()
  WHERE id=v_contribution.id;

  INSERT INTO public.user_search_credit (user_id,balance,included_granted,updated_at)
  VALUES (v_contribution.uploader_id,v_reward,0,now())
  ON CONFLICT (user_id) DO UPDATE SET balance=public.user_search_credit.balance+EXCLUDED.balance,updated_at=now();
  v_balance := (SELECT balance FROM public.user_search_credit WHERE user_id=v_contribution.uploader_id);

  RETURN jsonb_build_object('status','accepted','credits_awarded',v_reward,'balance',v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, UUID, UUID, SMALLINT, TEXT, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, UUID, UUID, SMALLINT, TEXT, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.moderate_student_paper_contribution(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderate_student_paper_contribution(UUID, TEXT) TO authenticated, service_role;
