-- Subject picker: also flag subjects whose alias semester exactly equals the
-- requested semester. Semesters are paired (1&2, 3&4, 5&6, 7&8), so a Sem 4
-- list also holds Sem 3 subjects; the app prefers exact-semester subjects for
-- its default choice. Read-only change.

DROP FUNCTION IF EXISTS public.get_subject_options(UUID, UUID, SMALLINT, TEXT);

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
    scheme_names TEXT[],
    paper_count INTEGER,
    exact_semester BOOLEAN
)
LANGUAGE sql
STABLE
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
    ),
    papers AS (
        SELECT sa.subject_id, COUNT(DISTINCT qp.id)::INTEGER AS paper_count
        FROM subject_alias sa
        JOIN question_paper qp ON qp.subject_alias_id = sa.id
        WHERE qp.processing_status = 'completed'
        GROUP BY sa.subject_id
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
        (SELECT array_agg(x.name ORDER BY x.year_start) FROM (SELECT DISTINCT sc.name, sc.year_start FROM subject_alias sa JOIN scheme sc ON sc.id = sa.scheme_id WHERE sa.subject_id = s.id) x) AS scheme_names,
        COALESCE(p.paper_count, 0) AS paper_count,
        (p_semester IS NOT NULL AND EXISTS (
            SELECT 1 FROM subject_alias sa4
            WHERE sa4.subject_id = s.id AND sa4.semester = p_semester
        )) AS exact_semester
    FROM eligible e
    JOIN subject s ON s.id = e.subject_id AND s.is_active
    JOIN papers p ON p.subject_id = s.id AND p.paper_count > 0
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
