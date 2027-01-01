-- Add configurable refund guarantee marks & refund window to predicted_questions_settings.
-- Applies to both Questions Only and Questions + 10-Mark Answers tiers.

ALTER TABLE public.predicted_questions_settings
  ADD COLUMN IF NOT EXISTS refund_guarantee_marks INTEGER NOT NULL DEFAULT 110
    CHECK (refund_guarantee_marks >= 0 AND refund_guarantee_marks <= 200),
  ADD COLUMN IF NOT EXISTS refund_guarantee_total_marks INTEGER NOT NULL DEFAULT 200
    CHECK (refund_guarantee_total_marks > 0),
  ADD COLUMN IF NOT EXISTS refund_window_hours INTEGER NOT NULL DEFAULT 24
    CHECK (refund_window_hours > 0);

DROP FUNCTION IF EXISTS public.save_predicted_questions_settings(
  BOOLEAN, BOOLEAN, NUMERIC, NUMERIC, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT
);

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
  p_qr_instructions TEXT DEFAULT NULL,
  p_refund_guarantee_marks INTEGER DEFAULT 110,
  p_refund_guarantee_total_marks INTEGER DEFAULT 200,
  p_refund_window_hours INTEGER DEFAULT 24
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

  IF p_refund_guarantee_total_marks IS NULL OR p_refund_guarantee_total_marks <= 0 THEN
    RAISE EXCEPTION 'Refund guarantee total marks must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_refund_guarantee_marks IS NULL OR p_refund_guarantee_marks < 0 OR p_refund_guarantee_marks > p_refund_guarantee_total_marks THEN
    RAISE EXCEPTION 'Refund guarantee marks must be between 0 and total marks'
      USING ERRCODE = '22023';
  END IF;

  IF p_refund_window_hours IS NULL OR p_refund_window_hours <= 0 THEN
    RAISE EXCEPTION 'Refund window hours must be greater than 0'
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
    refund_guarantee_marks,
    refund_guarantee_total_marks,
    refund_window_hours,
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
    COALESCE(p_refund_guarantee_marks, 110),
    COALESCE(p_refund_guarantee_total_marks, 200),
    COALESCE(p_refund_window_hours, 24),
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
    refund_guarantee_marks = EXCLUDED.refund_guarantee_marks,
    refund_guarantee_total_marks = EXCLUDED.refund_guarantee_total_marks,
    refund_window_hours = EXCLUDED.refund_window_hours,
    updated_at = NOW();

  RETURN QUERY
  SELECT * FROM public.predicted_questions_settings WHERE id = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.save_predicted_questions_settings(
  BOOLEAN, BOOLEAN, NUMERIC, NUMERIC, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_predicted_questions_settings(
  BOOLEAN, BOOLEAN, NUMERIC, NUMERIC, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER
) TO authenticated, service_role;
