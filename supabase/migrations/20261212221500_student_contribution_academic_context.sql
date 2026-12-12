ALTER TABLE public.student_paper_contribution
  ALTER COLUMN subject_alias_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branch(id),
  ADD COLUMN IF NOT EXISTS scheme_id UUID REFERENCES public.scheme(id),
  ADD COLUMN IF NOT EXISTS semester SMALLINT,
  ADD COLUMN IF NOT EXISTS custom_subject_name VARCHAR(200);

UPDATE public.student_paper_contribution contribution
SET branch_id = subject.branch_id,
	scheme_id = alias.scheme_id,
	semester = alias.semester
FROM public.subject_alias alias
JOIN public.subject subject ON subject.id = alias.subject_id
WHERE contribution.subject_alias_id = alias.id
  AND (contribution.branch_id IS NULL OR contribution.scheme_id IS NULL OR contribution.semester IS NULL);

ALTER TABLE public.student_paper_contribution
  ALTER COLUMN branch_id SET NOT NULL,
  ALTER COLUMN scheme_id SET NOT NULL,
  ALTER COLUMN semester SET NOT NULL,
  ADD CONSTRAINT student_paper_contribution_semester_check CHECK (semester BETWEEN 1 AND 10),
  ADD CONSTRAINT student_paper_contribution_subject_source_check CHECK (
	(subject_alias_id IS NOT NULL AND custom_subject_name IS NULL)
	OR (subject_alias_id IS NULL AND custom_subject_name IS NOT NULL AND length(trim(custom_subject_name)) > 0)
  );

CREATE INDEX IF NOT EXISTS student_paper_contribution_custom_subject_idx
  ON public.student_paper_contribution (branch_id, scheme_id, semester, lower(custom_subject_name))
  WHERE subject_alias_id IS NULL;

DROP INDEX IF EXISTS public.student_paper_contribution_file_hash_idx;
CREATE UNIQUE INDEX student_paper_contribution_file_hash_idx
  ON public.student_paper_contribution (
	branch_id, scheme_id, semester, COALESCE(subject_alias_id::text, lower(custom_subject_name))
  , file_hash)
  WHERE status = 'accepted';

