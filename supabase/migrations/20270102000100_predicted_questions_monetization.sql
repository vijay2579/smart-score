-- Predicted Questions monetization, Gemini enrichment cache (multiple ways asked + 10-mark answers),
-- per-tier backend paywall controls (Questions Only vs Questions + Answers), and Razorpay / QR manual unlock flow.

CREATE TABLE IF NOT EXISTS public.predicted_questions_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  questions_only_paywall_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  answers_paywall_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  questions_only_amount NUMERIC(10, 2) NOT NULL DEFAULT 99 CHECK (questions_only_amount >= 0),
  questions_with_answers_amount NUMERIC(10, 2) NOT NULL DEFAULT 249 CHECK (questions_with_answers_amount >= 0),
  free_questions_count INTEGER NOT NULL DEFAULT 5 CHECK (free_questions_count >= 0 AND free_questions_count <= 40),
  validity_days INTEGER NOT NULL DEFAULT 180 CHECK (validity_days > 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  qr_image_path TEXT,
  upi_id TEXT,
  contact_email TEXT NOT NULL DEFAULT 'ashwinidn1994@gmail.com',
  contact_whatsapp TEXT,
  qr_instructions TEXT NOT NULL DEFAULT 'Scan the QR code to pay via UPI, then contact us with your payment screenshot / UTR reference and account email so we can enable access.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.predicted_questions_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.predicted_questions_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read predicted questions settings" ON public.predicted_questions_settings;
CREATE POLICY "Anyone can read predicted questions settings"
  ON public.predicted_questions_settings
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

REVOKE ALL ON TABLE public.predicted_questions_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.predicted_questions_settings TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.predicted_questions_settings TO service_role;

-- Gemini enrichment cache per (subject_id, question_id):
-- stores alternative phrasings (multiple ways asked) and structured 10-mark VTU answers.
-- Browser roles do not query this table directly; the predicted-questions edge function enforces paywall tiers.
CREATE TABLE IF NOT EXISTS public.predicted_question_enrichment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.question(id) ON DELETE CASCADE,
  alternative_ways JSONB NOT NULL DEFAULT '[]'::jsonb,
  exam_tip TEXT,
  answer_10_marks JSONB,
  ways_model_used TEXT,
  ways_generated_at TIMESTAMPTZ,
  answer_model_used TEXT,
  answer_generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT predicted_question_enrichment_subject_question_unique UNIQUE (subject_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_predicted_question_enrichment_subject
  ON public.predicted_question_enrichment (subject_id);

ALTER TABLE public.predicted_question_enrichment ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read predicted question enrichment" ON public.predicted_question_enrichment;
CREATE POLICY "Admins can read predicted question enrichment"
  ON public.predicted_question_enrichment
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

REVOKE ALL ON TABLE public.predicted_question_enrichment FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.predicted_question_enrichment TO authenticated;
GRANT ALL ON TABLE public.predicted_question_enrichment TO service_role;

-- Razorpay orders & QR-code manual activation requests for Predicted Questions.
CREATE TABLE IF NOT EXISTS public.predicted_questions_payment_order (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  access_tier VARCHAR(32) NOT NULL CHECK (access_tier IN ('questions', 'questions_with_answers')),
  amount_total NUMERIC(10, 2) NOT NULL CHECK (amount_total >= 0),
  amount_paid NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  validity_days INTEGER NOT NULL DEFAULT 180 CHECK (validity_days > 0),
  payment_gateway VARCHAR(32) NOT NULL DEFAULT 'razorpay' CHECK (payment_gateway IN ('razorpay', 'qr_manual')),
  status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qr_pending', 'completed', 'failed', 'rejected', 'expired')),
  gateway_order_id VARCHAR(128) UNIQUE,
  gateway_payment_id VARCHAR(128),
  upi_reference TEXT,
  student_note TEXT,
  reviewed_by UUID REFERENCES public.app_user(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_predicted_payment_order_user_subject
  ON public.predicted_questions_payment_order (user_id, subject_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_predicted_payment_order_status
  ON public.predicted_questions_payment_order (status, created_at DESC);

ALTER TABLE public.predicted_questions_payment_order ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own predicted payment orders" ON public.predicted_questions_payment_order;
CREATE POLICY "Users can read own predicted payment orders"
  ON public.predicted_questions_payment_order
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin_user());

REVOKE ALL ON TABLE public.predicted_questions_payment_order FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.predicted_questions_payment_order TO authenticated;
GRANT ALL ON TABLE public.predicted_questions_payment_order TO service_role;

-- Active user entitlements per subject for Predicted Questions (Questions Only vs Questions + Answers).
CREATE TABLE IF NOT EXISTS public.predicted_questions_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  access_tier VARCHAR(32) NOT NULL CHECK (access_tier IN ('questions', 'questions_with_answers')),
  payment_method VARCHAR(32) NOT NULL DEFAULT 'razorpay' CHECK (payment_method IN ('razorpay', 'qr_manual', 'admin_grant')),
  order_id UUID REFERENCES public.predicted_questions_payment_order(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  granted_by UUID REFERENCES public.app_user(id) ON DELETE SET NULL,
  note TEXT,
  activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT predicted_questions_access_user_subject_unique UNIQUE (user_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_predicted_access_user_status
  ON public.predicted_questions_access (user_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_predicted_access_subject
  ON public.predicted_questions_access (subject_id, status);

ALTER TABLE public.predicted_questions_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own predicted access" ON public.predicted_questions_access;
CREATE POLICY "Users can read own predicted access"
  ON public.predicted_questions_access
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin_user());

REVOKE ALL ON TABLE public.predicted_questions_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.predicted_questions_access TO authenticated;
GRANT ALL ON TABLE public.predicted_questions_access TO service_role;

-- Admin RPC: save predicted questions paywall settings & pricing.
CREATE OR REPLACE FUNCTION public.save_predicted_questions_settings(
  p_questions_only_paywall_enabled BOOLEAN,
  p_answers_paywall_enabled BOOLEAN,
  p_questions_only_amount NUMERIC,
  p_questions_with_answers_amount NUMERIC,
  p_free_questions_count INTEGER,
  p_validity_days INTEGER,
  p_qr_image_path TEXT DEFAULT NULL,
  p_upi_id TEXT DEFAULT NULL,
  p_contact_email TEXT DEFAULT NULL,
  p_contact_whatsapp TEXT DEFAULT NULL,
  p_qr_instructions TEXT DEFAULT NULL
)
RETURNS SETOF public.predicted_questions_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_questions_only_amount IS NULL OR p_questions_only_amount < 0 THEN
    RAISE EXCEPTION 'Questions-only amount must be 0 or greater'
      USING ERRCODE = '22023';
  END IF;

  IF p_questions_with_answers_amount IS NULL OR p_questions_with_answers_amount < 0 THEN
    RAISE EXCEPTION 'Questions-with-answers amount must be 0 or greater'
      USING ERRCODE = '22023';
  END IF;

  IF p_free_questions_count IS NULL OR p_free_questions_count < 0 OR p_free_questions_count > 40 THEN
    RAISE EXCEPTION 'Free questions count must be between 0 and 40'
      USING ERRCODE = '22023';
  END IF;

  IF p_validity_days IS NULL OR p_validity_days <= 0 THEN
    RAISE EXCEPTION 'Validity days must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.predicted_questions_settings (
    id,
    questions_only_paywall_enabled,
    answers_paywall_enabled,
    questions_only_amount,
    questions_with_answers_amount,
    free_questions_count,
    validity_days,
    qr_image_path,
    upi_id,
    contact_email,
    contact_whatsapp,
    qr_instructions,
    updated_at
  )
  VALUES (
    1,
    COALESCE(p_questions_only_paywall_enabled, TRUE),
    COALESCE(p_answers_paywall_enabled, TRUE),
    ROUND(p_questions_only_amount, 2),
    ROUND(p_questions_with_answers_amount, 2),
    p_free_questions_count,
    p_validity_days,
    NULLIF(BTRIM(COALESCE(p_qr_image_path, '')), ''),
    NULLIF(BTRIM(COALESCE(p_upi_id, '')), ''),
    COALESCE(NULLIF(BTRIM(COALESCE(p_contact_email, '')), ''), 'ashwinidn1994@gmail.com'),
    NULLIF(BTRIM(COALESCE(p_contact_whatsapp, '')), ''),
    COALESCE(
      NULLIF(BTRIM(COALESCE(p_qr_instructions, '')), ''),
      'Scan the QR code to pay via UPI, then contact us with your payment screenshot / UTR reference and account email so we can enable access.'
    ),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    questions_only_paywall_enabled = EXCLUDED.questions_only_paywall_enabled,
    answers_paywall_enabled = EXCLUDED.answers_paywall_enabled,
    questions_only_amount = EXCLUDED.questions_only_amount,
    questions_with_answers_amount = EXCLUDED.questions_with_answers_amount,
    free_questions_count = EXCLUDED.free_questions_count,
    validity_days = EXCLUDED.validity_days,
    qr_image_path = COALESCE(EXCLUDED.qr_image_path, public.predicted_questions_settings.qr_image_path),
    upi_id = EXCLUDED.upi_id,
    contact_email = EXCLUDED.contact_email,
    contact_whatsapp = EXCLUDED.contact_whatsapp,
    qr_instructions = EXCLUDED.qr_instructions,
    updated_at = NOW();

  RETURN QUERY
  SELECT * FROM public.predicted_questions_settings WHERE id = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.save_predicted_questions_settings(BOOLEAN, BOOLEAN, NUMERIC, NUMERIC, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_predicted_questions_settings(BOOLEAN, BOOLEAN, NUMERIC, NUMERIC, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Admin RPC: update only QR image path after upload to donation-qr bucket.
CREATE OR REPLACE FUNCTION public.save_predicted_questions_qr_path(p_qr_image_path TEXT)
RETURNS SETOF public.predicted_questions_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.predicted_questions_settings
  SET qr_image_path = NULLIF(BTRIM(COALESCE(p_qr_image_path, '')), ''),
      updated_at = NOW()
  WHERE id = 1;

  RETURN QUERY
  SELECT * FROM public.predicted_questions_settings WHERE id = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.save_predicted_questions_qr_path(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_predicted_questions_qr_path(TEXT) TO authenticated, service_role;

-- Student RPC: record a QR code payment request so admin can verify and enable in one click.
CREATE OR REPLACE FUNCTION public.submit_predicted_qr_request(
  p_subject_id UUID,
  p_access_tier TEXT,
  p_upi_reference TEXT DEFAULT NULL,
  p_student_note TEXT DEFAULT NULL
)
RETURNS public.predicted_questions_payment_order
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_settings public.predicted_questions_settings%ROWTYPE;
  v_existing public.predicted_questions_access%ROWTYPE;
  v_amount NUMERIC(10, 2);
  v_row public.predicted_questions_payment_order%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in required'
      USING ERRCODE = '42501';
  END IF;

  IF p_subject_id IS NULL THEN
    RAISE EXCEPTION 'Subject is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_access_tier NOT IN ('questions', 'questions_with_answers') THEN
    RAISE EXCEPTION 'Invalid access tier'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_settings FROM public.predicted_questions_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Predicted questions pricing settings unavailable'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_existing
  FROM public.predicted_questions_access
  WHERE user_id = v_user_id
    AND subject_id = p_subject_id
    AND status = 'active'
    AND expires_at > NOW();

  IF p_access_tier = 'questions' THEN
    v_amount := v_settings.questions_only_amount;
  ELSE
    IF v_existing.id IS NOT NULL AND v_existing.access_tier = 'questions' THEN
      v_amount := GREATEST(0, v_settings.questions_with_answers_amount - v_settings.questions_only_amount);
    ELSE
      v_amount := v_settings.questions_with_answers_amount;
    END IF;
  END IF;

  INSERT INTO public.predicted_questions_payment_order (
    user_id,
    subject_id,
    access_tier,
    amount_total,
    amount_paid,
    currency,
    validity_days,
    payment_gateway,
    status,
    upi_reference,
    student_note
  )
  VALUES (
    v_user_id,
    p_subject_id,
    p_access_tier,
    v_amount,
    v_amount,
    COALESCE(v_settings.currency, 'INR'),
    v_settings.validity_days,
    'qr_manual',
    'qr_pending',
    NULLIF(BTRIM(COALESCE(p_upi_reference, '')), ''),
    NULLIF(BTRIM(COALESCE(p_student_note, '')), '')
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_predicted_qr_request(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_predicted_qr_request(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Admin RPC: manually grant or upgrade a student's Predicted Questions access.
CREATE OR REPLACE FUNCTION public.admin_grant_predicted_questions_access(
  p_user_id UUID,
  p_subject_id UUID,
  p_access_tier TEXT,
  p_payment_method TEXT DEFAULT 'qr_manual',
  p_validity_days INTEGER DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS public.predicted_questions_access
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_settings public.predicted_questions_settings%ROWTYPE;
  v_days INTEGER;
  v_row public.predicted_questions_access%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_access_tier NOT IN ('questions', 'questions_with_answers') THEN
    RAISE EXCEPTION 'Invalid access tier'
      USING ERRCODE = '22023';
  END IF;

  IF p_payment_method NOT IN ('razorpay', 'qr_manual', 'admin_grant') THEN
    RAISE EXCEPTION 'Invalid payment method'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_settings FROM public.predicted_questions_settings WHERE id = 1;
  v_days := COALESCE(p_validity_days, v_settings.validity_days, 180);
  IF v_days <= 0 THEN
    v_days := 180;
  END IF;

  INSERT INTO public.predicted_questions_access (
    user_id,
    subject_id,
    access_tier,
    payment_method,
    status,
    granted_by,
    note,
    activated_at,
    expires_at,
    updated_at
  )
  VALUES (
    p_user_id,
    p_subject_id,
    p_access_tier,
    p_payment_method,
    'active',
    v_admin_id,
    NULLIF(BTRIM(COALESCE(p_note, '')), ''),
    NOW(),
    NOW() + make_interval(days => v_days),
    NOW()
  )
  ON CONFLICT (user_id, subject_id) DO UPDATE SET
    access_tier = EXCLUDED.access_tier,
    payment_method = EXCLUDED.payment_method,
    status = 'active',
    granted_by = v_admin_id,
    note = COALESCE(EXCLUDED.note, public.predicted_questions_access.note),
    activated_at = NOW(),
    expires_at = GREATEST(public.predicted_questions_access.expires_at, EXCLUDED.expires_at),
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_predicted_questions_access(UUID, UUID, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_predicted_questions_access(UUID, UUID, TEXT, TEXT, INTEGER, TEXT) TO authenticated, service_role;

-- Admin RPC: revoke a student's Predicted Questions access.
CREATE OR REPLACE FUNCTION public.admin_revoke_predicted_questions_access(
  p_user_id UUID,
  p_subject_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.predicted_questions_access
  SET status = 'revoked',
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND subject_id = p_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_revoke_predicted_questions_access(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revoke_predicted_questions_access(UUID, UUID) TO authenticated, service_role;

-- Admin RPC: approve or reject a QR manual payment request.
CREATE OR REPLACE FUNCTION public.admin_review_predicted_qr_order(
  p_order_id UUID,
  p_action TEXT,
  p_access_tier TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS public.predicted_questions_payment_order
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_order public.predicted_questions_payment_order%ROWTYPE;
  v_tier TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Action must be approve or reject'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.predicted_questions_payment_order
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment request not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_tier := COALESCE(NULLIF(BTRIM(COALESCE(p_access_tier, '')), ''), v_order.access_tier);
  IF v_tier NOT IN ('questions', 'questions_with_answers') THEN
    RAISE EXCEPTION 'Invalid access tier'
      USING ERRCODE = '22023';
  END IF;

  IF p_action = 'approve' THEN
    UPDATE public.predicted_questions_payment_order
    SET status = 'completed',
        access_tier = v_tier,
        amount_paid = v_order.amount_total,
        reviewed_by = v_admin_id,
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    INSERT INTO public.predicted_questions_access (
      user_id,
      subject_id,
      access_tier,
      payment_method,
      order_id,
      status,
      granted_by,
      note,
      activated_at,
      expires_at,
      updated_at
    )
    VALUES (
      v_order.user_id,
      v_order.subject_id,
      v_tier,
      'qr_manual',
      v_order.id,
      'active',
      v_admin_id,
      COALESCE(NULLIF(BTRIM(COALESCE(p_note, '')), ''), v_order.upi_reference),
      NOW(),
      NOW() + make_interval(days => COALESCE(v_order.validity_days, 180)),
      NOW()
    )
    ON CONFLICT (user_id, subject_id) DO UPDATE SET
      access_tier = CASE
        WHEN public.predicted_questions_access.access_tier = 'questions_with_answers'
          AND public.predicted_questions_access.status = 'active'
          AND public.predicted_questions_access.expires_at > NOW()
          AND EXCLUDED.access_tier = 'questions'
        THEN 'questions_with_answers'
        ELSE EXCLUDED.access_tier
      END,
      payment_method = 'qr_manual',
      order_id = EXCLUDED.order_id,
      status = 'active',
      granted_by = v_admin_id,
      note = COALESCE(EXCLUDED.note, public.predicted_questions_access.note),
      activated_at = NOW(),
      expires_at = GREATEST(public.predicted_questions_access.expires_at, EXCLUDED.expires_at),
      updated_at = NOW();
  ELSE
    UPDATE public.predicted_questions_payment_order
    SET status = 'rejected',
        reviewed_by = v_admin_id,
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_order_id
    RETURNING * INTO v_order;
  END IF;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_predicted_qr_order(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_predicted_qr_order(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Admin RPC: search students by name, email, phone, or USN for manual QR activation.
CREATE OR REPLACE FUNCTION public.admin_search_students_for_predicted_access(
  p_query TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 15
)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  usn TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_q TEXT := BTRIM(COALESCE(p_query, ''));
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 15), 1), 50);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), au.email::TEXT, 'Student') AS full_name,
    au.email::TEXT AS email,
    u.phone::TEXT AS phone,
    u.usn::TEXT AS usn
  FROM public.app_user u
  LEFT JOIN auth.users au ON au.id = u.id
  WHERE v_q = ''
     OR u.full_name ILIKE '%' || v_q || '%'
     OR u.phone ILIKE '%' || v_q || '%'
     OR u.usn ILIKE '%' || v_q || '%'
     OR au.email ILIKE '%' || v_q || '%'
  ORDER BY u.created_at DESC
  LIMIT v_lim;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_search_students_for_predicted_access(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_students_for_predicted_access(TEXT, INTEGER) TO authenticated, service_role;

-- Admin RPC: list recent orders / QR requests and active Predicted Questions grants.
CREATE OR REPLACE FUNCTION public.admin_list_predicted_questions_management(
  p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_orders JSONB;
  v_grants JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  INTO v_orders
  FROM (
    SELECT jsonb_build_object(
      'id', o.id,
      'user_id', o.user_id,
      'subject_id', o.subject_id,
      'access_tier', o.access_tier,
      'amount_total', o.amount_total,
      'amount_paid', o.amount_paid,
      'currency', o.currency,
      'payment_gateway', o.payment_gateway,
      'status', o.status,
      'upi_reference', o.upi_reference,
      'student_note', o.student_note,
      'created_at', o.created_at,
      'student_name', COALESCE(NULLIF(BTRIM(u.full_name), ''), au.email::TEXT, 'Student'),
      'student_email', au.email::TEXT,
      'student_phone', u.phone::TEXT,
      'subject_name', COALESCE(NULLIF(BTRIM(s.full_name), ''), s.canonical_name)
    ) AS row_data
    FROM public.predicted_questions_payment_order o
    LEFT JOIN public.app_user u ON u.id = o.user_id
    LEFT JOIN auth.users au ON au.id = o.user_id
    LEFT JOIN public.subject s ON s.id = o.subject_id
    ORDER BY
      CASE WHEN o.status = 'qr_pending' THEN 0 ELSE 1 END,
      o.created_at DESC
    LIMIT v_lim
  ) sub;

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  INTO v_grants
  FROM (
    SELECT jsonb_build_object(
      'id', a.id,
      'user_id', a.user_id,
      'subject_id', a.subject_id,
      'access_tier', a.access_tier,
      'payment_method', a.payment_method,
      'status', a.status,
      'note', a.note,
      'activated_at', a.activated_at,
      'expires_at', a.expires_at,
      'student_name', COALESCE(NULLIF(BTRIM(u.full_name), ''), au.email::TEXT, 'Student'),
      'student_email', au.email::TEXT,
      'student_phone', u.phone::TEXT,
      'subject_name', COALESCE(NULLIF(BTRIM(s.full_name), ''), s.canonical_name)
    ) AS row_data
    FROM public.predicted_questions_access a
    LEFT JOIN public.app_user u ON u.id = a.user_id
    LEFT JOIN auth.users au ON au.id = a.user_id
    LEFT JOIN public.subject s ON s.id = a.subject_id
    WHERE a.status = 'active' AND a.expires_at > NOW()
    ORDER BY a.updated_at DESC
    LIMIT v_lim
  ) sub;

  RETURN jsonb_build_object(
    'orders', v_orders,
    'grants', v_grants
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_predicted_questions_management(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_predicted_questions_management(INTEGER) TO authenticated, service_role;
