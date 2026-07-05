-- ============================================================
-- Smart Score — additive schema updates (existing databases)
--
-- Run this on a LIVE Supabase project that already has 01 + 02
-- applied. Safe to re-run — every statement is idempotent.
--
-- Do NOT run on a brand-new project (01_schema.sql already includes
-- these columns). Fresh install order:
--   01_schema.sql → 02_permissions.sql
--
-- Live project order when adding new columns:
--   03_additive_updates.sql  (this file)
--   — no 02_permissions.sql re-run needed unless this file says so
-- ============================================================


-- ── My details: "Other" college name ─────────────────────────
-- When a student cannot find their college in engineering_colleges,
-- DetailsPage saves the typed name here and clears college_id.
-- Permissions: existing app_user GRANT + own_profile RLS (02_permissions.sql).

ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS college_other_name TEXT;

COMMENT ON COLUMN public.app_user.college_other_name IS
  'Free-text college from My details when student picks Other; college_id is null.';


-- ── Student feedback & one-time app rating ───────────────────
-- Tables: user_app_rating (one row per user), user_feedback (many).
-- Permissions: 02_permissions.sql — own_* + admin_read_all_* policies.

CREATE TABLE IF NOT EXISTS public.user_app_rating (
    user_id UUID PRIMARY KEY REFERENCES public.app_user(id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.app_user(id) ON DELETE CASCADE,
    category VARCHAR(20) NOT NULL CHECK (category IN ('suggestion', 'complaint', 'other')),
    message TEXT NOT NULL CHECK (char_length(trim(message)) >= 10),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_feedback_user_created
  ON public.user_feedback(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_feedback_created
  ON public.user_feedback(created_at DESC);

ALTER TABLE public.user_app_rating ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.user_app_rating TO authenticated;
GRANT SELECT, INSERT ON public.user_feedback TO authenticated;

DROP POLICY IF EXISTS "own_app_rating_select" ON public.user_app_rating;
CREATE POLICY "own_app_rating_select" ON public.user_app_rating
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_app_rating_insert" ON public.user_app_rating;
CREATE POLICY "own_app_rating_insert" ON public.user_app_rating
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_app_ratings" ON public.user_app_rating;
CREATE POLICY "admin_read_all_app_ratings" ON public.user_app_rating
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "own_feedback_select" ON public.user_feedback;
CREATE POLICY "own_feedback_select" ON public.user_feedback
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_feedback_insert" ON public.user_feedback;
CREATE POLICY "own_feedback_insert" ON public.user_feedback
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_feedback" ON public.user_feedback;
CREATE POLICY "admin_read_all_feedback" ON public.user_feedback
  FOR SELECT USING (public.is_admin_user());
