-- ============================================================
-- AI-generated model question papers (cache table + storage bucket)
--
-- Backs the "AI-generated model papers" section on the Predicted
-- Questions page: a Supabase Edge Function (supabase/functions/
-- generate-model-papers) analyses a subject's historical question
-- bank with Gemini, renders 3 VTU-format PDFs, uploads them to the
-- `model-papers` storage bucket, and caches the result here — so the
-- (paid) Gemini call only ever runs once per subject; every student
-- after the first is served the cached PDFs straight from this table.
--
-- Idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS / ON CONFLICT),
-- safe to re-run. Run in the Supabase SQL editor (Dashboard -> SQL
-- Editor, role "postgres") — same convention as the other migrations
-- in this folder.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── 1. Cache table ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.model_question_paper (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  paper_number SMALLINT NOT NULL CHECK (paper_number BETWEEN 1 AND 3),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL DEFAULT '',
  pdf_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
  source_question_count INTEGER NOT NULL DEFAULT 0,
  model_used TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subject_id, paper_number)
);

CREATE INDEX IF NOT EXISTS model_question_paper_subject_id_idx
  ON public.model_question_paper (subject_id);

-- ── 2. Grants ─────────────────────────────────────────────────────────
-- Read-only from the client, same as every other content/catalog table
-- — all writes happen via the service-role-only Edge Function.
GRANT SELECT ON public.model_question_paper TO authenticated;

-- ── 3. RLS ────────────────────────────────────────────────────────────
-- No user-specific data in this table (it's a shared cache keyed only
-- by subject), so every authenticated student can read every row,
-- including 'generating'/'failed' ones — the UI uses that to avoid
-- kicking off a duplicate Gemini call while one is already in flight.
ALTER TABLE public.model_question_paper ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view model question papers" ON public.model_question_paper;
CREATE POLICY "Authenticated users can view model question papers"
  ON public.model_question_paper FOR SELECT
  TO authenticated
  USING (true);

-- ── 4. Storage bucket ─────────────────────────────────────────────────
-- Public bucket: these are our own AI-generated PDFs (not copyrighted
-- scans), so a public bucket lets `getPublicUrl()` serve them directly
-- without needing a `storage.objects` SELECT policy. Uploads only ever
-- happen from the Edge Function using the service-role key, which
-- bypasses RLS entirely, so no INSERT/UPDATE policy is needed either.
-- Path layout: {university short_name}/{program code}/{branch code}/
-- {subject canonical_name}/model-paper-{1|2|3}.pdf
INSERT INTO storage.buckets (id, name, public)
VALUES ('model-papers', 'model-papers', true)
ON CONFLICT (id) DO NOTHING;
