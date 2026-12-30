import { supabase } from "../../../utils/supabase";

// Shared by every endpoint below that needs to re-rank/re-filter by a
// specific scheme (or set of schemes) instead of question's global,
// all-scheme `occurrence_count`. `countByQuestionId` is null when no
// scheme filter is active, so callers can cheaply fall back to the
// existing (unfiltered) behavior.
async function fetchSchemeScopedCounts(subjectId, schemeIds) {
  if (!Array.isArray(schemeIds) || schemeIds.length === 0) {
    return { countByQuestionId: null, error: null };
  }

  const { data, error } = await supabase.rpc("get_question_appearance_counts_by_scheme", {
    p_subject_id: subjectId,
    p_scheme_ids: schemeIds,
  });
  if (error) return { countByQuestionId: null, error };

  return {
    countByQuestionId: new Map((data ?? []).map((row) => [row.question_id, row.appearance_count])),
    error: null,
  };
}

const QUESTION_PAGE_SIZE = 1000;

async function fetchAllQuestionsForTopics(topicIds, { search = "" } = {}) {
  const rows = [];
  let from = 0;
  const trimmed = search.trim();
  const escaped = trimmed ? trimmed.replace(/[%_,]/g, "\\$&") : "";

  while (true) {
    let request = supabase
      .from("question")
      .select(
        "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id",
      )
      .in("topic_id", topicIds)
      .eq("is_active", true)
      .order("occurrence_count", { ascending: false })
      .range(from, from + QUESTION_PAGE_SIZE - 1);

    if (escaped) {
      request = request.ilike("question_text", `%${escaped}%`);
    }

    const { data, error } = await request;
    if (error) return { data: null, error };

    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < QUESTION_PAGE_SIZE) break;
    from += QUESTION_PAGE_SIZE;
  }

  return { data: rows, error: null };
}

