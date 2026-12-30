-- Paper coverage v3: same view as the live one, plus corpus_papers (distinct corpus PDFs per subject/semester).
drop view if exists public.paper_subject_coverage;
create view public.paper_subject_coverage with (security_invoker = true) as WITH app_raw AS (
         SELECT sc.year_start AS scheme_year,
            sa_1.code,
            sa_1.semester,
                CASE
                    WHEN ((qp.session)::text = 'JUN'::text) THEN ('JUL-'::text || qp.year)
                    ELSE ('JAN-'::text || (qp.year + 1))
                END AS exam,
            qp.exam_variant AS variant,
            qp.processing_status,
            qp.id,
            sa_1.full_name,
            ( SELECT array_agg(DISTINCT b.code) AS array_agg
                   FROM (subject_branch sb
                     JOIN branch b ON ((b.id = sb.branch_id)))
                  WHERE (sb.subject_id = sa_1.subject_id)) AS db_branch_codes
           FROM ((question_paper qp
             JOIN subject_alias sa_1 ON ((sa_1.id = qp.subject_alias_id)))
             JOIN scheme sc ON ((sc.id = sa_1.scheme_id)))
        ), app_rows AS (
         SELECT regexp_replace(app_raw.code, '^([1-9]?B[A-Z]{2,6}[0-9]{3})[0-9]{3}$'::text, '\1'::text) AS code,
            app_raw.scheme_year,
            app_raw.semester,
            app_raw.exam,
            app_raw.variant,
            app_raw.processing_status,
            app_raw.id,
            app_raw.full_name,
            app_raw.db_branch_codes
           FROM app_raw
        ), corpus AS (
         SELECT paper_corpus.scheme_year,
            paper_corpus.code,
            paper_corpus.semester,
            min(paper_corpus.title) FILTER (WHERE ((paper_corpus.title <> ''::text) AND (paper_corpus.title <> paper_corpus.code))) AS title,
            ARRAY( SELECT DISTINCT e.e
                   FROM unnest(array_agg(DISTINCT paper_corpus.exam) FILTER (WHERE (paper_corpus.variant = 'REGULAR'::text))) e(e)) AS corpus_exams,
            count(DISTINCT (paper_corpus.files)::text) FILTER (WHERE (paper_corpus.variant = 'REGULAR'::text)) AS corpus_papers,
            count(DISTINCT paper_corpus.exam) FILTER (WHERE (paper_corpus.variant <> 'REGULAR'::text)) AS variant_papers
           FROM paper_corpus
          GROUP BY paper_corpus.scheme_year, paper_corpus.code, paper_corpus.semester
        ), app_corpus AS (
         SELECT app_rows.scheme_year,
            app_rows.code,
            app_rows.semester,
            min((app_rows.full_name)::text) FILTER (WHERE (((app_rows.full_name)::text <> ''::text) AND ((app_rows.full_name)::text <> app_rows.code))) AS title,
            ARRAY( SELECT DISTINCT e.e
                   FROM unnest(array_agg(DISTINCT app_rows.exam) FILTER (WHERE ((app_rows.variant)::text = 'REGULAR'::text))) e(e)) AS corpus_exams,
            count(DISTINCT app_rows.exam) FILTER (WHERE ((app_rows.variant)::text <> 'REGULAR'::text)) AS variant_papers
           FROM app_rows
          GROUP BY app_rows.scheme_year, app_rows.code, app_rows.semester
        ), branches AS (
         SELECT t.scheme_year,
            t.code,
            t.semester,
            array_agg(DISTINCT t.x) AS branch_codes
           FROM ( SELECT DISTINCT paper_corpus.scheme_year,
                    paper_corpus.code,
                    paper_corpus.semester,
                    unnest(paper_corpus.branch_codes) AS x
                   FROM paper_corpus
                UNION
                 SELECT DISTINCT app_rows.scheme_year,
                    app_rows.code,
                    app_rows.semester,
                    unnest(app_rows.db_branch_codes) AS x
                   FROM app_rows) t
          WHERE (t.x IS NOT NULL)
          GROUP BY t.scheme_year, t.code, t.semester
        ), parsed AS (
         SELECT app_rows.scheme_year,
            app_rows.code,
            app_rows.semester,
            array_agg(DISTINCT app_rows.exam) FILTER (WHERE (((app_rows.variant)::text = 'REGULAR'::text) AND ((app_rows.processing_status)::text = 'completed'::text))) AS parsed_exams,
            count(DISTINCT app_rows.id) FILTER (WHERE (((app_rows.variant)::text = 'REGULAR'::text) AND ((app_rows.processing_status)::text = 'completed'::text))) AS parsed_papers,
            count(DISTINCT app_rows.id) FILTER (WHERE (((app_rows.variant)::text = 'REGULAR'::text) AND ((app_rows.processing_status)::text <> 'completed'::text))) AS pending_papers,
            count(DISTINCT app_rows.id) FILTER (WHERE (((app_rows.variant)::text <> 'REGULAR'::text) AND ((app_rows.processing_status)::text = 'completed'::text))) AS variant_papers
            count(DISTINCT app_rows.id) FILTER (WHERE (((app_rows.variant)::text <> 'REGULAR'::text) AND ((app_rows.processing_status)::text = 'completed'::text))) AS app_extra_papers
           FROM app_rows
          GROUP BY app_rows.scheme_year, app_rows.code, app_rows.semester
        ), keys AS (
         SELECT corpus.scheme_year,
            corpus.code,
            corpus.semester
           FROM corpus
        UNION
         SELECT app_corpus.scheme_year,
            app_corpus.code,
            app_corpus.semester
           FROM app_corpus
        UNION
         SELECT parsed.scheme_year,
            parsed.code,
            parsed.semester
           FROM parsed
        )
 SELECT k.scheme_year,
    k.code,
    k.semester,
    COALESCE(NULLIF(ac.title, ''::text), NULLIF(c.title, ''::text), (sa.full_name)::text, ''::text) AS title,
    COALESCE(br.branch_codes, ARRAY[]::text[]) AS branch_codes,
    ( SELECT array_agg(DISTINCT e.e) AS array_agg
           FROM unnest((COALESCE(c.corpus_exams, ARRAY[]::text[]) || COALESCE(ac.corpus_exams, ARRAY[]::text[]))) e(e)) AS corpus_exams,
    COALESCE(p.parsed_exams, ARRAY[]::text[]) AS parsed_exams,
    (COALESCE(p.parsed_papers, (0)::bigint))::integer AS parsed_papers,
    (COALESCE(p.pending_papers, (0)::bigint))::integer AS pending_papers,
    ((COALESCE(c.variant_papers, (0)::bigint) + COALESCE(ac.variant_papers, (0)::bigint)))::integer AS variant_papers,
    ((COALESCE(c.corpus_papers, (0)::bigint) + COALESCE(ac.variant_papers, (0)::bigint)))::integer AS corpus_papers,
    ((COALESCE(p.parsed_papers, (0)::bigint) + COALESCE(p.app_extra_papers, (0)::bigint)))::integer AS app_papers,
    ( SELECT array_agg(DISTINCT b.code) AS array_agg
           FROM (subject_branch sb
             JOIN branch b ON ((b.id = sb.branch_id)))
          WHERE (sb.subject_id = sa.subject_id)) AS db_branch_codes,
    sa.id AS subject_alias_id,
    sa.subject_id,
    s.full_name AS subject_full_name,
    (sa.id IS NOT NULL) AS in_db
   FROM ((((((keys k
     LEFT JOIN corpus c ON (((c.scheme_year = k.scheme_year) AND (c.code = k.code) AND (c.semester = k.semester))))
     LEFT JOIN app_corpus ac ON (((ac.scheme_year = k.scheme_year) AND (ac.code = k.code) AND (ac.semester = k.semester))))
     LEFT JOIN branches br ON (((br.scheme_year = k.scheme_year) AND (br.code = k.code) AND (br.semester = k.semester))))
     LEFT JOIN parsed p ON (((p.scheme_year = k.scheme_year) AND (p.code = k.code) AND (p.semester = k.semester))))
     LEFT JOIN subject_alias sa ON (((sa.code = k.code) AND (sa.semester = k.semester) AND (sa.scheme_id IN ( SELECT scheme.id
           FROM scheme
          WHERE (scheme.year_start = k.scheme_year))))))
     LEFT JOIN subject s ON ((s.id = sa.subject_id)));
;
grant select on public.paper_subject_coverage to authenticated;
