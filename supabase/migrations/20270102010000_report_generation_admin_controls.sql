-- Independent admin controls for Syllabus Search report generation (default ₹49)
-- and ensuring Predicted Questions paywall is active with 5-question preview.

ALTER TABLE public.search_credit_settings
  ADD COLUMN IF NOT EXISTS report_paywall_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS report_price_amount NUMERIC(10, 2) NOT NULL DEFAULT 49
    CHECK (report_price_amount >= 0);

UPDATE public.search_credit_settings
SET
  report_paywall_enabled = COALESCE(report_paywall_enabled, true),
  report_price_amount = COALESCE(report_price_amount, 49),
  updated_at = now()
WHERE id = 1;

-- Keep the 1-credit pack aligned with the ₹49 report price
UPDATE public.search_credit_pack
SET amount = 49, updated_at = now()
WHERE credits = 1 AND is_active = true;

-- Ensure Predicted Questions Questions-Only paywall is enabled with 5 free preview questions
UPDATE public.predicted_questions_settings
SET
  questions_only_paywall_enabled = true,
  free_questions_count = 5,
  updated_at = now()
WHERE id = 1;

CREATE OR REPLACE FUNCTION public.get_my_search_credits()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_paid BOOLEAN := false;
  v_limit INTEGER := 1;
  v_per_subject INTEGER := 5;
  v_report_paywall BOOLEAN := true;
  v_report_price NUMERIC(10, 2) := 49;
  v_balance INTEGER := 0;
  v_included_granted INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(au.is_admin, false) INTO v_is_admin
  FROM public.app_user au
  WHERE au.id = v_uid;

  SELECT
    COALESCE(s.credits_per_subject, 5),
    COALESCE(s.free_included_credits, 1),
    COALESCE(s.report_paywall_enabled, true),
    COALESCE(s.report_price_amount, 49)
  INTO v_per_subject, v_limit, v_report_paywall, v_report_price
  FROM public.search_credit_settings s
  WHERE s.id = 1;

  IF v_per_subject IS NULL THEN v_per_subject := 5; END IF;
  IF v_limit IS NULL THEN v_limit := 1; END IF;
  IF v_report_paywall IS NULL THEN v_report_paywall := true; END IF;
  IF v_report_price IS NULL THEN v_report_price := 49; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.subscription s
    WHERE s.user_id = v_uid
      AND s.status = 'active'
      AND s.expires_at > now()
  ) INTO v_is_paid;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (v_uid, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT usc.balance, usc.included_granted
  INTO v_balance, v_included_granted
  FROM public.user_search_credit usc
  WHERE usc.user_id = v_uid
  FOR UPDATE;

  IF v_included_granted < v_limit THEN
    UPDATE public.user_search_credit usc
    SET
      balance = usc.balance + (v_limit - usc.included_granted),
      included_granted = v_limit,
      updated_at = now()
    WHERE usc.user_id = v_uid
    RETURNING usc.balance, usc.included_granted
    INTO v_balance, v_included_granted;
  END IF;

  RETURN jsonb_build_object(
    'balance', COALESCE(v_balance, 0),
    'included_granted', COALESCE(v_included_granted, 0),
    'included_limit', v_limit,
    'credits_per_subject', v_per_subject,
    'report_paywall_enabled', v_report_paywall,
    'report_price_amount', v_report_price,
    'is_paid_user', COALESCE(v_is_paid, false),
    'is_admin', v_is_admin
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.consume_search_credit_for(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_balance INTEGER;
  v_included_granted INTEGER;
  v_limit INTEGER := 1;
  v_report_paywall BOOLEAN := true;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required';
  END IF;

  IF COALESCE((SELECT is_admin FROM public.app_user WHERE id = p_user_id), false) THEN
    RETURN jsonb_build_object('ok', true, 'balance', NULL);
  END IF;

  SELECT
    COALESCE(s.free_included_credits, 1),
    COALESCE(s.report_paywall_enabled, true)
  INTO v_limit, v_report_paywall
  FROM public.search_credit_settings s
  WHERE s.id = 1;
  IF v_limit IS NULL THEN v_limit := 1; END IF;
  IF v_report_paywall IS NULL THEN v_report_paywall := true; END IF;

  -- When admin turns off paid report generation, allow free generation without deducting credits.
  IF NOT v_report_paywall THEN
    SELECT usc.balance INTO v_balance
    FROM public.user_search_credit usc
    WHERE usc.user_id = p_user_id;
    RETURN jsonb_build_object('ok', true, 'balance', COALESCE(v_balance, v_limit));
  END IF;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (p_user_id, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT usc.balance, usc.included_granted
  INTO v_balance, v_included_granted
  FROM public.user_search_credit usc
  WHERE usc.user_id = p_user_id
  FOR UPDATE;

  IF v_included_granted < v_limit THEN
    UPDATE public.user_search_credit usc
    SET
      balance = usc.balance + (v_limit - usc.included_granted),
      included_granted = v_limit,
      updated_at = now()
    WHERE usc.user_id = p_user_id
    RETURNING usc.balance, usc.included_granted
    INTO v_balance, v_included_granted;
  END IF;

  IF COALESCE(v_balance, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'balance', 0);
  END IF;

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = p_user_id
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'balance', v_balance);
  END IF;

  RETURN jsonb_build_object('ok', false, 'balance', 0);
END;
$function$;
