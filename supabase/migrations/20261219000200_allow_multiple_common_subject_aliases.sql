-- A common canonical subject can have a different VTU code in each branch
-- (for example Microcontrollers: BCS402 in CSE and BEE403 in EEE).
-- Keep scheme+code unique, but allow multiple aliases per canonical subject.
ALTER TABLE public.subject_alias
  DROP CONSTRAINT IF EXISTS subject_alias_scheme_id_subject_id_key;

-- Keep subject merging compatible with the relaxed alias cardinality. The
-- unique (scheme_id, normalized code) index still prevents duplicate codes.
CREATE OR REPLACE FUNCTION public.admin_merge_subjects(p_target uuid, p_sources uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s uuid;
BEGIN
  FOREACH s IN ARRAY p_sources LOOP
    IF s = p_target THEN CONTINUE; END IF;

    INSERT INTO public.subject_branch(subject_id, branch_id, source)
      SELECT p_target, branch_id, 'merge'
      FROM public.subject_branch
      WHERE subject_id = s
      ON CONFLICT DO NOTHING;

    UPDATE public.topic SET subject_id = p_target WHERE subject_id = s;

    INSERT INTO public.subject_alias(subject_id, scheme_id, full_name, semester, code)
      SELECT p_target, scheme_id, full_name, semester, code
      FROM public.subject_alias
      WHERE subject_id = s
      ON CONFLICT DO NOTHING;

    DELETE FROM public.subject_alias WHERE subject_id = s;
    INSERT INTO public.subject_merge_log(target_subject_id, source_subject_id, note)
      VALUES (p_target, s, 'admin merge');
    DELETE FROM public.subject WHERE id = s;
  END LOOP;

  UPDATE public.question q SET occurrence_count = c.n
  FROM (
    SELECT question_id, count(DISTINCT question_paper_id) n
    FROM public.question_appearance GROUP BY question_id
  ) c
  WHERE q.id = c.question_id
    AND q.topic_id IN (SELECT id FROM public.topic WHERE subject_id = p_target);

  RETURN jsonb_build_object('merged', array_length(p_sources, 1));
END;
$$;