DROP INDEX IF EXISTS public.student_paper_contribution_metadata_idx;
CREATE UNIQUE INDEX student_paper_contribution_metadata_idx
  ON public.student_paper_contribution (
	branch_id, scheme_id, semester, COALESCE(subject_alias_id::text, lower(custom_subject_name)),
	year, lower(session), upper(exam_variant)
  )
  WHERE status = 'accepted' AND year IS NOT NULL AND session IS NOT NULL;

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
BEGIN
  IF p_uploader_id IS NULL OR p_idempotency_key IS NULL OR p_branch_id IS NULL OR p_scheme_id IS NULL
	 OR p_semester NOT BETWEEN 1 AND 10 OR p_file_hash !~ '^[0-9a-f]{64}$'
	 OR ((p_subject_alias_id IS NULL) = (NULLIF(trim(p_custom_subject_name), '') IS NULL)) THEN
	RAISE EXCEPTION 'Invalid paper contribution request';
  END IF;

  IF p_subject_alias_id IS NOT NULL AND NOT EXISTS (
	SELECT 1 FROM public.subject_alias alias
	JOIN public.subject subject ON subject.id = alias.subject_id
	JOIN public.scheme scheme ON scheme.id = alias.scheme_id
	WHERE alias.id = p_subject_alias_id AND alias.scheme_id = p_scheme_id
	  AND alias.semester = p_semester AND subject.branch_id = p_branch_id
	  AND subject.is_active = true
  ) THEN
	RAISE EXCEPTION 'Selected subject does not match the academic context';
  END IF;
  IF p_subject_alias_id IS NULL AND NOT EXISTS (
	SELECT 1 FROM public.branch branch
	JOIN public.program program ON program.id = branch.program_id
	JOIN public.scheme scheme ON scheme.program_id = program.id AND scheme.university_id = program.university_id
	WHERE branch.id = p_branch_id AND scheme.id = p_scheme_id
	  AND branch.is_active = true
  ) THEN
	RAISE EXCEPTION 'Selected academic context is invalid';
  END IF;

  v_subject_key := COALESCE(p_subject_alias_id::text, lower(trim(p_custom_subject_name)));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_uploader_id::text || ':' || p_idempotency_key::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_branch_id::text || ':' || p_scheme_id::text || ':' || p_semester::text || ':' || v_subject_key, 0));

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
  END IF;
  SELECT credits_per_paper INTO v_reward
  FROM public.paper_contribution_settings WHERE id = 1 AND enabled = true;
  IF v_reward IS NULL OR v_reward NOT IN (1, 2) THEN RAISE EXCEPTION 'Paper contributions are currently disabled'; END IF;

  IF p_subject_alias_id IS NOT NULL THEN
	SELECT id INTO v_duplicate_paper FROM public.question_paper
	WHERE subject_alias_id = p_subject_alias_id AND (
	  (file_hash IS NOT NULL AND file_hash = p_file_hash)
	  OR (p_year IS NOT NULL AND p_session IS NOT NULL AND year = p_year
		AND lower(session) = lower(p_session) AND upper(exam_variant) = upper(COALESCE(p_exam_variant, 'REGULAR')))
	) LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NULL THEN
	SELECT id INTO v_duplicate_contribution FROM public.student_paper_contribution
	WHERE branch_id = p_branch_id AND scheme_id = p_scheme_id AND semester = p_semester
	  AND COALESCE(subject_alias_id::text, lower(custom_subject_name)) = v_subject_key
	  AND status = 'accepted' AND (
		file_hash = p_file_hash OR (p_year IS NOT NULL AND p_session IS NOT NULL AND year = p_year
		  AND lower(session) = lower(p_session) AND upper(exam_variant) = upper(COALESCE(p_exam_variant, 'REGULAR')))
	  ) LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NOT NULL OR v_duplicate_contribution IS NOT NULL THEN
	IF v_existing.id IS NOT NULL THEN
	  UPDATE public.student_paper_contribution SET year=p_year, session=p_session,
		exam_variant=upper(COALESCE(p_exam_variant, 'REGULAR')), file_name=left(p_file_name,255),
		storage_path=NULL, file_hash=p_file_hash, extracted_metadata=COALESCE(p_metadata,'{}'::jsonb),
		status='duplicate', duplicate_question_paper_id=v_duplicate_paper,
		duplicate_contribution_id=v_duplicate_contribution, failure_detail=NULL, credits_awarded=0
	  WHERE id=v_existing.id RETURNING * INTO v_inserted;
	ELSE
	  INSERT INTO public.student_paper_contribution (uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,
		custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,extracted_metadata,status,
		duplicate_question_paper_id,duplicate_contribution_id)
	  VALUES (p_uploader_id,p_idempotency_key,p_subject_alias_id,p_branch_id,p_scheme_id,p_semester,
		NULLIF(trim(p_custom_subject_name),''),p_year,p_session,upper(COALESCE(p_exam_variant,'REGULAR')),
		left(p_file_name,255),NULL,p_file_hash,COALESCE(p_metadata,'{}'::jsonb),'duplicate',v_duplicate_paper,v_duplicate_contribution)
	  RETURNING * INTO v_inserted;
	END IF;
	RETURN jsonb_build_object('status','duplicate','contribution_id',v_inserted.id,'credits_awarded',0);
  END IF;

  IF p_storage_path IS NULL OR p_file_name IS NULL OR p_year IS NULL OR p_session IS NULL THEN
	RAISE EXCEPTION 'Paper file or required header metadata is missing';
  END IF;

  IF v_existing.id IS NOT NULL THEN
	UPDATE public.student_paper_contribution SET year=p_year,session=p_session,
	  exam_variant=upper(COALESCE(p_exam_variant,'REGULAR')),file_name=left(p_file_name,255),storage_path=p_storage_path,
	  file_hash=p_file_hash,extracted_metadata=COALESCE(p_metadata,'{}'::jsonb),status='accepted',
	  duplicate_question_paper_id=NULL,duplicate_contribution_id=NULL,failure_detail=NULL,credits_awarded=v_reward
	WHERE id=v_existing.id RETURNING * INTO v_inserted;
  ELSE
	INSERT INTO public.student_paper_contribution (uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,
	  custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,extracted_metadata,status,credits_awarded)
	VALUES (p_uploader_id,p_idempotency_key,p_subject_alias_id,p_branch_id,p_scheme_id,p_semester,
	  NULLIF(trim(p_custom_subject_name),''),p_year,p_session,upper(COALESCE(p_exam_variant,'REGULAR')),
	  left(p_file_name,255),p_storage_path,p_file_hash,COALESCE(p_metadata,'{}'::jsonb),'accepted',v_reward)
	RETURNING * INTO v_inserted;
  END IF;

  INSERT INTO public.user_search_credit (user_id,balance,included_granted,updated_at)
  VALUES (p_uploader_id,v_reward,0,now())
  ON CONFLICT (user_id) DO UPDATE SET balance=public.user_search_credit.balance+EXCLUDED.balance,updated_at=now()
  RETURNING balance INTO v_balance;

  RETURN jsonb_build_object('status','accepted','contribution_id',v_inserted.id,'credits_awarded',v_reward,'balance',v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, UUID, UUID, SMALLINT, TEXT, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, UUID, UUID, SMALLINT, TEXT, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) TO service_role;
