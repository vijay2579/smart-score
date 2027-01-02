-- Allow unlocking 1 subject's Predicted Questions using 1 search credit
-- (earned by uploading a new question paper or buying a credit pack).

ALTER TABLE public.predicted_questions_access
  DROP CONSTRAINT IF EXISTS predicted_questions_access_payment_method_check;

ALTER TABLE public.predicted_questions_access
  ADD CONSTRAINT predicted_questions_access_payment_method_check
  CHECK ((payment_method)::text = ANY ((ARRAY[
    'razorpay'::character varying,
    'qr_manual'::character varying,
    'admin_grant'::character varying,
    'credit'::character varying
  ])::text[]));

CREATE OR REPLACE FUNCTION public.unlock_predicted_subject_with_credit(
  p_user_id uuid,
  p_subject_id uuid,
  p_validity_days integer DEFAULT 180
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_balance INTEGER := 0;
  v_included_granted INTEGER := 0;
  v_limit INTEGER := 1;
  v_existing_tier TEXT;
  v_expires_at TIMESTAMPTZ := now() + make_interval(days => GREATEST(COALESCE(p_validity_days, 180), 1));
BEGIN
  IF p_user_id IS NULL OR p_subject_id IS NULL THEN
    RAISE EXCEPTION 'user_id and subject_id are required';
  END IF;

  -- Check if user already has active predicted questions access for this subject.
  SELECT pqa.access_tier INTO v_existing_tier
  FROM public.predicted_questions_access pqa
  WHERE pqa.user_id = p_user_id
    AND pqa.subject_id = p_subject_id
    AND pqa.status = 'active'
    AND (pqa.expires_at IS NULL OR pqa.expires_at > now())
  LIMIT 1;

  IF v_existing_tier IS NOT NULL THEN
    SELECT COALESCE(usc.balance, 0) INTO v_balance
    FROM public.user_search_credit usc
    WHERE usc.user_id = p_user_id;
    RETURN jsonb_build_object(
      'ok', true,
      'already_unlocked', true,
      'balance', COALESCE(v_balance, 0),
      'access_tier', v_existing_tier
    );
  END IF;

  SELECT COALESCE(s.free_included_credits, 1) INTO v_limit
  FROM public.search_credit_settings s
  WHERE s.id = 1;
  IF v_limit IS NULL THEN v_limit := 1; END IF;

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
    RETURN jsonb_build_object('ok', false, 'balance', 0, 'reason', 'insufficient_credits');
  END IF;

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = p_user_id
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'balance', 0, 'reason', 'insufficient_credits');
  END IF;

  INSERT INTO public.predicted_questions_access (
    user_id,
    subject_id,
    access_tier,
    payment_method,
    status,
    expires_at,
    updated_at
  )
  VALUES (
    p_user_id,
    p_subject_id,
    'questions',
    'credit',
    'active',
    v_expires_at,
    now()
  )
  ON CONFLICT (user_id, subject_id) DO UPDATE
  SET
    access_tier = CASE
      WHEN public.predicted_questions_access.access_tier = 'questions_with_answers'
        AND public.predicted_questions_access.status = 'active'
        AND (public.predicted_questions_access.expires_at IS NULL OR public.predicted_questions_access.expires_at > now())
      THEN 'questions_with_answers'
      ELSE 'questions'
    END,
    payment_method = 'credit',
    status = 'active',
    expires_at = GREATEST(COALESCE(public.predicted_questions_access.expires_at, v_expires_at), v_expires_at),
    updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'already_unlocked', false,
    'balance', v_balance,
    'access_tier', 'questions',
    'expires_at', v_expires_at
  );
END;
$function$;
