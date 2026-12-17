-- Fix: subject_branch was only backfilled for rows that existed when the
-- v2 migration ran (3 links in staging vs 264 subjects), so the subject
-- picker returned 0 subjects for most branches. Also restores the
-- "is_common" first-year pseudo-branch visibility lost in the v2 RPCs,
-- and removes PUBLIC EXECUTE from the destructive merge RPC.

-- 1. Backfill every missing (subject -> its owning branch) link.
INSERT INTO public.subject_branch (subject_id, branch_id, source)
SELECT id, branch_id, 'legacy'
FROM public.subject
WHERE branch_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 2. Picker RPCs: a student sees subjects linked to their own branch OR
--    to any active is_common branch in the same program.
CREATE OR REPLACE FUNCTION public.get_subject_semester_options(
    p_branch_id UUID,
    p_program_id UUID DEFAULT NULL
)
RETURNS TABLE (semester SMALLINT)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    WITH ctx AS (
        SELECT COALESCE(p_program_id, b.program_id) AS program_id
        FROM branch b
        WHERE b.id = p_branch_id
    )
    SELECT DISTINCT sa.semester
    FROM ctx
    JOIN branch b
      ON (b.id = p_branch_id OR (b.is_common AND b.is_active))
     AND b.program_id = ctx.program_id
    JOIN subject_branch sb ON sb.branch_id = b.id
    JOIN subject s ON s.id = sb.subject_id AND s.is_active
    JOIN subject_alias sa ON sa.subject_id = s.id
    WHERE sa.semester IS NOT NULL
    ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION public.get_subject_options(
    p_branch_id UUID,
    p_program_id UUID DEFAULT NULL,
    p_semester SMALLINT DEFAULT NULL,
    p_search TEXT DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    canonical_name TEXT,
    full_name TEXT,
    branch_id UUID,
    semester SMALLINT,
    scheme_names TEXT[]
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    WITH ctx AS (
        SELECT COALESCE(p_program_id, b.program_id) AS program_id
        FROM branch b
        WHERE b.id = p_branch_id
    ),
    eligible AS (
        SELECT DISTINCT sb.subject_id
        FROM ctx
        JOIN branch b
          ON (b.id = p_branch_id OR (b.is_common AND b.is_active))
         AND b.program_id = ctx.program_id
        JOIN subject_branch sb ON sb.branch_id = b.id
    )
    SELECT
        s.id,
        s.canonical_name::TEXT,
        s.full_name::TEXT,
        p_branch_id AS branch_id,
        (SELECT MIN(sa.semester) FROM subject_alias sa
          WHERE sa.subject_id = s.id AND (p_semester IS NULL OR sa.semester = p_semester))::SMALLINT AS semester,
        ARRAY(
            SELECT sc.name FROM subject_alias sa
            JOIN scheme sc ON sc.id = sa.scheme_id
            WHERE sa.subject_id = s.id
            ORDER BY sc.year_start
        ) AS scheme_names
    FROM eligible e
    JOIN subject s ON s.id = e.subject_id AND s.is_active
    WHERE (p_semester IS NULL
           OR EXISTS (SELECT 1 FROM subject_alias sa2
                      WHERE sa2.subject_id = s.id AND sa2.semester = p_semester))
      AND (p_search IS NULL OR p_search = ''
           OR s.full_name ILIKE '%' || p_search || '%'
           OR s.canonical_name ILIKE '%' || p_search || '%')
    ORDER BY s.full_name
    LIMIT 200;
$$;

GRANT EXECUTE ON FUNCTION public.get_subject_semester_options(UUID, UUID) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_subject_options(UUID, UUID, SMALLINT, TEXT) TO authenticated, anon;

-- 3. Merge RPC is SECURITY DEFINER and destructive: do not let anon /
--    authenticated call it. Admins use it via service role only.
REVOKE ALL ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_merge_subjects(UUID, UUID[]) TO service_role;
