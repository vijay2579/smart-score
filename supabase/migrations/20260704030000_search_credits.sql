-- Syllabus-search credits: free users get 1 included search, paid users
-- (any active subject subscription) get 5. Extra packs are sold via
-- search_credit_pack / search_credit_order and Razorpay.

CREATE TABLE IF NOT EXISTS public.search_credit_pack (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credits INTEGER NOT NULL CHECK (credits > 0),
  amount NUMERIC(8, 2) NOT NULL CHECK (amount >= 0),
  currency VARCHAR(5) NOT NULL DEFAULT 'INR',
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.search_credit_pack (credits, amount, sort_order)
SELECT v.credits, v.amount, v.sort_order
FROM (VALUES (5, 29::numeric, 1), (10, 49::numeric, 2), (20, 79::numeric, 3)) AS v(credits, amount, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.search_credit_pack);

CREATE TABLE IF NOT EXISTS public.user_search_credit (
  user_id UUID PRIMARY KEY REFERENCES public.app_user(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  included_granted INTEGER NOT NULL DEFAULT 0 CHECK (included_granted >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.search_credit_order (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.app_user(id),
  pack_id UUID NOT NULL REFERENCES public.search_credit_pack(id),
  credits INTEGER NOT NULL CHECK (credits > 0),
  amount_total NUMERIC(8, 2) NOT NULL,
  amount_paid NUMERIC(8, 2) NOT NULL DEFAULT 0,
  currency VARCHAR(5) NOT NULL DEFAULT 'INR',
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed', 'expired')),
  payment_gateway VARCHAR(50),
  gateway_order_id VARCHAR(100) UNIQUE,
  gateway_payment_id VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS search_credit_order_user_idx
  ON public.search_credit_order (user_id, created_at DESC);

GRANT SELECT ON public.search_credit_pack TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.search_credit_pack TO authenticated;
GRANT SELECT ON public.user_search_credit TO authenticated;
GRANT SELECT ON public.search_credit_order TO authenticated;

ALTER TABLE public.search_credit_pack ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_search_credit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_credit_order ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view credit packs" ON public.search_credit_pack;
CREATE POLICY "Anyone authenticated can view credit packs"
  ON public.search_credit_pack FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage credit packs" ON public.search_credit_pack;
CREATE POLICY "Admins manage credit packs"
  ON public.search_credit_pack FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "own_search_credits" ON public.user_search_credit;
CREATE POLICY "own_search_credits"
  ON public.user_search_credit FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_credit_orders" ON public.search_credit_order;
CREATE POLICY "own_credit_orders"
  ON public.search_credit_order FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Grants included credits (1 free / 5 paid) and returns the balance.
CREATE OR REPLACE FUNCTION public.get_my_search_credits()
RETURNS TABLE (
  balance INTEGER,
  included_granted INTEGER,
  included_limit INTEGER,
  is_paid_user BOOLEAN,
  is_admin BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_paid BOOLEAN := false;
  v_limit INTEGER := 1;
  v_row public.user_search_credit%ROWTYPE;
  v_delta INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(au.is_admin, false) INTO v_is_admin
  FROM public.app_user au
  WHERE au.id = v_uid;

  IF v_is_admin THEN
    RETURN QUERY SELECT 999999, 0, 0, true, true;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.subscription s
    WHERE s.user_id = v_uid
      AND s.status = 'active'
      AND s.expires_at > now()
  ) INTO v_is_paid;

  v_limit := CASE WHEN v_is_paid THEN 5 ELSE 1 END;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (v_uid, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.user_search_credit WHERE user_id = v_uid FOR UPDATE;

  IF v_row.included_granted < v_limit THEN
    v_delta := v_limit - v_row.included_granted;
    UPDATE public.user_search_credit
    SET
      balance = balance + v_delta,
      included_granted = v_limit,
      updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_row;
  END IF;

  RETURN QUERY SELECT v_row.balance, v_row.included_granted, v_limit, v_is_paid, false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_search_credits() TO authenticated;

-- Atomically consumes one credit after included grant. Returns ok=false
-- when the balance is already zero.
CREATE OR REPLACE FUNCTION public.consume_search_credit()
RETURNS TABLE (ok BOOLEAN, balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Ensure included credits are applied first.
  PERFORM public.get_my_search_credits();

  IF COALESCE((SELECT is_admin FROM public.app_user WHERE id = v_uid), false) THEN
    RETURN QUERY SELECT true, 999999;
    RETURN;
  END IF;

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = v_uid
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_balance;
  ELSE
    RETURN QUERY SELECT false, 0;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_search_credit() TO authenticated;
