-- Tolerant VTU code lookup: strips spaces/punctuation/parentheticals, fixes
-- OCR I/l -> 1 in "1B" codes, and falls back to the code family when the
-- exact code is missing (e.g. printed "BCS306" vs scheme-listed BCS306A).
CREATE OR REPLACE FUNCTION public.vtu_norm_code(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT (CASE WHEN x ~ '^[IL]B[A-Z]' THEN '1' || substr(x,2) ELSE x END)
  FROM (SELECT nullif(regexp_replace(regexp_replace(upper(coalesce(p,'')), '\([^)]*\)', ' ', 'g'), '[^A-Z0-9]', '', 'g'), '') x) s
$f$;
-- vtu_lookup_course: exact match first, then X/L-suffix drop, then family match.
CREATE OR REPLACE FUNCTION public.vtu_lookup_course(p_scheme_id UUID, p_code TEXT)
RETURNS TABLE (code TEXT, title TEXT, semester SMALLINT, branches TEXT[], kind TEXT, status TEXT)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  WITH n AS (SELECT public.vtu_norm_code(p_code) c),
  fam AS (SELECT substring(public.vtu_norm_code(p_code) from '^(1?B[A-Z]{2,3}L?[0-9]{3})') f)
  SELECT v.code, v.title, v.semester, v.branches, v.kind, v.status
  FROM vtu_course v, n, fam
  WHERE v.scheme_id = p_scheme_id AND v.status <> 'rejected'
    AND n.c IS NOT NULL
    AND (v.code_norm = n.c
         OR (n.c LIKE '%X' AND v.code_norm = left(n.c, -1))
         OR (n.c LIKE '%L' AND v.code_norm = left(n.c, -1))
         OR (fam.f IS NOT NULL AND v.code_norm LIKE fam.f || '%' AND v.code_norm <> n.c AND v.kind <> 'common_title'))
  ORDER BY (v.code_norm = n.c) DESC, v.code
  LIMIT 8;
$function$;

-- vtu_resolve_branches: branches of every verified match (pre-alias version;
-- superseded by 20261219051000_branch_aliases.sql).
CREATE OR REPLACE FUNCTION public.vtu_resolve_branches(p_scheme_id UUID, p_code TEXT)
RETURNS TABLE (branch_id UUID, branch_code TEXT, catalog_code TEXT)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT DISTINCT b.id, b.code, c
  FROM vtu_course v
  CROSS JOIN LATERAL unnest(v.branches) AS c
  JOIN branch b ON b.program_id = v.program_id AND b.is_active
               AND upper(regexp_replace(b.code, '[^A-Za-z]', '', 'g')) = upper(c)
  WHERE v.scheme_id = p_scheme_id AND v.status = 'verified'
    AND v.code = ANY(ARRAY(SELECT x.code FROM public.vtu_lookup_course(p_scheme_id, p_code) x WHERE x.status = 'verified'));
$function$;
