-- The "My details" page now looks colleges up from the
-- engineering_colleges catalog via a searchable dropdown instead of
-- free text, so student records can be matched reliably to internal
-- exam records. The old free-text `college` column is left in place
-- (unused going forward) rather than dropped, to avoid losing any
-- data already collected.
--
-- engineering_colleges uses a BIGINT primary key (`id`), unlike the
-- UUID-keyed university/program/branch catalogs — college_id follows
-- suit here rather than UUID.
--
-- Run this in the Supabase SQL editor (Dashboard -> SQL Editor, role
-- set to "postgres") — a low-privilege role cannot run GRANT/ALTER.
ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS college_id BIGINT REFERENCES public.engineering_colleges(id);

ALTER TABLE public.engineering_colleges ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.engineering_colleges TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view engineering colleges" ON public.engineering_colleges;
CREATE POLICY "Authenticated users can view engineering colleges"
  ON public.engineering_colleges
  FOR SELECT
  TO authenticated
  USING (true);
