-- ============================================================
-- Consolidated migration
--
-- Replaces the following (now-removed) migrations, applied in this
-- order against the live database:
--   20260702040000_app_user_details_grants.sql
--   20260702050000_app_user_personal_details.sql
--   20260702060000_app_user_college_fk.sql
--   20260703000000_content_tables_grants.sql
--   20260703020000_content_tables_rls_policies.sql
--
-- Kept as a single file for a clean history — every statement here is
-- idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS / etc.), so it's
-- safe to run again against a database that already has these changes,
-- and it's also what you'd run start-to-finish against a fresh
-- database that only has the master schema script applied.
--
-- Run this in the Supabase SQL editor (Dashboard -> SQL Editor, role
-- set to "postgres") — a low-privilege role cannot run GRANT/ALTER.
-- ============================================================


-- ── 1. app_user columns ──────────────────────────────────────────────
-- Collected via the "My details" page (src/components/DetailsForm.jsx):
-- personal info (first/last name), a college looked up from the
-- engineering_colleges catalog (BIGINT-keyed, unlike the UUID-keyed
-- university/program/branch catalogs), and a verification flag that's
-- always reset to false whenever details are (re)saved.
ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT,
  ADD COLUMN IF NOT EXISTS college_id BIGINT REFERENCES public.engineering_colleges(id);


-- ── 2. Grants ─────────────────────────────────────────────────────────
-- Schema-level USAGE has to be granted before any table-level grant can
-- take effect — without it every query fails with "permission denied
-- for schema public" (42501) no matter what table grants exist below.
GRANT USAGE ON SCHEMA public TO authenticated;

-- Student profile + its catalog dropdowns.
GRANT SELECT, INSERT, UPDATE ON public.app_user TO authenticated;
GRANT SELECT ON public.university, public.program, public.branch TO authenticated;
GRANT SELECT ON public.engineering_colleges TO authenticated;

-- Academic-content catalog/question-bank tables. Read-only from the
-- client; all writes happen via the service-role-only ingestion RPCs.
GRANT SELECT ON public.scheme TO authenticated;
GRANT SELECT ON public.subject TO authenticated;
GRANT SELECT ON public.subject_alias TO authenticated;
GRANT SELECT ON public.topic TO authenticated;
GRANT SELECT ON public.question TO authenticated;
GRANT SELECT ON public.question_paper TO authenticated;
GRANT SELECT ON public.question_appearance TO authenticated;
GRANT SELECT ON public.question_solution TO authenticated;

-- subject_pricing is readable so pricing can be *displayed*, even
-- though v1 doesn't enforce the paywall itself yet.
GRANT SELECT ON public.subject_pricing TO authenticated;

-- Views are separate grantable objects from their underlying tables.
GRANT SELECT ON public.question_with_appearances TO authenticated;

-- Per-user tables — RLS (below) restricts rows to auth.uid(), but the
-- table-level grant still has to exist for those policies to ever be
-- reachable at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_bookmark TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_progress TO authenticated;
GRANT SELECT, INSERT ON public.content_report TO authenticated;

-- Students can see their own subscriptions/orders (RLS: own_subscriptions,
-- own_orders) but never write them directly — writes are service-role
-- only per the "service_writes_*" policies.
GRANT SELECT ON public.subscription TO authenticated;
GRANT SELECT ON public.payment_order TO authenticated;


-- ── 3. RLS policies for public catalog/content tables ───────────────
-- These are meant to be public catalog/content data (no student-specific
-- info) per the master schema's own comments — but RLS ends up enabled
-- on them anyway (whether via a migration, the Supabase dashboard's
-- default-on-create behavior, or its security linter), and with zero
-- policies defined, every SELECT from `authenticated` silently returns
-- "200 OK, []" instead of an error — the GRANTs above alone aren't
-- enough. A blanket "any authenticated user can read everything" policy
-- is the correct, permanent fix, regardless of why RLS ended up on.
ALTER TABLE public.university ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view universities" ON public.university;
CREATE POLICY "Authenticated users can view universities"
  ON public.university FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.program ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view programs" ON public.program;
CREATE POLICY "Authenticated users can view programs"
  ON public.program FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.branch ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view branches" ON public.branch;
CREATE POLICY "Authenticated users can view branches"
  ON public.branch FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.engineering_colleges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view engineering colleges" ON public.engineering_colleges;
CREATE POLICY "Authenticated users can view engineering colleges"
  ON public.engineering_colleges FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.scheme ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view schemes" ON public.scheme;
CREATE POLICY "Authenticated users can view schemes"
  ON public.scheme FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subjects" ON public.subject;
CREATE POLICY "Authenticated users can view subjects"
  ON public.subject FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject_alias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subject aliases" ON public.subject_alias;
CREATE POLICY "Authenticated users can view subject aliases"
  ON public.subject_alias FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.topic ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view topics" ON public.topic;
CREATE POLICY "Authenticated users can view topics"
  ON public.topic FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view questions" ON public.question;
CREATE POLICY "Authenticated users can view questions"
  ON public.question FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_paper ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question papers" ON public.question_paper;
CREATE POLICY "Authenticated users can view question papers"
  ON public.question_paper FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_appearance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question appearances" ON public.question_appearance;
CREATE POLICY "Authenticated users can view question appearances"
  ON public.question_appearance FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_solution ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question solutions" ON public.question_solution;
CREATE POLICY "Authenticated users can view question solutions"
  ON public.question_solution FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject_pricing ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subject pricing" ON public.subject_pricing;
CREATE POLICY "Authenticated users can view subject pricing"
  ON public.subject_pricing FOR SELECT
  TO authenticated
  USING (true);
