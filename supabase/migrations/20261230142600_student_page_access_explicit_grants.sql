-- Supabase defaults can grant new tables/functions to browser roles directly.
-- Mutations must go only through the admin-checked SECURITY DEFINER RPC.
-- This migration changes privileges on the new settings objects only.
REVOKE ALL ON TABLE public.student_page_access FROM anon, authenticated;
GRANT SELECT ON TABLE public.student_page_access TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.student_page_access TO service_role;

REVOKE ALL ON FUNCTION public.save_student_page_access(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_student_page_access(JSONB) TO authenticated, service_role;
