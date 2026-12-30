-- Picker: choosing a semester shows subjects of the whole academic year.
-- 1 or 2 -> semesters 1+2, 3 or 4 -> 3+4, 5 or 6 -> 5+6, 7 or 8 -> 7+8.
-- The returned `semester` stays the semester the student chose, so the
-- picker state is unchanged; only the subject list is widened.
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
    ),
    pair AS (
        SELECT ((p_semester - 1) / 2) * 2 + 1 AS lo
        WHERE p_semester IS NOT NULL
    )
    SELECT
        s.id,
        s.canonical_name::TEXT,
        s.full_name::TEXT,
        p_branch_id AS branch_id,
        COALESCE(
            p_semester,
            (SELECT MIN(sa.semester) FROM subject_alias sa WHERE sa.subject_id = s.id)
        )::SMALLINT AS semester,
        ARRAY(
            SELECT sc.name FROM subject_alias sa
            JOIN scheme sc ON sc.id = sa.scheme_id
            WHERE sa.subject_id = s.id
            ORDER BY sc.year_start
        ) AS scheme_names
    FROM eligible e
    JOIN subject s ON s.id = e.subject_id AND s.is_active
    WHERE (
            p_semester IS NULL
            OR EXISTS (
                SELECT 1 FROM subject_alias sa2, pair
                WHERE sa2.subject_id = s.id
                  AND sa2.semester BETWEEN pair.lo AND pair.lo + 1
            )
          )
      AND (p_search IS NULL OR p_search = ''
           OR s.full_name ILIKE '%' || p_search || '%'
           OR s.canonical_name ILIKE '%' || p_search || '%')
    ORDER BY s.full_name
    LIMIT 200;
$$;

GRANT EXECUTE ON FUNCTION public.get_subject_options(UUID, UUID, SMALLINT, TEXT) TO authenticated, anon;
