-- Per-student-page login policy. This migration is intentionally unrelated to
-- paper processing, corpus data, Auth rows, or existing academic RLS policies.
CREATE TABLE IF NOT EXISTS public.student_page_access (
  page_key TEXT PRIMARY KEY CHECK (page_key IN (
    'dashboard',
    'mostAppeared',
    'predictionAnalysis',
    'mostTopics',
    'mostKeywords',
    'predicted',
    'browsePaper',
    'bookmarks',
    'syllabusSearch',
    'insights',
    'insightReport',
    'compareQuestionPaper',
    'vtuResults',
    'subscriptions',
    'details'
  )),
  login_required BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.student_page_access (page_key, login_required)
VALUES
  ('dashboard', FALSE),
  ('mostAppeared', FALSE),
  ('predictionAnalysis', FALSE),
  ('mostTopics', FALSE),
  ('mostKeywords', FALSE),
  ('predicted', FALSE),
  ('browsePaper', FALSE),
  ('bookmarks', FALSE),
  ('syllabusSearch', FALSE),
  ('insights', FALSE),
  ('insightReport', FALSE),
  ('compareQuestionPaper', FALSE),
  ('vtuResults', FALSE),
  ('subscriptions', FALSE),
  ('details', FALSE)
ON CONFLICT (page_key) DO NOTHING;

ALTER TABLE public.student_page_access ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.student_page_access TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_page_access TO service_role;

DROP POLICY IF EXISTS "Anyone can read student page access" ON public.student_page_access;
CREATE POLICY "Anyone can read student page access"
  ON public.student_page_access
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Admins manage student page access" ON public.student_page_access;
CREATE POLICY "Admins manage student page access"
  ON public.student_page_access
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

CREATE OR REPLACE FUNCTION public.save_student_page_access(p_settings JSONB)
RETURNS SETOF public.student_page_access
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed CONSTANT TEXT[] := ARRAY[
    'dashboard',
    'mostAppeared',
    'predictionAnalysis',
    'mostTopics',
    'mostKeywords',
    'predicted',
    'browsePaper',
    'bookmarks',
    'syllabusSearch',
    'insights',
    'insightReport',
    'compareQuestionPaper',
    'vtuResults',
    'subscriptions',
    'details'
  ];
  v_key TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Administrator access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Settings must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM jsonb_object_keys(p_settings)) <> cardinality(v_allowed)
     OR EXISTS (
       SELECT 1
       FROM jsonb_object_keys(p_settings) AS supplied(key)
       WHERE NOT (supplied.key = ANY(v_allowed))
     )
     OR EXISTS (
       SELECT 1
       FROM unnest(v_allowed) AS expected(key)
       WHERE NOT (p_settings ? expected.key)
     ) THEN
    RAISE EXCEPTION 'Settings must contain exactly the registered page keys'
      USING ERRCODE = '22023';
  END IF;

  FOREACH v_key IN ARRAY v_allowed LOOP
    IF jsonb_typeof(p_settings -> v_key) <> 'boolean' THEN
      RAISE EXCEPTION 'Each page setting must be boolean'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  INSERT INTO public.student_page_access (page_key, login_required, updated_at)
  SELECT key, value::BOOLEAN, NOW()
  FROM jsonb_each_text(p_settings)
  ON CONFLICT (page_key) DO UPDATE
    SET login_required = EXCLUDED.login_required,
        updated_at = EXCLUDED.updated_at;

  RETURN QUERY
  SELECT page_key, login_required, updated_at
  FROM public.student_page_access
  ORDER BY array_position(v_allowed, page_key);
END;
$$;

REVOKE ALL ON FUNCTION public.save_student_page_access(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_student_page_access(JSONB) TO authenticated, service_role;
