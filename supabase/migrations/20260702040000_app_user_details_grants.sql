-- Additive migration: supports the post-login "student details" step
-- (University, Program, Branch, Semester, Phone) collected via
-- src/components/DetailsForm.jsx. Safe to run against the live
-- database — no DROP, no data loss.
--
-- Run this in the Supabase SQL editor (Dashboard -> SQL Editor) since
-- this repo has no CLI/service-role access configured to auto-apply it.

-- Tracks whether the phone number on file has been verified (e.g. via a
-- future OTP step). Always false right after the details form is saved.
ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false;

-- ── MISSING GRANTS ───────────────────────────────────────────────────
-- Schema-level USAGE has to be granted before any table-level grant can
-- take effect — without it every query fails with "permission denied
-- for schema public" (42501) no matter what table grants exist below.
GRANT USAGE ON SCHEMA public TO authenticated;

-- Table-level grants are separate from RLS policies — without these,
-- the details form's catalog dropdowns and the app_user read/write both
-- fail with permission-denied regardless of RLS being correctly set up.
GRANT SELECT, INSERT, UPDATE ON public.app_user TO authenticated;
GRANT SELECT ON public.university, public.program, public.branch TO authenticated;

-- ── MISSING RLS POLICIES ─────────────────────────────────────────────
-- The GRANTs above only unlock the table at the privilege-system level.
-- university/program/branch have RLS enabled with no policy for
-- `authenticated`, so every SELECT silently returns zero rows (no
-- error) even with the grant in place. These are public catalog data
-- (no student-specific info), so any authenticated user may read them.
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
