-- UNAPPLIED: review and apply only with explicit database-change authorization.
-- Requires the existing vector extension, question.embedding vector(768), and
-- existing question/topic/subject tables. No corpus writes or new embeddings.
CREATE OR REPLACE FUNCTION public.match_syllabus_questions(
  p_subject_id uuid,
  p_university_id uuid,
  p_query_embedding vector(768),
  p_min_similarity double precision DEFAULT 0.70,
  p_limit integer DEFAULT 200
)
RETURNS TABLE (
  id uuid,
  question_text text,
  content jsonb,
  marks smallint,
  question_type character varying,
  difficulty character varying,
  concept character varying,
  keywords text[],
  occurrence_count integer,
  ai_importance_score numeric,
  topic_id uuid,
  university_id uuid,
  topic_name character varying,
  semantic_similarity double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $function$
  SELECT q.id,q.question_text,q.content,q.marks,q.question_type,q.difficulty,
         q.concept,q.keywords,q.occurrence_count,q.ai_importance_score,
         q.topic_id,q.university_id,t.name,
         1 - (q.embedding <=> p_query_embedding) AS semantic_similarity
  FROM public.question q
  JOIN public.topic t ON t.id=q.topic_id
  JOIN public.subject s ON s.id=t.subject_id
  WHERE auth.role()='service_role'
    AND s.id=p_subject_id AND s.university_id=p_university_id
    AND q.university_id=p_university_id
    AND s.is_active AND t.is_active AND q.is_active
    AND q.embedding IS NOT NULL AND p_query_embedding IS NOT NULL
    AND vector_norm(q.embedding)>0 AND vector_norm(p_query_embedding)>0
    AND p_min_similarity BETWEEN 0 AND 1
    AND 1 - (q.embedding <=> p_query_embedding) >= p_min_similarity
  ORDER BY q.embedding <=> p_query_embedding,q.id
  LIMIT least(greatest(coalesce(p_limit,200),0),200);
$function$;

-- The existing authenticated Edge Function authorizes the user/subject first.
-- Keep this service-role-only: client-supplied university/subject IDs are not auth.
REVOKE ALL ON FUNCTION public.match_syllabus_questions(uuid,uuid,vector,double precision,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.match_syllabus_questions(uuid,uuid,vector,double precision,integer)
  TO service_role;
