import { supabase } from "../../../utils/supabase";

export function buildQuestionEndpoints(builder) {
  return {
    // ── Most Appeared Questions ──────────────────────────────────
    // `occurrence_count` is already maintained on `question` by the
    // ingestion pipeline's semantic-dedup RPC, so this is a plain
    // ORDER BY — no aggregation needed here.
    getMostAppearedQuestions: builder.query({
      async queryFn({ subjectId, search = "" }) {
        if (!subjectId) return { data: [] };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id, name")
          .eq("subject_id", subjectId);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        let request = supabase
          .from("question")
          .select(
            "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id",
          )
          .in("topic_id", topicIds)
          .eq("is_active", true)
          .order("occurrence_count", { ascending: false })
          .limit(100);

        const trimmed = search.trim();
        if (trimmed) {
          const escaped = trimmed.replace(/[%_,]/g, "\\$&");
          request = request.ilike("question_text", `%${escaped}%`);
        }

        const { data, error } = await request;
        if (error) return { error };

        const topicById = new Map((topics ?? []).map((t) => [t.id, t.name]));
        const questions = (data ?? []).map((q) => ({
          ...q,
          topic_name: topicById.get(q.topic_id) ?? "",
        }));
        return { data: questions };
      },
    }),

    // Every as-extracted wording a (possibly-duplicate) question has
    // appeared under, with the year/session of the paper it came from —
    // joined straight off question_appearance -> question_paper rather
    // than the question_with_appearances view, since the view doesn't
    // carry year/session.
    getQuestionAppearances: builder.query({
      async queryFn(questionId) {
        if (!questionId) return { data: [] };

        const { data, error } = await supabase
          .from("question_appearance")
          .select(
            "id, question_number, question_text, content, similarity_score, scheme_year, question_paper:question_paper_id ( id, year, session, pdf_url, storage_path )",
          )
          .eq("question_id", questionId)
          .order("created_at", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    // ── Most Asked Topics ────────────────────────────────────────
    getMostAskedTopics: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: [] };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id, name, unit_number")
          .eq("subject_id", subjectId)
          .eq("is_active", true);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        const { data: questions, error: questionError } = await supabase
          .from("question")
          .select("topic_id, occurrence_count")
          .in("topic_id", topicIds)
          .eq("is_active", true);
        if (questionError) return { error: questionError };

        const stats = new Map();
        for (const q of questions ?? []) {
          const entry = stats.get(q.topic_id) ?? { questionCount: 0, totalAppearances: 0 };
          entry.questionCount += 1;
          entry.totalAppearances += q.occurrence_count ?? 0;
          stats.set(q.topic_id, entry);
        }

        const ranked = topics
          .map((t) => ({
            ...t,
            questionCount: stats.get(t.id)?.questionCount ?? 0,
            totalAppearances: stats.get(t.id)?.totalAppearances ?? 0,
          }))
          .filter((t) => t.questionCount > 0)
          .sort((a, b) => b.totalAppearances - a.totalAppearances);

        return { data: ranked };
      },
    }),

    // Every question under a single topic, for the Most Asked Topics
    // accordion's expanded rows — shaped like `getMostAppearedQuestions`
    // (minus the topic-list roundtrip, since the caller already knows
    // which topic and its name) so it renders with the same
    // `QuestionCard`.
    getQuestionsByTopic: builder.query({
      async queryFn({ topicId, topicName }) {
        if (!topicId) return { data: [] };

        const { data, error } = await supabase
          .from("question")
          .select(
            "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id",
          )
          .eq("topic_id", topicId)
          .eq("is_active", true)
          .order("occurrence_count", { ascending: false });

        if (error) return { error };
        return { data: (data ?? []).map((q) => ({ ...q, topic_name: topicName ?? "" })) };
      },
    }),

    // ── Most Asked Keywords ──────────────────────────────────────
    getMostAskedKeywords: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: [] };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id")
          .eq("subject_id", subjectId);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        const { data: questions, error: questionError } = await supabase
          .from("question")
          .select("keywords, occurrence_count")
          .in("topic_id", topicIds)
          .eq("is_active", true)
          .not("keywords", "is", null);
        if (questionError) return { error: questionError };

        const counts = new Map();
        for (const q of questions ?? []) {
          for (const rawKeyword of q.keywords ?? []) {
            const keyword = rawKeyword.trim();
            if (!keyword) continue;
            const key = keyword.toLowerCase();
            const entry = counts.get(key) ?? { keyword, questionCount: 0, totalAppearances: 0 };
            entry.questionCount += 1;
            entry.totalAppearances += q.occurrence_count ?? 0;
            counts.set(key, entry);
          }
        }

        const ranked = Array.from(counts.values())
          .sort((a, b) => b.totalAppearances - a.totalAppearances)
          .slice(0, 40);

        return { data: ranked };
      },
    }),

    // Every question whose `keywords` array contains a given keyword,
    // for the keyword chart's hover-to-preview panel — shaped exactly
    // like `getMostAppearedQuestions`'s rows so it can be rendered with
    // the same `QuestionCard`. Matching is done client-side (rather
    // than a `.contains()` filter) so it stays case/whitespace-
    // insensitive, same as how these keywords were counted in the
    // first place.
    getQuestionsByKeyword: builder.query({
      async queryFn({ subjectId, keyword }) {
        if (!subjectId || !keyword) return { data: [] };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id, name")
          .eq("subject_id", subjectId);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        const { data: questions, error: questionError } = await supabase
          .from("question")
          .select(
            "id, question_text, content, marks, question_type, difficulty, keywords, occurrence_count, topic_id",
          )
          .in("topic_id", topicIds)
          .eq("is_active", true)
          .not("keywords", "is", null)
          .order("occurrence_count", { ascending: false });
        if (questionError) return { error: questionError };

        const topicById = new Map((topics ?? []).map((t) => [t.id, t.name]));
        const target = keyword.trim().toLowerCase();
        const matches = (questions ?? [])
          .filter((q) => (q.keywords ?? []).some((k) => k.trim().toLowerCase() === target))
          .map((q) => ({ ...q, topic_name: topicById.get(q.topic_id) ?? "" }));

        return { data: matches };
      },
    }),
  };
}
