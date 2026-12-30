-- Branch aliases: the same branch is printed in paper PDFs and the VTU catalog
-- in many ways (AIML, AI&ML, ECE, E&C, ME, BIOTECH, ...). This table maps those
-- spellings to a stored branch so upload matching stops relying on hand edits.
-- alias_norm = uppercase letters/digits only; unique across the table.
CREATE TABLE IF NOT EXISTS public.branch_alias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branch(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  alias_norm TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.branch_alias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read branch aliases" ON public.branch_alias;
CREATE POLICY "read branch aliases" ON public.branch_alias
  FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.branch_alias FROM anon, authenticated;
GRANT SELECT ON public.branch_alias TO anon, authenticated, service_role;

INSERT INTO public.branch_alias (branch_id, alias, alias_norm)
SELECT b.id, v.alias, upper(regexp_replace(v.alias, '[^A-Za-z0-9]', '', 'g'))
FROM (VALUES
  ('AI & DS', 'AIDS'), ('AI & DS', 'AI&DS'), ('AI & DS', 'AI-DS'), ('AI & DS', 'AI DS'), ('AI & DS', 'AIDSE'),
  ('AI & ML', 'AIML'), ('AI & ML', 'AI&ML'), ('AI & ML', 'AI-ML'), ('AI & ML', 'AI ML'),
  ('CSE', 'CS'), ('CSE', 'CSE'), ('CSE', 'COMP SCI'),
  ('ISE', 'IS'), ('ISE', 'ISE'),
  ('EC', 'ECE'), ('EC', 'E&C'), ('EC', 'E&CE'), ('EC', 'E AND C'), ('EC', 'E&C ENGG'), ('EC', 'ETC'),
  ('EEE', 'EE'), ('EEE', 'E&E'), ('EEE', 'E AND E'), ('EEE', 'E&EE'),
  ('MECH', 'ME'), ('MECH', 'MECH'), ('MECH', 'MECHANICAL'), ('MECH', 'MECH ENGG'),
  ('CIVIL', 'CIV'), ('CIVIL', 'CE'), ('CIVIL', 'CIVIL ENGG'),
  ('DS', 'DS'), ('DS', 'DATA SCI'), ('DS', 'DATASCIENCE'),
  ('TE', 'TE'), ('TE', 'ETE'), ('TE', 'E&TE'), ('TE', 'TELECOM'), ('TE', 'TELECOM ENGG'),
  ('EIE', 'EI'), ('EIE', 'E&I'), ('EIE', 'EIE'), ('EIE', 'E&I ENGG'),
  ('RAI', 'R&AI'), ('RAI', 'ROB&AI'), ('RAI', 'ROBOTICS & AI'), ('RAI', 'RAI'),
  ('BT', 'BIOTECH'), ('BT', 'BIO TECH'), ('BT', 'BT'),
  ('CHEM', 'CH'), ('CHEM', 'CHEMICAL'), ('CHEM', 'CHEM ENGG'),
  ('CSBS', 'CS&EBS'), ('CSBS', 'CSBS'),
  ('CSD', 'CS&D'), ('CSD', 'CSD'),
  ('TXT', 'TT'), ('TXT', 'TEXTILE'), ('TXT', 'TEXTILE TECH')
) AS v(code, alias)
JOIN public.program p ON p.code = 'BE'
JOIN public.branch b ON b.program_id = p.id AND b.code = v.code
ON CONFLICT (alias_norm) DO NOTHING;

-- vtu_resolve_branches: a catalog branch code matches a stored branch when the
-- codes are equal (ignoring punctuation) or the catalog code is a known alias.
-- Same as the staging "vtu_code_normalize_tolerant" definition, plus aliases.
CREATE OR REPLACE FUNCTION public.vtu_resolve_branches(p_scheme_id UUID, p_code TEXT)
RETURNS TABLE (branch_id UUID, branch_code TEXT, catalog_code TEXT)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT DISTINCT b.id, b.code, c
  FROM vtu_course v
  CROSS JOIN LATERAL unnest(v.branches) AS c
  JOIN branch b ON b.program_id = v.program_id AND b.is_active
               AND (
                 upper(regexp_replace(b.code, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(c, '[^A-Za-z0-9]', '', 'g'))
                 OR EXISTS (
                   SELECT 1 FROM branch_alias a
                   WHERE a.branch_id = b.id
                     AND a.alias_norm = upper(regexp_replace(c, '[^A-Za-z0-9]', '', 'g'))
                 )
               )
  WHERE v.scheme_id = p_scheme_id AND v.status = 'verified'
    AND v.code = ANY(ARRAY(SELECT x.code FROM public.vtu_lookup_course(p_scheme_id, p_code) x WHERE x.status = 'verified'));
$function$;
REVOKE EXECUTE ON FUNCTION public.vtu_resolve_branches(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vtu_resolve_branches(UUID, TEXT) TO anon, authenticated, service_role;
