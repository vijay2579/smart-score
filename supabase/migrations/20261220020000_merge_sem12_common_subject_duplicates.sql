-- Merge "(Semester 1 & 2)" common-subject duplicates into their plain subject.
--
-- VTU lists some first-year common courses twice: the plain stream code
-- (e.g. 1BCHES102 "Applied Chemistry for Smart Systems") and an integrated
-- semester 1 & 2 variant whose code appends the pair digits
-- (1BCHES102/202 "... (Semester 1 & 2)"). Both were seeded as separate
-- subjects, so the picker showed what looked like two copies of the same
-- subject with the papers split between them.
--
-- This moves everything belonging to the variant subject (aliases, branch
-- links, topics, papers' subject references, coverage, pricing) onto the
-- plain subject and then deletes the empty variant row. Topic names that
-- already exist on the plain subject are merged (questions repointed).
--
-- Public function returns one row per pair so the result can be audited;
-- it is idempotent (a second run finds no pairs).
CREATE OR REPLACE FUNCTION public.merge_sem12_common_subject_duplicates(p_dry_run BOOLEAN DEFAULT false)
RETURNS TABLE (duplicate_subject UUID, kept_subject UUID, duplicate_code TEXT, kept_code TEXT, status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT DISTINCT ON (d.id)
            d.id AS dup_id, s.id AS keep_id, da.code AS dup_code, ka.code AS keep_code,
            d.full_name AS dup_name, s.full_name AS keep_name
        FROM subject d
        JOIN subject_alias da ON da.subject_id = d.id
        JOIN subject_alias ka
          ON ka.scheme_id = da.scheme_id
         AND upper(regexp_replace(ka.code, '[^a-zA-Z0-9]', '', 'g')) = upper(regexp_replace(da.code, '[^a-zA-Z0-9]', '', 'g'))::text
         AND length(upper(regexp_replace(ka.code, '[^a-zA-Z0-9]', '', 'g'))) > 0
         AND upper(regexp_replace(da.code, '[^a-zA-Z0-9]', '', 'g')) LIKE upper(regexp_replace(ka.code, '[^a-zA-Z0-9]', '', 'g')) || '___'
        JOIN subject s ON s.id = ka.subject_id AND s.id <> d.id
        WHERE d.full_name = s.full_name || ' (Semester 1 & 2)'
          AND EXISTS (
              SELECT 1 FROM payment_order po WHERE po.subject_id = d.id
              UNION SELECT 1 FROM payment_order_item poi WHERE poi.subject_id = d.id
              UNION SELECT 1 FROM subscription su WHERE su.subject_id = d.id
          ) = false
        ORDER BY d.id
    LOOP
        IF p_dry_run THEN
            duplicate_subject := r.dup_id; kept_subject := r.keep_id;
            duplicate_code := r.dup_code; kept_code := r.keep_code; status := 'would merge';
            RETURN NEXT;
            CONTINUE;
        END IF;

        BEGIN
            -- Aliases (the unique index is (scheme_id, code), so both codes
            -- can live under the kept subject).
            UPDATE subject_alias SET subject_id = r.keep_id WHERE subject_id = r.dup_id;
            -- The "(Semester 1 & 2)" label no longer distinguishes anything:
            -- the kept subject now owns both codes.
            UPDATE subject_alias
               SET full_name = regexp_replace(full_name, '\s*\(Semester 1 & 2\)\s*$', '')
             WHERE subject_id = r.keep_id AND full_name ~* '\(Semester 1 & 2\)\s*$';

            -- Branch membership.
            INSERT INTO subject_branch (subject_id, branch_id, source, created_at)
            SELECT r.keep_id, sb.branch_id, COALESCE(sb.source, 'merged'), COALESCE(sb.created_at, now())
            FROM subject_branch sb WHERE sb.subject_id = r.dup_id
            ON CONFLICT (subject_id, branch_id) DO NOTHING;
            DELETE FROM subject_branch WHERE subject_id = r.dup_id;

            -- Topics: same name on both -> repoint questions and drop the copy.
            UPDATE question q SET topic_id = kt.id
            FROM topic dt
            JOIN topic kt ON kt.subject_id = r.keep_id AND lower(btrim(kt.name)) = lower(btrim(dt.name))
            WHERE dt.subject_id = r.dup_id AND q.topic_id = dt.id;
            DELETE FROM topic dt
            USING topic kt
            WHERE dt.subject_id = r.dup_id AND kt.subject_id = r.keep_id
              AND lower(btrim(kt.name)) = lower(btrim(dt.name));
            UPDATE topic SET subject_id = r.keep_id WHERE subject_id = r.dup_id;

            -- Pricing: both rows price the same course; keep the plain
            -- subject's row (paper_subject_coverage is a view over aliases,
            -- which already moved).
            DELETE FROM subject_pricing WHERE subject_id = r.dup_id;

            -- Anything still pointing at the duplicate blocks the delete and
            -- rolls this pair back (nothing is lost).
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
$$;

REVOKE ALL ON FUNCTION public.merge_sem12_common_subject_duplicates(BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.merge_sem12_common_subject_duplicates(BOOLEAN) TO service_role;
