-- Tolerant VTU code lookup: strips spaces/punctuation/parentheticals, fixes
-- OCR I/l -> 1 in "1B" codes, and falls back to the code family when the
-- exact code is missing (e.g. printed "BCS306" vs scheme-listed BCS306A).
CREATE OR REPLACE FUNCTION public.vtu_norm_code(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT (CASE WHEN x ~ '^[IL]B[A-Z]' THEN '1' || substr(x,2) ELSE x END)
  FROM (SELECT nullif(regexp_replace(regexp_replace(upper(coalesce(p,'')), '\([^)]*\)', ' ', 'g'), '[^A-Z0-9]', '', 'g'), '') x) s
$f$;
-- vtu_lookup_course: exact match first, then X/L-suffix drop, then family match.
-- vtu_resolve_branches: branches of every verified match. (See staging
-- migration "vtu_code_normalize_tolerant" for the full definitions.)
