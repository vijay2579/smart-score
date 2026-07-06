-- ============================================================
-- Lecturer answers system — incremental migration
-- Run on an existing database after 01_schema.sql + 02_permissions.sql.
-- Does not alter app_user, 01_schema.sql, 02_permissions.sql, or edge functions.
--
-- SOURCE OF TRUTH: All lecturer DB changes belong in this file only.
-- When adding columns/tables/RPCs, update BOTH:
--   1. CREATE TABLE / CREATE FUNCTION blocks (fresh installs)
--   2. ALTER TABLE … ADD COLUMN IF NOT EXISTS / upgrade DO blocks (existing DBs)
-- Also keep src/config/lecturerDefaults.js and src/lib/lecturerSettings.js in sync.
-- After running in Supabase SQL Editor, reload PostgREST schema cache (see bottom).
-- ============================================================

-- Replace legacy lecturer_profile with lecturers (self-service onboarding)
DROP TABLE IF EXISTS public.lecturer_profile CASCADE;

-- Singleton configuration (admin → Lecturer settings page)
CREATE TABLE IF NOT EXISTS public.lecturer_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  lecturer_answers_enabled BOOLEAN NOT NULL DEFAULT false,
  max_answers_per_question SMALLINT NOT NULL DEFAULT 3,
  approvals_required SMALLINT NOT NULL DEFAULT 3,
  max_answer_parts SMALLINT NOT NULL DEFAULT 20,
  points_on_publish INTEGER NOT NULL DEFAULT 50,
  points_on_approval_given INTEGER NOT NULL DEFAULT 10,
  points_on_suggestion INTEGER NOT NULL DEFAULT 5,
  points_per_like INTEGER NOT NULL DEFAULT 2,
  royalty_amount_per_view NUMERIC(10, 2) NOT NULL DEFAULT 0.50,
  royalty_currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  badge_bronze_threshold INTEGER NOT NULL DEFAULT 100,
  badge_silver_threshold INTEGER NOT NULL DEFAULT 500,
  badge_gold_threshold INTEGER NOT NULL DEFAULT 2000,
  badge_expert_threshold INTEGER NOT NULL DEFAULT 10000,
  loyalty_bronze_likes INTEGER NOT NULL DEFAULT 10,
  loyalty_silver_likes INTEGER NOT NULL DEFAULT 50,
  loyalty_gold_likes INTEGER NOT NULL DEFAULT 200,
  loyalty_platinum_likes INTEGER NOT NULL DEFAULT 500,
  published_answers_for_full_access SMALLINT NOT NULL DEFAULT 10,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.lecturer_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.lecturer_settings
  ADD COLUMN IF NOT EXISTS published_answers_for_full_access SMALLINT NOT NULL DEFAULT 10;

-- Upgrade path: rename legacy column when upgrading an older lecturer_settings row
DO $$ BEGIN
  ALTER TABLE public.lecturer_settings
    RENAME COLUMN royalty_amount_per_like TO royalty_amount_per_view;
EXCEPTION
  WHEN undefined_column THEN NULL;
  WHEN undefined_table THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.lecturers (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name VARCHAR(150),
  last_name VARCHAR(150),
  display_name VARCHAR(150),
  bio TEXT,
  phone VARCHAR(15),
  college_id BIGINT REFERENCES public.engineering_colleges(id),
  college_other_name TEXT,
  university_id UUID REFERENCES public.university(id),
  program_id UUID REFERENCES public.program(id),
  branch_id UUID REFERENCES public.branch(id),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'suspended')),
  total_points INTEGER NOT NULL DEFAULT 0,
  lifetime_badge VARCHAR(20) NOT NULL DEFAULT 'none'
    CHECK (lifetime_badge IN ('none', 'bronze', 'silver', 'gold', 'expert')),
  annual_likes_count INTEGER NOT NULL DEFAULT 0,
  annual_loyalty_tier VARCHAR(20) NOT NULL DEFAULT 'none'
    CHECK (annual_loyalty_tier IN ('none', 'bronze', 'silver', 'gold', 'platinum')),
  loyalty_year SMALLINT NOT NULL DEFAULT EXTRACT(YEAR FROM now())::SMALLINT,
  onboarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecturer_subject (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.lecturers(user_id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, subject_id)
);

