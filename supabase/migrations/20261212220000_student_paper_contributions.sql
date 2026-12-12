CREATE TABLE IF NOT EXISTS public.paper_contribution_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT false,
  credits_per_paper SMALLINT NOT NULL DEFAULT 1 CHECK (credits_per_paper IN (1, 2)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.paper_contribution_settings (id, enabled, credits_per_paper)
VALUES (1, false, 1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.student_paper_contribution (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploader_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  idempotency_key UUID NOT NULL,
  subject_alias_id UUID NOT NULL REFERENCES public.subject_alias(id),
  year SMALLINT,
  session TEXT,
  exam_variant TEXT NOT NULL DEFAULT 'REGULAR',
  file_name VARCHAR(255) NOT NULL,
  storage_path TEXT,
  file_hash VARCHAR(64) NOT NULL,
  extracted_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'duplicate', 'failed')),
  duplicate_question_paper_id UUID REFERENCES public.question_paper(id) ON DELETE SET NULL,
  duplicate_contribution_id UUID REFERENCES public.student_paper_contribution(id) ON DELETE SET NULL,
  failure_detail TEXT,
  credits_awarded SMALLINT NOT NULL DEFAULT 0 CHECK (credits_awarded >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (uploader_id, idempotency_key)
);

CREATE OR REPLACE FUNCTION public.lock_question_paper_contribution_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.subject_alias_id::text, 0));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lock_question_paper_contribution_check ON public.question_paper;
CREATE TRIGGER lock_question_paper_contribution_check
  BEFORE INSERT ON public.question_paper
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_question_paper_contribution_check();

CREATE INDEX IF NOT EXISTS student_paper_contribution_created_idx
  ON public.student_paper_contribution (created_at DESC);
CREATE INDEX IF NOT EXISTS student_paper_contribution_subject_idx
  ON public.student_paper_contribution (subject_alias_id, created_at DESC);
CREATE INDEX IF NOT EXISTS student_paper_contribution_uploader_idx
  ON public.student_paper_contribution (uploader_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS student_paper_contribution_file_hash_idx
  ON public.student_paper_contribution (subject_alias_id, file_hash)
  WHERE status = 'accepted';
CREATE UNIQUE INDEX IF NOT EXISTS student_paper_contribution_metadata_idx
  ON public.student_paper_contribution (subject_alias_id, year, lower(session), upper(exam_variant))
  WHERE status = 'accepted' AND year IS NOT NULL AND session IS NOT NULL;

ALTER TABLE public.paper_contribution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_paper_contribution ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.paper_contribution_settings TO authenticated;
GRANT SELECT ON public.student_paper_contribution TO authenticated;
GRANT ALL ON public.paper_contribution_settings TO service_role;
GRANT ALL ON public.student_paper_contribution TO service_role;

DROP POLICY IF EXISTS "read_paper_contribution_settings" ON public.paper_contribution_settings;
CREATE POLICY "read_paper_contribution_settings"
  ON public.paper_contribution_settings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin_manage_paper_contribution_settings" ON public.paper_contribution_settings;
CREATE POLICY "admin_manage_paper_contribution_settings"
  ON public.paper_contribution_settings FOR ALL TO authenticated
  USING (public.is_admin_user()) WITH CHECK (public.is_admin_user());
DROP POLICY IF EXISTS "admin_read_student_paper_contributions" ON public.student_paper_contribution;
CREATE POLICY "admin_read_student_paper_contributions"
  ON public.student_paper_contribution FOR SELECT TO authenticated
  USING (public.is_admin_user());

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-paper-contributions',
  'student-paper-contributions',
  false,
  26214400,
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = ARRAY['application/pdf']::text[];

DROP POLICY IF EXISTS "admin_read_student_paper_contribution_files" ON storage.objects;
CREATE POLICY "admin_read_student_paper_contribution_files"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'student-paper-contributions' AND public.is_admin_user());

