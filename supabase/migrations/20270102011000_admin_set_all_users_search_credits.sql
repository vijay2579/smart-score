-- Allow admins to set every existing user's search credit balance to an exact
-- value (for example, resetting all users to 2 credits from Admin Users).
CREATE OR REPLACE FUNCTION public.admin_set_all_users_search_credits(p_balance integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_affected_users integer := 0;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can set search credits.';
  END IF;

  IF p_balance IS NULL OR p_balance < 0 OR p_balance > 10000 THEN
    RAISE EXCEPTION 'Credits must be between 0 and 10000.';
  END IF;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  SELECT au.id, p_balance, 0, now()
  FROM public.app_user au
  ON CONFLICT (user_id) DO UPDATE
  SET
    balance = EXCLUDED.balance,
    updated_at = now();

  GET DIAGNOSTICS v_affected_users = ROW_COUNT;

  RETURN jsonb_build_object(
    'affected_users', v_affected_users,
    'balance', p_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_all_users_search_credits(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_all_users_search_credits(integer) TO authenticated;
