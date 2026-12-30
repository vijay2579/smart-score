-- v2: subject picker via subject_branch (common subjects are ONE subject row
-- linked to many branches). Replaces the old "branch_id IN (...)" filters.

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
    SELECT DISTINCT sa.semester
    FROM subject_branch sb
    JOIN subject s ON s.id = sb.subject_id AND s.is_active
    JOIN subject_alias sa ON sa.subject_id = s.id
    WHERE sb.branch_id = p_branch_id
      AND sa.semester IS NOT NULL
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
    SELECT
        s.id,
        s.canonical_name::TEXT,
        s.full_name::TEXT,
        sb.branch_id,
        COALESCE(
            (SELECT MIN(sa.semester) FROM subject_alias sa
              WHERE sa.subject_id = s.id AND (p_semester IS NULL OR sa.semester = p_semester)),
            p_semester
        )::SMALLINT AS semester,
        ARRAY(
            SELECT sc.name FROM subject_alias sa
            JOIN scheme sc ON sc.id = sa.scheme_id
            WHERE sa.subject_id = s.id
            ORDER BY sc.year_start
        ) AS scheme_names
    FROM subject_branch sb
    JOIN subject s ON s.id = sb.subject_id AND s.is_active
    WHERE sb.branch_id = p_branch_id
      AND (
            p_semester IS NULL
            OR EXISTS (SELECT 1 FROM subject_alias sa2 WHERE sa2.subject_id = s.id AND sa2.semester = p_semester)
          )
      AND (
            p_search IS NULL OR p_search = ''
            OR s.full_name ILIKE '%' || p_search || '%'
            OR s.canonical_name ILIKE '%' || p_search || '%'
          )
    ORDER BY s.full_name
    LIMIT 60;
$$;

GRANT EXECUTE ON FUNCTION public.get_subject_semester_options(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_subject_options(UUID, UUID, SMALLINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_subject_semester_options(UUID, UUID) TO anon;
GRANT EXECUTE ON FUNCTION public.get_subject_options(UUID, UUID, SMALLINT, TEXT) TO anon;
