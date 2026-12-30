-- 2026-12-19  Fix: questions WITHOUT any usable media (no tables, no image
-- perceptual hashes) produced the fingerprint 't=|p='. Because
-- media_fingerprint_match treated equal strings as a match, every two
-- text-only or diagram-without-phash questions were considered to "share
-- media", so wording similarity >= 0.88 (and the media-first path at
-- >= 0.80) could merge DIFFERENT questions. Now an empty fingerprint means
-- "no media information" and never counts as a media match.
-- Also: derive media_kind / media_fingerprint from content on every write.

CREATE OR REPLACE FUNCTION question_media_fingerprint2(p_content JSONB) RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_table TEXT;
  v_phash TEXT;
BEGIN
  IF p_content IS NULL OR p_content = 'null'::jsonb THEN RETURN ''; END IF;

  SELECT string_agg('table:' || lower(regexp_replace(coalesce((
            SELECT string_agg(value, '|' ORDER BY ord)
            FROM jsonb_array_elements_text(tbl->'headers') WITH ORDINALITY AS h(value, ord)), ''), '\s+', ' ', 'g'))
            || ':' || lower(regexp_replace(coalesce((
            SELECT string_agg(row_line, ';' ORDER BY row_line) FROM (
              SELECT (SELECT string_agg(lower(regexp_replace(cell, '\s+', ' ', 'g')), '|' ORDER BY cell_ord)
                      FROM jsonb_array_elements_text(row_elem) WITH ORDINALITY AS c(cell, cell_ord)) AS row_line
              FROM jsonb_array_elements(tbl->'rows') AS r(row_elem)
            ) rows_sub WHERE row_line IS NOT NULL AND row_line <> ''), ''), '\s+', ' ', 'g')), ';' ORDER BY ord2)
  INTO v_table
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'tables') = 'array' THEN p_content->'tables' ELSE '[]'::jsonb END)
       WITH ORDINALITY AS t(tbl, ord2);

  SELECT string_agg(hex_to_bigint(p)::text, ',' ORDER BY hex_to_bigint(p))
  INTO v_phash
  FROM (
    SELECT img->>'phash' AS p
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'images') = 'array' THEN p_content->'images' ELSE '[]'::jsonb END) img
    WHERE coalesce(img->>'phash','') <> ''
    UNION ALL
    SELECT v->>'phash' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content->'visuals') = 'array' THEN p_content->'visuals' ELSE '[]'::jsonb END) v
    WHERE coalesce(v->>'phash','') <> ''
  ) x;

  IF coalesce(v_table, '') = '' AND coalesce(v_phash, '') = '' THEN
    RETURN '';
  END IF;
  RETURN 't=' || coalesce(v_table, '') || '|p=' || coalesce(v_phash, '');
END $$;

CREATE OR REPLACE FUNCTION media_fingerprint_match(a TEXT, b TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  ta TEXT; tb TEXT; pa TEXT; pb TEXT; x TEXT;
BEGIN
  a := coalesce(a, ''); b := coalesce(b, '');
  -- No media information on either side => cannot confirm media equality.
  IF a = '' OR b = '' THEN RETURN FALSE; END IF;
  IF a = b THEN RETURN TRUE; END IF;
  IF a !~ '^t=' OR b !~ '^t=' THEN RETURN FALSE; END IF;  -- legacy fingerprints: exact match only
  ta := split_part(split_part(a, '|p=', 1), 't=', 2);
  tb := split_part(split_part(b, '|p=', 1), 't=', 2);
  IF ta <> tb THEN RETURN FALSE; END IF;
  pa := split_part(a, '|p=', 2); pb := split_part(b, '|p=', 2);
  IF pa = '' AND pb = '' THEN RETURN TRUE; END IF;
  IF pa = '' OR pb = '' THEN RETURN FALSE; END IF;
  FOREACH x IN ARRAY string_to_array(pa, ',') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM unnest(string_to_array(pb, ',')::bigint[]) y
      WHERE phash_distance(x::bigint, y) <= 10
    ) THEN RETURN FALSE; END IF;
  END LOOP;
  RETURN TRUE;
END $$;

CREATE OR REPLACE FUNCTION question_media_kind(p_content JSONB) RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  has_table BOOLEAN;
  has_image BOOLEAN;
  fp TEXT;
BEGIN
  IF p_content IS NULL OR p_content = 'null'::jsonb THEN RETURN 'none'; END IF;
  fp := question_media_fingerprint2(p_content);
  has_table := jsonb_typeof(p_content->'tables') = 'array' AND jsonb_array_length(p_content->'tables') > 0;
  has_image := (jsonb_typeof(p_content->'images') = 'array' AND jsonb_array_length(p_content->'images') > 0)
    OR split_part(fp, '|p=', 2) <> '';
  IF has_table AND has_image THEN RETURN 'both'; END IF;
  IF has_table THEN RETURN 'table'; END IF;
  IF has_image THEN RETURN 'image'; END IF;
  RETURN 'none';
END $$;

CREATE OR REPLACE FUNCTION public.update_question_search()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.search_vector :=
    to_tsvector('english',
      coalesce(NEW.question_text, '') || ' ' ||
      coalesce(NEW.concept, '')
    );
  -- Keep media bookkeeping in sync with content on every write.
  NEW.media_kind := question_media_kind(NEW.content);
  NEW.media_fingerprint := nullif(question_media_fingerprint2(NEW.content), '');
  RETURN NEW;
END;
$function$;

-- Backfill existing rows (empty fingerprints become NULL).
UPDATE question
SET media_fingerprint = nullif(question_media_fingerprint2(content), ''),
    media_kind = question_media_kind(content);