CREATE INDEX IF NOT EXISTS lecturer_subject_user_idx ON public.lecturer_subject(user_id);
CREATE INDEX IF NOT EXISTS lecturer_subject_subject_idx ON public.lecturer_subject(subject_id);
CREATE INDEX IF NOT EXISTS lecturers_branch_idx ON public.lecturers(branch_id);
CREATE INDEX IF NOT EXISTS lecturers_college_idx ON public.lecturers(college_id);
CREATE INDEX IF NOT EXISTS lecturers_university_idx ON public.lecturers(university_id);
CREATE INDEX IF NOT EXISTS lecturers_program_idx ON public.lecturers(program_id);

-- Upgrade path for databases created before university/program columns existed
ALTER TABLE public.lecturers ADD COLUMN IF NOT EXISTS university_id UUID REFERENCES public.university(id);
ALTER TABLE public.lecturers ADD COLUMN IF NOT EXISTS program_id UUID REFERENCES public.program(id);

CREATE TABLE IF NOT EXISTS public.lecturer_answer (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.question(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.lecturers(user_id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'revisions_requested', 'published', 'rejected', 'withdrawn')),
  approval_count SMALLINT NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  view_count INTEGER NOT NULL DEFAULT 0,
  marks_total NUMERIC(8, 2) NOT NULL DEFAULT 0,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (question_id, author_id)
);

CREATE INDEX IF NOT EXISTS lecturer_answer_question_idx ON public.lecturer_answer(question_id);
CREATE INDEX IF NOT EXISTS lecturer_answer_author_idx ON public.lecturer_answer(author_id);
CREATE INDEX IF NOT EXISTS lecturer_answer_subject_status_idx ON public.lecturer_answer(subject_id, status);

CREATE TABLE IF NOT EXISTS public.lecturer_answer_review (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES public.lecturer_answer(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.lecturers(user_id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'suggestion', 'changes_requested')),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (answer_id, reviewer_id)
);

CREATE INDEX IF NOT EXISTS lecturer_answer_review_answer_idx ON public.lecturer_answer_review(answer_id);

