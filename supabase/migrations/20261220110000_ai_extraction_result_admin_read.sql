-- Per-paper Gemini usage/cost is logged by parse-question-paper into
-- ai_extraction_result. Admins need to read it to see the cost of each
-- paper on the Paper processing and Reprocess queue pages.
DROP POLICY IF EXISTS admin_read_ai_extraction_result ON public.ai_extraction_result;
CREATE POLICY admin_read_ai_extraction_result ON public.ai_extraction_result
  FOR SELECT TO authenticated
  USING (public.is_admin_user());

GRANT SELECT ON public.ai_extraction_result TO authenticated;