export function buildQuestionEndpoints(builder) {
  return {
    // ── Most Appeared Questions ──────────────────────────────────
    // `occurrence_count` is already maintained on `question` by the
    // ingestion pipeline's semantic-dedup RPC, so this is a plain
    // ORDER BY — no aggregation needed here... unless a scheme filter
    // is active, in which case that global count no longer applies
    // (it spans every scheme) and per-scheme counts are pulled from
    // `get_question_appearance_counts_by_scheme` instead, re-ranked,
    // and substituted onto each row so sorting/"Appeared N×" stay
    // consistent with the filter.
    getMostAppearedQuestions: builder.query({
      async queryFn({ subjectId, search = "", schemeIds = [] }) {
        if (!subjectId) return { data: [] };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id, name")
          .eq("subject_id", subjectId);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        const { countByQuestionId: rawCounts, error: countsError } = await fetchSchemeScopedCounts(
          subjectId,
          schemeIds,
        );
        if (countsError) return { error: countsError };

        const hasSchemeFilter = rawCounts !== null;
        const countByQuestionId = hasSchemeFilter ? rawCounts : null;

        const { data: rawQuestions, error } = await fetchAllQuestionsForTopics(topicIds, { search });
        if (error) return { error };

        const topicById = new Map((topics ?? []).map((t) => [t.id, t.name]));
        let questions = (rawQuestions ?? []).map((q) => ({
          ...q,
          topic_name: topicById.get(q.topic_id) ?? "",
          occurrence_count: hasSchemeFilter ? countByQuestionId.get(q.id) ?? 0 : q.occurrence_count,
        }));

        if (hasSchemeFilter) {
          questions = questions
            .filter((q) => q.occurrence_count > 0)
            .sort((a, b) => b.occurrence_count - a.occurrence_count);
        }

        return { data: questions };
      },
    }),

    // Unit (module) number for a set of topic ids — used to group
    // report/AI questions module-wise. Returns [] if the column is
    // missing on an older database.
    getTopicUnits: builder.query({
      async queryFn({ topicIds = [] } = {}) {
        const ids = (topicIds ?? []).filter(Boolean);
        if (ids.length === 0) return { data: [] };
        const out = [];
        for (let i = 0; i < ids.length; i += 200) {
          const { data, error } = await supabase
            .from("topic")
            .select("id, unit_number")
            .in("id", ids.slice(i, i + 200));
          if (error) {
            if (/unit_number/i.test(error.message ?? "")) return { data: [] };
            return { error };
          }
          out.push(...(data ?? []));
        }
        return { data: out };
      },
    }),

    // Topic names + module numbers for one subject, used by the AI
    // report to list syllabus topics of modules that got no matched
    // questions.
    getSubjectTopics: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: [] };
        let res = await supabase
          .from("topic")
          .select("id, name, unit_number")
          .eq("subject_id", subjectId)
          .eq("is_active", true)
          .order("name", { ascending: true });
        if (res.error && /unit_number/i.test(res.error.message ?? "")) {
          res = await supabase
            .from("topic")
            .select("id, name")
            .eq("subject_id", subjectId)
            .eq("is_active", true)
            .order("name", { ascending: true });
        }
        if (res.error) return { error: res.error };
        return { data: res.data ?? [] };
      },
    }),

    // ── Predicted questions by module ────────────────────────────
    // Same ranking as "most appeared" (occurrence count, ties by
    // marks), but capped at MODULE_QUESTION_CAP questions per module/
    // unit, so every module of the subject gets coverage in the
    // predicted-questions list. Reads only existing tables.
    getModulePredictedQuestions: builder.query({
      async queryFn({ subjectId, perModule = 8 } = {}) {
        if (!subjectId) return { data: [] };

        let topicsRes = await supabase
          .from("topic")
          .select("id, name, unit_number")
          .eq("subject_id", subjectId);
        if (topicsRes.error && /unit_number/i.test(topicsRes.error.message ?? "")) {
          topicsRes = await supabase.from("topic").select("id, name").eq("subject_id", subjectId);
        }
        const { data: topics, error: topicError } = topicsRes;
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: [] };

        const { data: rawQuestions, error } = await fetchAllQuestionsForTopics(topicIds);
        if (error) return { error };

        const topicById = new Map((topics ?? []).map((t) => [t.id, t]));
        const ranked = (rawQuestions ?? [])
          .map((q) => ({ ...q, topic_name: topicById.get(q.topic_id)?.name ?? "" }))
          .filter((q) => Number(q.occurrence_count ?? 0) > 0)
          .sort((a, b) => (b.occurrence_count - a.occurrence_count)
            || (Number(b.marks ?? 0) - Number(a.marks ?? 0)));

        const byModule = new Map();
        for (const q of ranked) {
          const unit = Number(topicById.get(q.topic_id)?.unit_number) || 0;
          const bucket = byModule.get(unit) ?? [];
          if (bucket.length >= perModule) continue;
          bucket.push(q);
          byModule.set(unit, bucket);
        }

        const modules = Array.from(byModule.entries())
          .sort(([a], [b]) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b)
          .map(([unit, questions]) => ({ unit, questions }));

        return { data: modules };
      },
    }),

    // Every as-extracted wording a (possibly-duplicate) question has
    // appeared under, with the year/session of the paper it came from —
    // joined straight off question_appearance -> question_paper rather
    // than the question_with_appearances view, since the view doesn't
    // carry year/session. Optional `schemeIds` scopes this down to just
    // the appearances under the selected scheme(s) — used by "Previous
    // appearances" on Top Questions / Key Topics / Keyword Trends so it
    // stays consistent with the page's active Scheme filter instead of
    // always showing every scheme a question has ever appeared under.
    getQuestionAppearances: builder.query({
      async queryFn({ questionId, schemeIds = [] } = {}) {
        if (!questionId) return { data: [] };

        // `scheme_id` deliberately isn't in the base select (only ever
        // used server-side as a filter column below) — this way the
        // unfiltered case keeps working even before that column/its
        // migration has been applied everywhere it needs to be.
        let request = supabase
          .from("question_appearance")
          .select(
            "id, question_number, question_text, content, similarity_score, scheme_year, question_paper:question_paper_id ( id, year, session, exam_variant, pdf_url, storage_path )",
          )
          .eq("question_id", questionId)
          .order("created_at", { ascending: true });

        if (Array.isArray(schemeIds) && schemeIds.length > 0) {
          request = request.in("scheme_id", schemeIds);
        }

        const { data, error } = await request;
        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    // ── Most Asked Topics ────────────────────────────────────────
    getMostAskedTopics: builder.query({
      async queryFn({ subjectId, schemeIds = [] } = {}) {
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
          .select("id, topic_id, occurrence_count")
          .in("topic_id", topicIds)
          .eq("is_active", true);
        if (questionError) return { error: questionError };

        const { countByQuestionId, error: countsError } = await fetchSchemeScopedCounts(subjectId, schemeIds);
        if (countsError) return { error: countsError };
        const hasSchemeFilter = countByQuestionId !== null;

        const stats = new Map();
        for (const q of questions ?? []) {
          const appearanceCount = hasSchemeFilter ? countByQuestionId.get(q.id) ?? 0 : q.occurrence_count ?? 0;
          if (hasSchemeFilter && appearanceCount === 0) continue;
          const entry = stats.get(q.topic_id) ?? { questionCount: 0, totalAppearances: 0 };
          entry.questionCount += 1;
          entry.totalAppearances += appearanceCount;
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
      async queryFn({ topicId, topicName, subjectId, schemeIds = [] }) {
        if (!topicId) return { data: [] };

        const { countByQuestionId, error: countsError } = await fetchSchemeScopedCounts(subjectId, schemeIds);
        if (countsError) return { error: countsError };
        const hasSchemeFilter = countByQuestionId !== null;

        const { data, error } = await supabase
          .from("question")
          .select(
            "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id",
          )
          .eq("topic_id", topicId)
          .eq("is_active", true)
          .order("occurrence_count", { ascending: false });

        if (error) return { error };

        let questions = (data ?? []).map((q) => ({
          ...q,
          topic_name: topicName ?? "",
          occurrence_count: hasSchemeFilter ? countByQuestionId.get(q.id) ?? 0 : q.occurrence_count,
        }));

        if (hasSchemeFilter) {
          questions = questions
            .filter((q) => q.occurrence_count > 0)
            .sort((a, b) => b.occurrence_count - a.occurrence_count);
        }

        return { data: questions };
      },
    }),

    // ── Most Asked Keywords ──────────────────────────────────────
    getMostAskedKeywords: builder.query({
      async queryFn({ subjectId, schemeIds = [] } = {}) {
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
          .select("id, keywords, occurrence_count")
          .in("topic_id", topicIds)
          .eq("is_active", true)
          .not("keywords", "is", null);
        if (questionError) return { error: questionError };

        const { countByQuestionId, error: countsError } = await fetchSchemeScopedCounts(subjectId, schemeIds);
        if (countsError) return { error: countsError };
        const hasSchemeFilter = countByQuestionId !== null;

        const counts = new Map();
        for (const q of questions ?? []) {
          const appearanceCount = hasSchemeFilter ? countByQuestionId.get(q.id) ?? 0 : q.occurrence_count ?? 0;
          if (hasSchemeFilter && appearanceCount === 0) continue;
          for (const rawKeyword of q.keywords ?? []) {
            const keyword = rawKeyword.trim();
            if (!keyword) continue;
            const key = keyword.toLowerCase();
            const entry = counts.get(key) ?? { keyword, questionCount: 0, totalAppearances: 0 };
            entry.questionCount += 1;
            entry.totalAppearances += appearanceCount;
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
      async queryFn({ subjectId, keyword, schemeIds = [] }) {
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

        const { countByQuestionId, error: countsError } = await fetchSchemeScopedCounts(subjectId, schemeIds);
        if (countsError) return { error: countsError };
        const hasSchemeFilter = countByQuestionId !== null;

        const topicById = new Map((topics ?? []).map((t) => [t.id, t.name]));
        const target = keyword.trim().toLowerCase();
        let matches = (questions ?? [])
          .filter((q) => (q.keywords ?? []).some((k) => k.trim().toLowerCase() === target))
          .map((q) => ({
            ...q,
            topic_name: topicById.get(q.topic_id) ?? "",
            occurrence_count: hasSchemeFilter ? countByQuestionId.get(q.id) ?? 0 : q.occurrence_count,
          }));

        if (hasSchemeFilter) {
          matches = matches.filter((q) => q.occurrence_count > 0).sort((a, b) => b.occurrence_count - a.occurrence_count);
        }

        return { data: matches };
      },
    }),
  };
}
