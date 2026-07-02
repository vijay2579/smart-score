-- Additive migration: personal-info fields for the "My details" page
-- (First name, Last name, College, City) — free-text fields, separate
-- from the existing catalog-based University/Program/Branch selects.
-- Safe to run against the live database — no DROP, no data loss.
--
-- Run this in the Supabase SQL editor (Dashboard -> SQL Editor, role
-- set to "postgres") since this repo has no CLI/service-role access
-- configured to auto-apply it.
ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT,
  ADD COLUMN IF NOT EXISTS college TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT;

-- No new grants needed — app_user already has SELECT/INSERT/UPDATE
-- granted to `authenticated` from the previous migration
-- (20260702040000_app_user_details_grants.sql).