CREATE OR REPLACE FUNCTION public.finalize_student_paper_contribution(
  p_uploader_id UUID,
  p_idempotency_key UUID,
  p_subject_alias_id UUID,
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
BEGIN
  IF p_uploader_id IS NULL OR p_idempotency_key IS NULL OR p_subject_alias_id IS NULL
	 OR p_file_hash !~ '^[0-9a-f]{64}$' THEN
	RAISE EXCEPTION 'Invalid paper contribution request';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_uploader_id::text || ':' || p_idempotency_key::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_subject_alias_id::text, 0));

  SELECT * INTO v_existing
  FROM public.student_paper_contribution
  WHERE uploader_id = p_uploader_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
	IF v_existing.subject_alias_id <> p_subject_alias_id THEN
	  RAISE EXCEPTION 'Idempotency key cannot be reused for another subject';
	END IF;
	IF v_existing.file_hash <> p_file_hash THEN
	  RAISE EXCEPTION 'Idempotency key cannot be reused for another file';
	END IF;
	IF v_existing.status <> 'failed' THEN
	  RETURN jsonb_build_object(
		'status', v_existing.status,
		'contribution_id', v_existing.id,
		'credits_awarded', v_existing.credits_awarded,
		'idempotent_replay', true
	  );
	END IF;
  END IF;

  SELECT credits_per_paper INTO v_reward
  FROM public.paper_contribution_settings
  WHERE id = 1 AND enabled = true;
  IF v_reward IS NULL OR v_reward NOT IN (1, 2) THEN
	RAISE EXCEPTION 'Paper contributions are currently disabled';
  END IF;

  SELECT id INTO v_duplicate_paper
  FROM public.question_paper
  WHERE subject_alias_id = p_subject_alias_id
	AND (
	  (file_hash IS NOT NULL AND file_hash = p_file_hash)
	  OR (p_year IS NOT NULL AND p_session IS NOT NULL
		  AND year = p_year AND lower(session) = lower(p_session)
		  AND upper(exam_variant) = upper(COALESCE(p_exam_variant, 'REGULAR')))
	)
  LIMIT 1;

  IF v_duplicate_paper IS NULL THEN
	SELECT id INTO v_duplicate_contribution
	FROM public.student_paper_contribution
	WHERE subject_alias_id = p_subject_alias_id
	  AND status = 'accepted'
	  AND (
		file_hash = p_file_hash
		OR (p_year IS NOT NULL AND p_session IS NOT NULL
			AND year = p_year AND lower(session) = lower(p_session)
			AND upper(exam_variant) = upper(COALESCE(p_exam_variant, 'REGULAR')))
	  )
	LIMIT 1;
  END IF;

  IF v_duplicate_paper IS NOT NULL OR v_duplicate_contribution IS NOT NULL THEN
	IF v_existing.id IS NOT NULL THEN
	  UPDATE public.student_paper_contribution SET
		year = p_year, session = p_session, exam_variant = upper(COALESCE(p_exam_variant, 'REGULAR')),
		file_name = left(p_file_name, 255), storage_path = NULL, file_hash = p_file_hash,
		extracted_metadata = COALESCE(p_metadata, '{}'::jsonb), status = 'duplicate',
		duplicate_question_paper_id = v_duplicate_paper, duplicate_contribution_id = v_duplicate_contribution,
		failure_detail = NULL, credits_awarded = 0
	  WHERE id = v_existing.id RETURNING * INTO v_inserted;
	ELSE
	  INSERT INTO public.student_paper_contribution (
		uploader_id, idempotency_key, subject_alias_id, year, session, exam_variant,
		file_name, storage_path, file_hash, extracted_metadata, status,
		duplicate_question_paper_id, duplicate_contribution_id
	  ) VALUES (
		p_uploader_id, p_idempotency_key, p_subject_alias_id, p_year, p_session,
		upper(COALESCE(p_exam_variant, 'REGULAR')), left(p_file_name, 255), NULL,
		p_file_hash, COALESCE(p_metadata, '{}'::jsonb), 'duplicate',
		v_duplicate_paper, v_duplicate_contribution
	  ) RETURNING * INTO v_inserted;
	END IF;

	RETURN jsonb_build_object(
	  'status', 'duplicate',
	  'contribution_id', v_inserted.id,
	  'credits_awarded', 0
	);
  END IF;

  IF p_storage_path IS NULL OR p_file_name IS NULL OR p_year IS NULL OR p_session IS NULL THEN
	RAISE EXCEPTION 'Paper file or required header metadata is missing';
  END IF;

  IF v_existing.id IS NOT NULL THEN
	UPDATE public.student_paper_contribution SET
	  year = p_year, session = p_session, exam_variant = upper(COALESCE(p_exam_variant, 'REGULAR')),
	  file_name = left(p_file_name, 255), storage_path = p_storage_path, file_hash = p_file_hash,
	  extracted_metadata = COALESCE(p_metadata, '{}'::jsonb), status = 'accepted',
	  duplicate_question_paper_id = NULL, duplicate_contribution_id = NULL, failure_detail = NULL,
	  credits_awarded = v_reward
	WHERE id = v_existing.id RETURNING * INTO v_inserted;
  ELSE
	INSERT INTO public.student_paper_contribution (
	  uploader_id, idempotency_key, subject_alias_id, year, session, exam_variant,
	  file_name, storage_path, file_hash, extracted_metadata, status, credits_awarded
	) VALUES (
	  p_uploader_id, p_idempotency_key, p_subject_alias_id, p_year, p_session,
	  upper(COALESCE(p_exam_variant, 'REGULAR')), left(p_file_name, 255), p_storage_path,
	  p_file_hash, COALESCE(p_metadata, '{}'::jsonb), 'accepted', v_reward
	) RETURNING * INTO v_inserted;
  END IF;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (p_uploader_id, v_reward, 0, now())
  ON CONFLICT (user_id) DO UPDATE
	SET balance = public.user_search_credit.balance + EXCLUDED.balance,
		updated_at = now()
  RETURNING balance INTO v_balance;

  RETURN jsonb_build_object(
	'status', 'accepted',
	'contribution_id', v_inserted.id,
	'credits_awarded', v_reward,
	'balance', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_student_paper_contribution(UUID, UUID, UUID, TEXT, TEXT, TEXT, JSONB, SMALLINT, TEXT, TEXT) TO service_role;
