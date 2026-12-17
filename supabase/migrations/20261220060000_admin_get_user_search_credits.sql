-- Lets the admin Users page show each user's remaining search credits.
-- The table's RLS only exposes a user's own row, so admins read through
-- this SECURITY DEFINER function (admin check inside).
CREATE OR REPLACE FUNCTION public.admin_get_user_search_credits(p_user_ids uuid[])
RETURNS TABLE (user_id uuid, balance integer, included_granted integer, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can view search credits.';
  END IF;
  RETURN QUERY
    SELECT c.user_id, COALESCE(c.balance, 0), COALESCE(c.included_granted, 0), c.updated_at
    FROM unnest(p_user_ids) AS u(uid)
    LEFT JOIN public.user_search_credit c ON c.user_id = u.uid;
END;
$f$;
REVOKE EXECUTE ON FUNCTION public.admin_get_user_search_credits(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_search_credits(uuid[]) TO authenticated, service_role;
