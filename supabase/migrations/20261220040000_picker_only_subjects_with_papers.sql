-- Picker: only list subjects that have at least one processed question paper.
-- Empty / placeholder subjects (e.g. ghost "BE-COMMON-SEM2-...(Semester 1 & 2)"
-- rows, or seeded subjects nobody has uploaded papers for) never appear in
-- the student picker. Both the semester dropdown and the subject list use
-- the same rule so a semester is only offered if it has at least one
-- subject with papers.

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
        (SELECT array_agg(x.name ORDER BY x.year_start) FROM (SELECT DISTINCT sc.name, sc.year_start FROM subject_alias sa JOIN scheme sc ON sc.id = sa.scheme_id WHERE sa.subject_id = s.id) x) AS scheme_names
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
      AND EXISTS (
            SELECT 1 FROM subject_alias sa3
            JOIN question_paper qp ON qp.subject_alias_id = sa3.id
            WHERE sa3.subject_id = s.id AND qp.processing_status = 'completed'
          )
    ORDER BY s.full_name
    LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.get_subject_semester_options(p_branch_id uuid, p_program_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(semester smallint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
      AND EXISTS (
            SELECT 1 FROM subject_alias sa3
            JOIN question_paper qp ON qp.subject_alias_id = sa3.id
            WHERE sa3.subject_id = s.id AND qp.processing_status = 'completed'
          )
    ORDER BY 1;
$function$;

GRANT EXECUTE ON FUNCTION public.get_subject_options(UUID, UUID, SMALLINT, TEXT) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_subject_semester_options(UUID, UUID) TO authenticated, anon;
