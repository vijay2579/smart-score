-- Per-subject, per-scheme (2022 vs 2025) syllabus-based 40-question prediction pack cache.
-- Uses the exact same Gemini topic/keyword extraction + hybrid lexical/semantic retrieval +
-- module-balanced deduplication (max 8/module, 40 total) as syllabus-search.

CREATE TABLE IF NOT EXISTS public.predicted_question_pack (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  scheme_year SMALLINT NOT NULL CHECK (scheme_year IN (0, 2022, 2025)),
  syllabus_id UUID REFERENCES public.vtu_syllabus(id) ON DELETE SET NULL,
  syllabus_code TEXT,
  syllabus_title TEXT,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('generating', 'ready', 'failed')),
  completed_paper_count INTEGER NOT NULL DEFAULT 0,
  extracted_topics TEXT[] NOT NULL DEFAULT '{}',
  extracted_keywords TEXT[] NOT NULL DEFAULT '{}',
  questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  retrieval_info JSONB,
  model_used TEXT,
  failure_detail TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT predicted_question_pack_subject_scheme_unique UNIQUE (subject_id, scheme_year)
);

CREATE INDEX IF NOT EXISTS idx_predicted_question_pack_subject
  ON public.predicted_question_pack (subject_id, scheme_year);

ALTER TABLE public.predicted_question_pack ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read predicted question packs" ON public.predicted_question_pack;
CREATE POLICY "Admins can read predicted question packs"
  ON public.predicted_question_pack
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

REVOKE ALL ON TABLE public.predicted_question_pack FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.predicted_question_pack TO authenticated;
GRANT ALL ON TABLE public.predicted_question_pack TO service_role;
