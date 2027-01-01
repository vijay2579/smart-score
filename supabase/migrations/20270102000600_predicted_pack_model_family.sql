-- Predicted Questions: keep one pack per (subject, scheme, AI model family) so
-- the student page can switch between the Gemini 3.1 and Gemini 4 predictions.
-- Existing packs were generated with gemini-3.1-flash-lite -> 'v31'.
ALTER TABLE public.predicted_question_pack
  ADD COLUMN IF NOT EXISTS model_family TEXT NOT NULL DEFAULT 'v31';

ALTER TABLE public.predicted_question_pack
  DROP CONSTRAINT IF EXISTS predicted_question_pack_subject_scheme_model_unique;

ALTER TABLE public.predicted_question_pack
  DROP CONSTRAINT IF EXISTS predicted_question_pack_subject_scheme_unique;

ALTER TABLE public.predicted_question_pack
  ADD CONSTRAINT predicted_question_pack_subject_scheme_model_unique
  UNIQUE (subject_id, scheme_year, model_family);

ALTER TABLE public.predicted_question_pack
  ADD CONSTRAINT predicted_question_pack_model_family_check
  CHECK (model_family IN ('v31', 'v4'));
