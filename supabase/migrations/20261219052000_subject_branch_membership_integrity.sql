-- Keep subject_branch complete so student contributions and subject pickers
-- never miss a subject that a branch is entitled to:
--   * every subject is a member of its own (primary) branch;
--   * first-year "Common" subjects are members of every active branch of
--     their program;
--   * new branches inherit all current Common subjects, and new Common
--     subjects fan out to all current branches.
-- finalize_student_paper_contribution requires a subject_branch row, so this
-- makes that check match what the UI offers. Additive and idempotent.

-- 1. Backfill: primary-branch membership for every subject
INSERT INTO public.subject_branch (subject_id, branch_id, source)
SELECT s.id, s.branch_id, 'primary'
FROM public.subject s
WHERE s.branch_id IS NOT NULL
ON CONFLICT (subject_id, branch_id) DO NOTHING;

-- 2. Backfill: Common subjects -> every active branch in the same program
INSERT INTO public.subject_branch (subject_id, branch_id, source)
SELECT s.id, b.id, 'is_common'
FROM public.subject s
JOIN public.branch sb ON sb.id = s.branch_id AND sb.is_common
JOIN public.branch b ON b.is_active AND b.id <> s.branch_id
                    AND (b.program_id = s.program_id OR s.program_id IS NULL)
ON CONFLICT (subject_id, branch_id) DO NOTHING;

-- 3. Triggers
CREATE OR REPLACE FUNCTION public.subject_branch_sync_subject()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.branch_id IS NOT NULL THEN
    INSERT INTO public.subject_branch (subject_id, branch_id, source)
    VALUES (NEW.id, NEW.branch_id, 'primary')
    ON CONFLICT (subject_id, branch_id) DO NOTHING;
    IF EXISTS (SELECT 1 FROM public.branch WHERE id = NEW.branch_id AND is_common) THEN
      INSERT INTO public.subject_branch (subject_id, branch_id, source)
      SELECT NEW.id, b.id, 'is_common'
      FROM public.branch b
      WHERE b.is_active AND b.id <> NEW.branch_id
        AND (b.program_id = NEW.program_id OR NEW.program_id IS NULL)
      ON CONFLICT (subject_id, branch_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$f$;

CREATE OR REPLACE FUNCTION public.subject_branch_sync_branch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.is_common AND NEW.is_active THEN
    INSERT INTO public.subject_branch (subject_id, branch_id, source)
    SELECT s.id, NEW.id, 'is_common'
    FROM public.subject s
    JOIN public.branch sb ON sb.id = s.branch_id AND sb.is_common
    WHERE s.branch_id <> NEW.id
      AND (s.program_id = NEW.program_id OR s.program_id IS NULL)
    ON CONFLICT (subject_id, branch_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$f$;

DROP TRIGGER IF EXISTS subject_branch_sync_on_subject ON public.subject;
CREATE TRIGGER subject_branch_sync_on_subject
  AFTER INSERT OR UPDATE OF branch_id, program_id, is_active ON public.subject
  FOR EACH ROW EXECUTE FUNCTION public.subject_branch_sync_subject();

DROP TRIGGER IF EXISTS subject_branch_sync_on_branch ON public.branch;
CREATE TRIGGER subject_branch_sync_on_branch
  AFTER INSERT OR UPDATE OF is_common, is_active, program_id ON public.branch
  FOR EACH ROW EXECUTE FUNCTION public.subject_branch_sync_branch();

REVOKE EXECUTE ON FUNCTION public.subject_branch_sync_subject() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.subject_branch_sync_branch() FROM PUBLIC, anon, authenticated;
