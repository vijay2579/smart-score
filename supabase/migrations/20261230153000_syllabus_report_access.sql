-- Separate report-specific access policy. This does not alter the existing
-- student_page_access switches or any academic/question RLS policy.
CREATE TABLE IF NOT EXISTS public.syllabus_report_access (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  signin_required BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.syllabus_report_access (id, signin_required)
VALUES (1, TRUE)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.syllabus_report_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read syllabus report access" ON public.syllabus_report_access;
CREATE POLICY "Anyone can read syllabus report access"
  ON public.syllabus_report_access
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Supabase grants browser roles broad default privileges on new tables. Revoke
-- every browser write and explicitly restore only the intended read privilege.
REVOKE ALL ON TABLE public.syllabus_report_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.syllabus_report_access TO anon, authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.syllabus_report_access FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_syllabus_report_access(p_signin_required BOOLEAN)
RETURNS SETOF public.syllabus_report_access
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_signin_required IS NULL THEN
    RAISE EXCEPTION 'signin_required must be a non-null boolean'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.syllabus_report_access
  SET signin_required = p_signin_required,
      updated_at = NOW()
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Syllabus report access policy is unavailable'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  SELECT id, signin_required, updated_at
  FROM public.syllabus_report_access
  WHERE id = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.save_syllabus_report_access(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_syllabus_report_access(BOOLEAN) TO authenticated, service_role;
