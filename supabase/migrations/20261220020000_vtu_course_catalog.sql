-- v2: curated VTU course catalog (2022 & 2025 schemes) used to decide which
-- branches a paper's subject should appear in. Source: official VTU scheme
-- PDFs (https://vtu.ac.in/b-e-scheme-syllabus/). Additive only.
CREATE TABLE IF NOT EXISTS public.vtu_course (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id UUID NOT NULL REFERENCES public.university(id),
  program_id UUID NOT NULL REFERENCES public.program(id),
  scheme_id UUID NOT NULL REFERENCES public.scheme(id),
  code TEXT NOT NULL,
  code_norm TEXT NOT NULL,
  title TEXT,
  semester SMALLINT,
  branches TEXT[] NOT NULL DEFAULT '{}',
  kind TEXT NOT NULL CHECK (kind IN ('common_code', 'common_title', 'single_branch')),
  title_group TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('verified', 'draft', 'rejected')),
  source_urls TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scheme_id, code_norm)
);

ALTER TABLE public.vtu_course ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read vtu catalog" ON public.vtu_course;
CREATE POLICY "read vtu catalog" ON public.vtu_course
  FOR SELECT TO anon, authenticated USING (status <> 'rejected');

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.vtu_course FROM anon, authenticated;
GRANT SELECT ON public.vtu_course TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.vtu_lookup_course(p_scheme_id UUID, p_code TEXT)
RETURNS TABLE (code TEXT, title TEXT, semester SMALLINT, branches TEXT[], kind TEXT, status TEXT)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT code, title, semester, branches, kind, status
  FROM vtu_course
  WHERE scheme_id = p_scheme_id
    AND code_norm = upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'))
    AND status <> 'rejected'
  LIMIT 5;
$function$;

REVOKE EXECUTE ON FUNCTION public.vtu_lookup_course(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vtu_lookup_course(UUID, TEXT) TO anon, authenticated, service_role;

-- Map catalog branch codes (AIDS, AIML) to stored branch rows ("AI & DS",
-- "AI & ML") by ignoring spaces/punctuation. Used by the upload function
-- to decide "Will appear in: ..." for a printed subject code.
CREATE OR REPLACE FUNCTION public.vtu_resolve_branches(p_scheme_id UUID, p_code TEXT)
RETURNS TABLE (branch_id UUID, branch_code TEXT, catalog_code TEXT)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT b.id, b.code, c
  FROM vtu_course v
  CROSS JOIN LATERAL unnest(v.branches) AS c
  JOIN branch b ON b.program_id = v.program_id AND b.is_active
               AND upper(regexp_replace(b.code, '[^A-Za-z]', '', 'g')) = upper(c)
  WHERE v.scheme_id = p_scheme_id
    AND v.code_norm = upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'))
    AND v.status = 'verified';
$function$;
REVOKE EXECUTE ON FUNCTION public.vtu_resolve_branches(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vtu_resolve_branches(UUID, TEXT) TO anon, authenticated, service_role;