CREATE TABLE IF NOT EXISTS public.lecturer_answer_comment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES public.lecturer_answer(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.lecturers(user_id) ON DELETE CASCADE,
  review_id UUID REFERENCES public.lecturer_answer_review(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecturer_answer_like (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES public.lecturer_answer(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (answer_id, user_id)
);

CREATE INDEX IF NOT EXISTS lecturer_answer_like_answer_idx ON public.lecturer_answer_like(answer_id);

CREATE TABLE IF NOT EXISTS public.lecturer_answer_view (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id UUID NOT NULL REFERENCES public.lecturer_answer(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (answer_id, user_id)
);

CREATE INDEX IF NOT EXISTS lecturer_answer_view_answer_idx ON public.lecturer_answer_view(answer_id);

ALTER TABLE public.lecturer_answer
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.lecturer_notification (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  type VARCHAR(50) NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link_path TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lecturer_notification_user_idx ON public.lecturer_notification(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.lecturer_points_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  points INTEGER NOT NULL,
  reason VARCHAR(50) NOT NULL,
  answer_id UUID REFERENCES public.lecturer_answer(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecturer_royalty_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  answer_id UUID NOT NULL REFERENCES public.lecturer_answer(id) ON DELETE CASCADE,
  view_id UUID REFERENCES public.lecturer_answer_view(id) ON DELETE SET NULL,
  amount NUMERIC(10, 2) NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$ BEGIN
  ALTER TABLE public.lecturer_royalty_log
    RENAME COLUMN like_id TO view_id;
EXCEPTION
  WHEN undefined_column THEN NULL;
  WHEN undefined_table THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.lecturer_royalty_log
    DROP CONSTRAINT lecturer_royalty_log_like_id_fkey;
EXCEPTION
  WHEN undefined_object THEN NULL;
END $$;

ALTER TABLE public.lecturer_royalty_log
  ADD COLUMN IF NOT EXISTS view_id UUID REFERENCES public.lecturer_answer_view(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.lecturer_royalty_log
    ADD CONSTRAINT lecturer_royalty_log_view_id_fkey
    FOREIGN KEY (view_id) REFERENCES public.lecturer_answer_view(id) ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- Helper functions
-- ============================================================

CREATE OR REPLACE FUNCTION public.lecturer_system_enabled()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT lecturer_answers_enabled FROM public.lecturer_settings WHERE id = 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_lecturer_user(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.lecturer_system_enabled()
    AND EXISTS (
      SELECT 1
      FROM public.lecturers l
      WHERE l.user_id = p_user_id
        AND l.status = 'active'
        AND l.is_verified = true
    );
$$;

CREATE OR REPLACE FUNCTION public.lecturer_specializes_in_subject(p_user_id UUID, p_subject_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lecturer_subject ls
    WHERE ls.user_id = p_user_id
      AND ls.subject_id = p_subject_id
      AND ls.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.lecturer_resolve_subject_for_question(p_question_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.subject_id
  FROM public.question q
  JOIN public.topic t ON t.id = q.topic_id
  WHERE q.id = p_question_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_recompute_badge(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_points INTEGER;
  v_settings public.lecturer_settings%ROWTYPE;
  v_badge VARCHAR(20) := 'none';
BEGIN
  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;
  SELECT total_points INTO v_points FROM public.lecturers WHERE user_id = p_user_id;
  IF v_points IS NULL THEN RETURN; END IF;

  IF v_points >= v_settings.badge_expert_threshold THEN
    v_badge := 'expert';
  ELSIF v_points >= v_settings.badge_gold_threshold THEN
    v_badge := 'gold';
  ELSIF v_points >= v_settings.badge_silver_threshold THEN
    v_badge := 'silver';
  ELSIF v_points >= v_settings.badge_bronze_threshold THEN
    v_badge := 'bronze';
  END IF;

  UPDATE public.lecturers
  SET lifetime_badge = v_badge, updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_recompute_loyalty(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_likes INTEGER;
  v_settings public.lecturer_settings%ROWTYPE;
  v_tier VARCHAR(20) := 'none';
  v_year SMALLINT := EXTRACT(YEAR FROM now())::SMALLINT;
BEGIN
  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;
  SELECT annual_likes_count INTO v_likes FROM public.lecturers WHERE user_id = p_user_id;
  IF v_likes IS NULL THEN RETURN; END IF;

  IF v_likes >= v_settings.loyalty_platinum_likes THEN
    v_tier := 'platinum';
  ELSIF v_likes >= v_settings.loyalty_gold_likes THEN
    v_tier := 'gold';
  ELSIF v_likes >= v_settings.loyalty_silver_likes THEN
    v_tier := 'silver';
  ELSIF v_likes >= v_settings.loyalty_bronze_likes THEN
    v_tier := 'bronze';
  END IF;

  UPDATE public.lecturers
  SET annual_loyalty_tier = v_tier, loyalty_year = v_year, updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_award_points(
  p_user_id UUID,
  p_points INTEGER,
  p_reason VARCHAR,
  p_answer_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_points = 0 THEN RETURN; END IF;

  INSERT INTO public.lecturers (user_id, total_points)
  VALUES (p_user_id, GREATEST(p_points, 0))
  ON CONFLICT (user_id) DO UPDATE
  SET total_points = lecturers.total_points + p_points,
      updated_at = now();

  INSERT INTO public.lecturer_points_log (user_id, points, reason, answer_id)
  VALUES (p_user_id, p_points, p_reason, p_answer_id);

  PERFORM public.lecturer_recompute_badge(p_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_notify(
  p_user_id UUID,
  p_type VARCHAR,
  p_title TEXT,
  p_body TEXT DEFAULT NULL,
  p_link_path TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.lecturer_notification (user_id, type, title, body, link_path)
  VALUES (p_user_id, p_type, p_title, p_body, p_link_path);
END;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_try_publish_answer(p_answer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_settings public.lecturer_settings%ROWTYPE;
  v_approvals INTEGER;
BEGIN
  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = p_answer_id FOR UPDATE;
  IF NOT FOUND OR v_answer.status = 'published' THEN RETURN; END IF;

  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;

  SELECT COUNT(*)::INTEGER INTO v_approvals
  FROM public.lecturer_answer_review
  WHERE answer_id = p_answer_id AND status = 'approved';

  UPDATE public.lecturer_answer
  SET approval_count = v_approvals, updated_at = now()
  WHERE id = p_answer_id;

  IF v_approvals < v_settings.approvals_required THEN RETURN; END IF;
  IF v_answer.status NOT IN ('pending_review', 'revisions_requested') THEN RETURN; END IF;

  UPDATE public.lecturer_answer
  SET status = 'published',
      published_at = COALESCE(published_at, now()),
      updated_at = now()
  WHERE id = p_answer_id;

  PERFORM public.lecturer_award_points(
    v_answer.author_id,
    v_settings.points_on_publish,
    'publish',
    p_answer_id
  );

  PERFORM public.lecturer_notify(
    v_answer.author_id,
    'answer_published',
    'Answer published',
    'Your lecturer answer reached the required approvals and is now visible to students.',
    '/lecturer'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.lecturer_on_review_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_settings public.lecturer_settings%ROWTYPE;
BEGIN
  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = COALESCE(NEW.answer_id, OLD.answer_id);
  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;

  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status) THEN
    IF NEW.status = 'approved' THEN
      PERFORM public.lecturer_award_points(NEW.reviewer_id, v_settings.points_on_approval_given, 'review_approval', NEW.answer_id);
      PERFORM public.lecturer_notify(
        v_answer.author_id,
        'review_approved',
        'New approval on your answer',
        'A fellow lecturer approved your answer.',
        '/lecturer'
      );
    ELSIF NEW.status = 'suggestion' THEN
      PERFORM public.lecturer_award_points(NEW.reviewer_id, v_settings.points_on_suggestion, 'review_suggestion', NEW.answer_id);
      PERFORM public.lecturer_notify(
        v_answer.author_id,
        'review_suggestion',
        'Suggestion on your answer',
        COALESCE(NEW.comment, 'A lecturer left a suggestion on your answer.'),
        '/lecturer'
      );
      UPDATE public.lecturer_answer
      SET status = 'revisions_requested', updated_at = now()
      WHERE id = NEW.answer_id AND status = 'pending_review';
    ELSIF NEW.status = 'changes_requested' THEN
      PERFORM public.lecturer_notify(
        v_answer.author_id,
        'review_changes',
        'Changes requested',
        COALESCE(NEW.comment, 'A lecturer requested changes on your answer.'),
        '/lecturer'
      );
      UPDATE public.lecturer_answer
      SET status = 'revisions_requested', updated_at = now()
      WHERE id = NEW.answer_id AND status = 'pending_review';
    END IF;
  END IF;

  PERFORM public.lecturer_try_publish_answer(COALESCE(NEW.answer_id, OLD.answer_id));
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS lecturer_answer_review_change ON public.lecturer_answer_review;
CREATE TRIGGER lecturer_answer_review_change
  AFTER INSERT OR UPDATE ON public.lecturer_answer_review
  FOR EACH ROW EXECUTE FUNCTION public.lecturer_on_review_change();

CREATE OR REPLACE FUNCTION public.lecturer_enforce_answer_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_max SMALLINT;
  v_subject_id UUID;
BEGIN
  IF NOT public.lecturer_system_enabled() THEN
    RAISE EXCEPTION 'Lecturer answers are disabled';
  END IF;

  IF NOT public.is_active_lecturer_user(NEW.author_id) THEN
    RAISE EXCEPTION 'Only active lecturers can submit answers';
  END IF;

  v_subject_id := public.lecturer_resolve_subject_for_question(NEW.question_id);
  IF v_subject_id IS NULL THEN
    RAISE EXCEPTION 'Question subject could not be resolved';
  END IF;

  IF NOT public.lecturer_specializes_in_subject(NEW.author_id, v_subject_id) THEN
    RAISE EXCEPTION 'You are not specialized in this subject';
  END IF;

  NEW.subject_id := v_subject_id;

  SELECT max_answers_per_question INTO v_max FROM public.lecturer_settings WHERE id = 1;
  SELECT COUNT(*)::INTEGER INTO v_count
  FROM public.lecturer_answer
  WHERE question_id = NEW.question_id
    AND status NOT IN ('withdrawn', 'rejected');

  IF TG_OP = 'INSERT' AND v_count >= v_max THEN
    RAISE EXCEPTION 'Maximum answers for this question reached';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lecturer_answer_limits ON public.lecturer_answer;
CREATE TRIGGER lecturer_answer_limits
  BEFORE INSERT ON public.lecturer_answer
  FOR EACH ROW EXECUTE FUNCTION public.lecturer_enforce_answer_limits();

CREATE OR REPLACE FUNCTION public.lecturer_on_like_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_settings public.lecturer_settings%ROWTYPE;
  v_year SMALLINT := EXTRACT(YEAR FROM now())::SMALLINT;
BEGIN
  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = NEW.answer_id;
  IF v_answer.status <> 'published' THEN
    RAISE EXCEPTION 'Can only like published answers';
  END IF;

  UPDATE public.lecturer_answer
  SET like_count = like_count + 1, updated_at = now()
  WHERE id = NEW.answer_id;

  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;

  PERFORM public.lecturer_award_points(
    v_answer.author_id,
    v_settings.points_per_like,
    'like',
    NEW.answer_id
  );

  INSERT INTO public.lecturers (user_id, annual_likes_count, loyalty_year)
  VALUES (v_answer.author_id, 1, v_year)
  ON CONFLICT (user_id) DO UPDATE
  SET annual_likes_count = CASE
        WHEN lecturers.loyalty_year = v_year THEN lecturers.annual_likes_count + 1
        ELSE 1
      END,
      loyalty_year = v_year,
      updated_at = now();

  PERFORM public.lecturer_recompute_loyalty(v_answer.author_id);

  PERFORM public.lecturer_notify(
    v_answer.author_id,
    'answer_liked',
    'Your answer was liked',
    'A student liked your published answer.',
    '/lecturer'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lecturer_answer_like_insert ON public.lecturer_answer_like;
CREATE TRIGGER lecturer_answer_like_insert
  AFTER INSERT ON public.lecturer_answer_like
  FOR EACH ROW EXECUTE FUNCTION public.lecturer_on_like_insert();

CREATE OR REPLACE FUNCTION public.lecturer_on_view_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_settings public.lecturer_settings%ROWTYPE;
BEGIN
  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = NEW.answer_id;
  IF v_answer.status <> 'published' THEN
    RAISE EXCEPTION 'Can only record views on published answers';
  END IF;

  IF v_answer.author_id = NEW.user_id THEN
    RETURN NEW;
  END IF;

  UPDATE public.lecturer_answer
  SET view_count = view_count + 1, updated_at = now()
  WHERE id = NEW.answer_id;

  SELECT * INTO v_settings FROM public.lecturer_settings WHERE id = 1;

  IF v_settings.royalty_amount_per_view > 0 THEN
    INSERT INTO public.lecturer_royalty_log (user_id, answer_id, view_id, amount, currency)
    VALUES (
      v_answer.author_id,
      NEW.answer_id,
      NEW.id,
      v_settings.royalty_amount_per_view,
      v_settings.royalty_currency
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lecturer_answer_view_insert ON public.lecturer_answer_view;
CREATE TRIGGER lecturer_answer_view_insert
  AFTER INSERT ON public.lecturer_answer_view
  FOR EACH ROW EXECUTE FUNCTION public.lecturer_on_view_insert();

-- RPC: submit lecturer answer
CREATE OR REPLACE FUNCTION public.submit_lecturer_answer(
  p_question_id UUID,
  p_content_json JSONB,
  p_marks_total NUMERIC
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO public.lecturer_answer (question_id, subject_id, author_id, content_json, marks_total, status)
  VALUES (
    p_question_id,
    public.lecturer_resolve_subject_for_question(p_question_id),
    auth.uid(),
    COALESCE(p_content_json, '{}'::jsonb),
    COALESCE(p_marks_total, 0),
    'pending_review'
  )
  RETURNING id INTO v_id;

  INSERT INTO public.lecturers (user_id, onboarded_at)
  VALUES (auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE SET updated_at = now();

  RETURN v_id;
END;
$$;

-- RPC: upsert review (lecturers cannot review own answer)
CREATE OR REPLACE FUNCTION public.submit_lecturer_review(
  p_answer_id UUID,
  p_status VARCHAR,
  p_comment TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_review_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_active_lecturer_user() THEN RAISE EXCEPTION 'Not an active lecturer'; END IF;

  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = p_answer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Answer not found'; END IF;
  IF v_answer.author_id = auth.uid() THEN RAISE EXCEPTION 'Cannot review your own answer'; END IF;
  IF v_answer.status NOT IN ('pending_review', 'revisions_requested') THEN
    RAISE EXCEPTION 'Answer is not open for review';
  END IF;
  IF NOT public.lecturer_specializes_in_subject(auth.uid(), v_answer.subject_id) THEN
    RAISE EXCEPTION 'You are not specialized in this subject';
  END IF;

  INSERT INTO public.lecturer_answer_review (answer_id, reviewer_id, status, comment)
  VALUES (p_answer_id, auth.uid(), p_status, p_comment)
  ON CONFLICT (answer_id, reviewer_id) DO UPDATE
  SET status = EXCLUDED.status,
      comment = EXCLUDED.comment,
      updated_at = now()
  RETURNING id INTO v_review_id;

  RETURN v_review_id;
END;
$$;

-- RPC: toggle like (paid access enforced client-side; server checks published)
CREATE OR REPLACE FUNCTION public.toggle_lecturer_answer_like(p_answer_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT id INTO v_existing
  FROM public.lecturer_answer_like
  WHERE answer_id = p_answer_id AND user_id = auth.uid();

  IF v_existing IS NOT NULL THEN
    DELETE FROM public.lecturer_answer_like WHERE id = v_existing;
    UPDATE public.lecturer_answer
    SET like_count = GREATEST(like_count - 1, 0), updated_at = now()
    WHERE id = p_answer_id;
    RETURN false;
  END IF;

  INSERT INTO public.lecturer_answer_like (answer_id, user_id) VALUES (p_answer_id, auth.uid());
  RETURN true;
END;
$$;

-- RPC: record a paid student's view (one royalty event per viewer per answer)
CREATE OR REPLACE FUNCTION public.record_lecturer_answer_view(p_answer_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_answer public.lecturer_answer%ROWTYPE;
  v_view_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_answer FROM public.lecturer_answer WHERE id = p_answer_id;
  IF NOT FOUND OR v_answer.status <> 'published' THEN
    RETURN false;
  END IF;

  IF v_answer.author_id = auth.uid() THEN
    RETURN false;
  END IF;

  INSERT INTO public.lecturer_answer_view (answer_id, user_id)
  VALUES (p_answer_id, auth.uid())
  ON CONFLICT (answer_id, user_id) DO NOTHING
  RETURNING id INTO v_view_id;

  RETURN v_view_id IS NOT NULL;
END;
$$;

-- RPC: revise own answer
CREATE OR REPLACE FUNCTION public.revise_lecturer_answer(
  p_answer_id UUID,
  p_content_json JSONB,
  p_marks_total NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  UPDATE public.lecturer_answer
  SET content_json = COALESCE(p_content_json, content_json),
      marks_total = COALESCE(p_marks_total, marks_total),
      status = 'pending_review',
      updated_at = now()
  WHERE id = p_answer_id
    AND author_id = auth.uid()
    AND status IN ('revisions_requested', 'pending_review');

  IF NOT FOUND THEN RAISE EXCEPTION 'Answer not found or cannot be revised'; END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.lecturer_system_enabled() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_lecturer_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_lecturer_answer(UUID, JSONB, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_lecturer_review(UUID, VARCHAR, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_lecturer_answer_like(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_lecturer_answer_view(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revise_lecturer_answer(UUID, JSONB, NUMERIC) TO authenticated;

-- Grants
GRANT SELECT ON public.lecturer_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lecturer_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lecturers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lecturer_subject TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lecturer_answer TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lecturer_answer_review TO authenticated;
GRANT SELECT, INSERT ON public.lecturer_answer_comment TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.lecturer_answer_like TO authenticated;
GRANT SELECT, INSERT ON public.lecturer_answer_view TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lecturer_notification TO authenticated;
GRANT SELECT ON public.lecturer_points_log TO authenticated;
GRANT SELECT ON public.lecturer_royalty_log TO authenticated;

GRANT ALL ON public.lecturer_settings TO postgres, service_role;
GRANT ALL ON public.lecturers TO postgres, service_role;
GRANT ALL ON public.lecturer_subject TO postgres, service_role;
GRANT ALL ON public.lecturer_answer TO postgres, service_role;
GRANT ALL ON public.lecturer_answer_review TO postgres, service_role;
GRANT ALL ON public.lecturer_answer_comment TO postgres, service_role;
GRANT ALL ON public.lecturer_answer_like TO postgres, service_role;
GRANT ALL ON public.lecturer_answer_view TO postgres, service_role;
GRANT ALL ON public.lecturer_notification TO postgres, service_role;
GRANT ALL ON public.lecturer_points_log TO postgres, service_role;
GRANT ALL ON public.lecturer_royalty_log TO postgres, service_role;

-- RLS
ALTER TABLE public.lecturer_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_answer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_answer_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_answer_comment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_answer_like ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_answer_view ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_points_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_royalty_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lecturer_settings_select ON public.lecturer_settings;
CREATE POLICY lecturer_settings_select ON public.lecturer_settings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS lecturer_settings_admin ON public.lecturer_settings;
CREATE POLICY lecturer_settings_admin ON public.lecturer_settings
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS lecturers_own ON public.lecturers;
CREATE POLICY lecturers_own ON public.lecturers
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturers_published_author_read ON public.lecturers;
CREATE POLICY lecturers_published_author_read ON public.lecturers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lecturer_answer a
      WHERE a.author_id = lecturers.user_id
        AND a.status = 'published'
    )
  );

DROP POLICY IF EXISTS lecturers_upsert ON public.lecturers;
CREATE POLICY lecturers_upsert ON public.lecturers
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturers_update ON public.lecturers;
CREATE POLICY lecturers_update ON public.lecturers
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_user())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturer_subject_select ON public.lecturer_subject;
CREATE POLICY lecturer_subject_select ON public.lecturer_subject
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS lecturer_subject_admin ON public.lecturer_subject;
CREATE POLICY lecturer_subject_own ON public.lecturer_subject
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_user())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturer_answer_select ON public.lecturer_answer;
CREATE POLICY lecturer_answer_select ON public.lecturer_answer
  FOR SELECT TO authenticated
  USING (
    status = 'published'
    OR author_id = auth.uid()
    OR public.is_admin_user()
    OR (
      public.is_active_lecturer_user()
      AND public.lecturer_specializes_in_subject(auth.uid(), subject_id)
    )
  );

DROP POLICY IF EXISTS lecturer_answer_insert ON public.lecturer_answer;
CREATE POLICY lecturer_answer_insert ON public.lecturer_answer
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.is_active_lecturer_user());

DROP POLICY IF EXISTS lecturer_answer_update_own ON public.lecturer_answer;
CREATE POLICY lecturer_answer_update_own ON public.lecturer_answer
  FOR UPDATE TO authenticated
  USING (author_id = auth.uid() OR public.is_admin_user())
  WITH CHECK (author_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturer_review_select ON public.lecturer_answer_review;
CREATE POLICY lecturer_review_select ON public.lecturer_answer_review
  FOR SELECT TO authenticated
  USING (
    reviewer_id = auth.uid()
    OR public.is_admin_user()
    OR EXISTS (
      SELECT 1 FROM public.lecturer_answer a
      WHERE a.id = answer_id AND a.author_id = auth.uid()
    )
    OR (
      public.is_active_lecturer_user()
      AND EXISTS (
        SELECT 1 FROM public.lecturer_answer a
        WHERE a.id = answer_id
          AND public.lecturer_specializes_in_subject(auth.uid(), a.subject_id)
      )
    )
  );

DROP POLICY IF EXISTS lecturer_review_write ON public.lecturer_answer_review;
CREATE POLICY lecturer_review_write ON public.lecturer_answer_review
  FOR INSERT TO authenticated
  WITH CHECK (reviewer_id = auth.uid() AND public.is_active_lecturer_user());

DROP POLICY IF EXISTS lecturer_review_update ON public.lecturer_answer_review;
CREATE POLICY lecturer_review_update ON public.lecturer_answer_review
  FOR UPDATE TO authenticated
  USING (reviewer_id = auth.uid())
  WITH CHECK (reviewer_id = auth.uid());

DROP POLICY IF EXISTS lecturer_comment_select ON public.lecturer_answer_comment;
CREATE POLICY lecturer_comment_select ON public.lecturer_answer_comment
  FOR SELECT TO authenticated
  USING (
    author_id = auth.uid()
    OR public.is_admin_user()
    OR EXISTS (
      SELECT 1 FROM public.lecturer_answer a
      WHERE a.id = answer_id
        AND (
          a.author_id = auth.uid()
          OR (
            public.is_active_lecturer_user()
            AND public.lecturer_specializes_in_subject(auth.uid(), a.subject_id)
          )
        )
    )
  );

DROP POLICY IF EXISTS lecturer_comment_insert ON public.lecturer_answer_comment;
CREATE POLICY lecturer_comment_insert ON public.lecturer_answer_comment
  FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS lecturer_like_select ON public.lecturer_answer_like;
CREATE POLICY lecturer_like_select ON public.lecturer_answer_like
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS lecturer_like_write ON public.lecturer_answer_like;
CREATE POLICY lecturer_like_write ON public.lecturer_answer_like
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS lecturer_view_select ON public.lecturer_answer_view;
CREATE POLICY lecturer_view_select ON public.lecturer_answer_view
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_admin_user()
    OR EXISTS (
      SELECT 1 FROM public.lecturer_answer a
      WHERE a.id = answer_id AND a.author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS lecturer_view_insert ON public.lecturer_answer_view;
CREATE POLICY lecturer_view_insert ON public.lecturer_answer_view
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS lecturer_notification_own ON public.lecturer_notification;
CREATE POLICY lecturer_notification_own ON public.lecturer_notification
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS lecturer_points_own ON public.lecturer_points_log;
CREATE POLICY lecturer_points_own ON public.lecturer_points_log
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin_user());

DROP POLICY IF EXISTS lecturer_royalty_own ON public.lecturer_royalty_log;
CREATE POLICY lecturer_royalty_own ON public.lecturer_royalty_log
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin_user());

-- ============================================================
-- Storage: lecturer answer images (public read, max 1 MB)
-- Path layout: {user_id}/{uuid}.{ext}
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lecturer-answer-images',
  'lecturer-answer-images',
  true,
  1048576,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS lecturer_answer_images_insert ON storage.objects;
CREATE POLICY lecturer_answer_images_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'lecturer-answer-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_active_lecturer_user()
  );

DROP POLICY IF EXISTS lecturer_answer_images_update ON storage.objects;
CREATE POLICY lecturer_answer_images_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'lecturer-answer-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_active_lecturer_user()
  )
  WITH CHECK (
    bucket_id = 'lecturer-answer-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_active_lecturer_user()
  );

DROP POLICY IF EXISTS lecturer_answer_images_delete ON storage.objects;
CREATE POLICY lecturer_answer_images_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'lecturer-answer-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_active_lecturer_user()
  );

DROP POLICY IF EXISTS lecturer_answer_images_select ON storage.objects;
CREATE POLICY lecturer_answer_images_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'lecturer-answer-images');

DROP POLICY IF EXISTS lecturer_answer_images_public_read ON storage.objects;
CREATE POLICY lecturer_answer_images_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'lecturer-answer-images');

-- Reload PostgREST schema cache so new columns/tables are visible to the API immediately.
NOTIFY pgrst, 'reload schema';
