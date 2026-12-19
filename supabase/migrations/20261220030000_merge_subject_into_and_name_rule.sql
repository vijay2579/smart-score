-- Captures the final deployed state of the subject de-duplication helpers (staging, 2026-12-19).
-- 1) merge_subject_into: manual merge of one duplicate subject into a kept subject.
-- 2) merge_sem12_common_subject_duplicates: now matches names after ignoring case, punctuation
--    and the "(Semester 1 & 2)" suffix (the old exact-match predicate missed most pairs).
-- 3) get_subject_options: scheme_names no longer repeats a scheme when a subject has two codes.

CREATE OR REPLACE FUNCTION public.merge_subject_into(p_dup uuid, p_keep uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF p_dup = p_keep THEN RETURN 'same'; END IF;
    UPDATE subject_alias SET subject_id = p_keep WHERE subject_id = p_dup;
    UPDATE subject_alias SET full_name = regexp_replace(full_name, '\s*\(Semester 1 & 2\)\s*$', '') WHERE subject_id = p_keep AND full_name ~* '\(Semester 1 & 2\)\s*$';
    INSERT INTO subject_branch (subject_id, branch_id, source, created_at)
    SELECT p_keep, sb.branch_id, COALESCE(sb.source, 'merged'), COALESCE(sb.created_at, now())
    FROM subject_branch sb WHERE sb.subject_id = p_dup ON CONFLICT (subject_id, branch_id) DO NOTHING;
    DELETE FROM subject_branch WHERE subject_id = p_dup;
    UPDATE question q SET topic_id = kt.id FROM topic dt JOIN topic kt ON kt.subject_id = p_keep AND lower(btrim(kt.name)) = lower(btrim(dt.name)) WHERE dt.subject_id = p_dup AND q.topic_id = dt.id;
    DELETE FROM topic dt USING topic kt WHERE dt.subject_id = p_dup AND kt.subject_id = p_keep AND lower(btrim(kt.name)) = lower(btrim(dt.name));
    UPDATE topic SET subject_id = p_keep WHERE subject_id = p_dup;
    DELETE FROM subject_pricing WHERE subject_id = p_dup;
    DELETE FROM subject WHERE id = p_dup;
    RETURN 'merged';
EXCEPTION WHEN OTHERS THEN RETURN 'skipped: ' || SQLERRM;
END $function$;

CREATE OR REPLACE FUNCTION public.merge_sem12_common_subject_duplicates(p_dry_run boolean DEFAULT false)
 RETURNS TABLE(duplicate_subject uuid, kept_subject uuid, duplicate_code text, kept_code text, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT DISTINCT ON (d.id)
            d.id AS dup_id, s.id AS keep_id, da.code AS dup_code, ka.code AS keep_code
        FROM subject d
        JOIN subject_alias da ON da.subject_id = d.id
        JOIN subject_alias ka
          ON ka.scheme_id = da.scheme_id
         AND upper(regexp_replace(da.code, '[^a-zA-Z0-9]', '', 'g')) LIKE upper(regexp_replace(ka.code, '[^a-zA-Z0-9]', '', 'g')) || '___'
        JOIN subject s ON s.id = ka.subject_id AND s.id <> d.id
        WHERE lower(regexp_replace(regexp_replace(d.full_name, '\s*\(Semester 1 & 2\)\s*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(regexp_replace(s.full_name, '\s*\(Semester 1 & 2\)\s*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g'))
          AND NOT EXISTS (SELECT 1 FROM payment_order po WHERE po.subject_id = d.id)
          AND NOT EXISTS (SELECT 1 FROM payment_order_item poi WHERE poi.subject_id = d.id)
          AND NOT EXISTS (SELECT 1 FROM subscription su WHERE su.subject_id = d.id)
        ORDER BY d.id
    LOOP
        IF p_dry_run THEN
            duplicate_subject := r.dup_id; kept_subject := r.keep_id;
            duplicate_code := r.dup_code; kept_code := r.keep_code; status := 'would merge';
            RETURN NEXT;
            CONTINUE;
        END IF;
        BEGIN
            UPDATE subject_alias SET subject_id = r.keep_id WHERE subject_id = r.dup_id;
            UPDATE subject_alias
               SET full_name = regexp_replace(full_name, '\s*\(Semester 1 & 2\)\s*$', '')
             WHERE subject_id = r.keep_id AND full_name ~* '\(Semester 1 & 2\)\s*$';
            INSERT INTO subject_branch (subject_id, branch_id, source, created_at)
            SELECT r.keep_id, sb.branch_id, COALESCE(sb.source, 'merged'), COALESCE(sb.created_at, now())
            FROM subject_branch sb WHERE sb.subject_id = r.dup_id
            ON CONFLICT (subject_id, branch_id) DO NOTHING;
            DELETE FROM subject_branch WHERE subject_id = r.dup_id;
            UPDATE question q SET topic_id = kt.id
            FROM topic dt
            JOIN topic kt ON kt.subject_id = r.keep_id AND lower(btrim(kt.name)) = lower(btrim(dt.name))
            WHERE dt.subject_id = r.dup_id AND q.topic_id = dt.id;
            DELETE FROM topic dt
            USING topic kt
            WHERE dt.subject_id = r.dup_id AND kt.subject_id = r.keep_id
              AND lower(btrim(kt.name)) = lower(btrim(dt.name));
            UPDATE topic SET subject_id = r.keep_id WHERE subject_id = r.dup_id;

            DELETE FROM subject_pricing WHERE subject_id = r.dup_id;
            DELETE FROM subject WHERE id = r.dup_id;
            duplicate_subject := r.dup_id; kept_subject := r.keep_id;
            duplicate_code := r.dup_code; kept_code := r.keep_code; status := 'merged';
            RETURN NEXT;
        EXCEPTION WHEN OTHERS THEN
            duplicate_subject := r.dup_id; kept_subject := r.keep_id;
            duplicate_code := r.dup_code; kept_code := r.keep_code;
            status := 'skipped: ' || SQLERRM;
            RETURN NEXT;
        END;
    END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_subject_options(p_branch_id uuid, p_program_id uuid DEFAULT NULL::uuid, p_semester smallint DEFAULT NULL::smallint, p_search text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, canonical_name text, full_name text, branch_id uuid, semester smallint, scheme_names text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
    ORDER BY s.full_name
    LIMIT 200;
$function$;
