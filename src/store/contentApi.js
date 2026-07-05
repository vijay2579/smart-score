import { createApi, fakeBaseQuery } from "@reduxjs/toolkit/query/react";
import { invokeEdgeFunction, supabase } from "../utils/supabase";

function normalizeSyllabusQuestion(q) {
  return {
    ...q,
    marks: q.marks != null ? Number(q.marks) : q.marks,
    occurrence_count:
      q.occurrence_count != null ? Number(q.occurrence_count) : q.occurrence_count,
    topic_name: q.topic_name ?? "",
  };
}

function normalizeSearchInsightRow(row) {
  if (!row) return null;
  const rawQuestions = Array.isArray(row.questions) ? row.questions : [];
  const aiReport = row.ai_report ?? null;

  return {
    id: row.id,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    headline: row.headline || aiReport?.headline || null,
    summary: aiReport?.summary || null,
    scoreOutlook: aiReport?.scoreOutlook || null,
    syllabusText: row.syllabus_text,
    extractedTopics: row.extracted_topics ?? [],
    extractedKeywords: row.extracted_keywords ?? [],
    questionCount: Number(row.question_count) || rawQuestions.length,
    questions: rawQuestions.map(normalizeSyllabusQuestion),
    aiReport,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    modelUsed: row.model_used ?? null,
  };
}

// All endpoints use `queryFn` (custom fetch logic per-endpoint) rather
// than a shared `query` + `baseQuery`, since each one is a distinct
// supabase-js call — a Firebase/Supabase-style RTK Query setup doesn't
// benefit from the usual fetch-based baseQuery abstraction. RLS/auth
// continues to flow through the existing `supabase` client as-is.
export const contentApi = createApi({
  reducerPath: "contentApi",
  baseQuery: fakeBaseQuery(),
  tagTypes: [
    "Bookmark",
    "ModelPapers",
    "Subscription",
    "SubjectPricing",
    "PricingConfig",
    "AdminUsers",
    "AdminPayments",
    "AdminCreditPayments",
    "SearchCredits",
    "MyPayments",
    "SearchInsights",
  ],
  endpoints: (builder) => ({
    // ── Subject picker options ───────────────────────────────────
    // Subjects are searched directly off the canonical `subject` table,
    // scoped to the student's branch — no scheme/semester resolution
    // needed here, since questions/topics are tracked at the subject
    // level regardless of which scheme or semester a paper came from.
    getSubjectOptions: builder.query({
      async queryFn({ branchId, search = "" }) {
        if (!branchId) return { data: [] };

        // Note: only one `.or()` can safely be chained per request — repeated
        // `.or()` calls append duplicate `or` query params that don't
        // reliably AND-combine in PostgREST. `is_active` is always
        // explicitly set on real rows, so a plain `.eq()` covers it and
        // leaves the single `.or()` free for the canonical/full name search.
        let request = supabase
          .from("subject")
          .select("id, canonical_name, full_name, branch_id")
          .eq("branch_id", branchId)
          .eq("is_active", true)
          .order("canonical_name", { ascending: true })
          .limit(50);

        const trimmed = search.trim();
        if (trimmed) {
          const escaped = trimmed.replace(/[%_,]/g, "\\$&");
          request = request.or(`canonical_name.ilike.%${escaped}%,full_name.ilike.%${escaped}%`);
        }

        const { data, error } = await request;
        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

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
            "id, question_number, question_text, similarity_score, question_paper:question_paper_id ( id, year, session, pdf_url )",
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

    // ── Predicted High-Probability Questions ─────────────────────
    // Blends the AI pipeline's own importance score with an in-app
    // "due to repeat" heuristic: questions that have appeared more
    // than once but weren't in the most recent year's paper get a
    // bonus, since a pattern of repetition that skipped only the
    // latest exam is a classic signal it's due again.
    getPredictedQuestions: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: { latestYear: null, questions: [] } };

        const { data: topics, error: topicError } = await supabase
          .from("topic")
          .select("id, name")
          .eq("subject_id", subjectId);
        if (topicError) return { error: topicError };

        const topicIds = (topics ?? []).map((t) => t.id);
        if (topicIds.length === 0) return { data: { latestYear: null, questions: [] } };
        const topicById = new Map(topics.map((t) => [t.id, t.name]));

        const { data: aliases, error: aliasError } = await supabase
          .from("subject_alias")
          .select("id")
          .eq("subject_id", subjectId);
        if (aliasError) return { error: aliasError };
        const aliasIds = (aliases ?? []).map((a) => a.id);

        let latestYear = null;
        let latestYearQuestionIds = new Set();

        if (aliasIds.length > 0) {
          const { data: papers, error: paperError } = await supabase
            .from("question_paper")
            .select("id, year")
            .in("subject_alias_id", aliasIds);
          if (paperError) return { error: paperError };

          latestYear = (papers ?? []).reduce((max, p) => (p.year > max ? p.year : max), 0) || null;
          const latestPaperIds = (papers ?? [])
            .filter((p) => p.year === latestYear)
            .map((p) => p.id);

          if (latestPaperIds.length > 0) {
            const { data: appearances, error: appearanceError } = await supabase
              .from("question_appearance")
              .select("question_id")
              .in("question_paper_id", latestPaperIds);
            if (appearanceError) return { error: appearanceError };
            latestYearQuestionIds = new Set((appearances ?? []).map((a) => a.question_id));
          }
        }

        const { data: questions, error: questionError } = await supabase
          .from("question")
          .select("id, question_text, content, marks, topic_id, occurrence_count, ai_importance_score")
          .in("topic_id", topicIds)
          .eq("is_active", true);
        if (questionError) return { error: questionError };

        const DUE_BONUS = 20;
        const ranked = (questions ?? [])
          .map((q) => {
            const appearedRecently = latestYearQuestionIds.has(q.id);
            const isDue = (q.occurrence_count ?? 0) >= 2 && !appearedRecently;
            const predictionScore = Number(q.ai_importance_score ?? 0) + (isDue ? DUE_BONUS : 0);
            return {
              ...q,
              topic_name: topicById.get(q.topic_id) ?? "",
              isDue,
              predictionScore,
            };
          })
          .sort((a, b) => b.predictionScore - a.predictionScore)
          .slice(0, 50);

        return { data: { latestYear, questions: ranked } };
      },
    }),

    // ── Bookmarks ─────────────────────────────────────────────────
    getBookmarks: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("user_bookmark")
          .select(
            `id, note, created_at,
             question:question_id (
               id, question_text, content, marks, difficulty, question_type, occurrence_count,
               topic:topic_id ( id, name, subject:subject_id ( id, canonical_name, full_name ) )
             )`,
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false });

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: ["Bookmark"],
    }),

    addBookmark: builder.mutation({
      async queryFn({ userId, questionId, note }) {
        const { data, error } = await supabase
          .from("user_bookmark")
          .insert({ user_id: userId, question_id: questionId, note: note ?? null })
          .select()
          .single();

        if (error) return { error };
        return { data };
      },
      invalidatesTags: ["Bookmark"],
    }),

    removeBookmark: builder.mutation({
      async queryFn({ userId, questionId }) {
        const { error } = await supabase
          .from("user_bookmark")
          .delete()
          .eq("user_id", userId)
          .eq("question_id", questionId);

        if (error) return { error };
        return { data: true };
      },
      invalidatesTags: ["Bookmark"],
    }),

    // ── Paper viewer ──────────────────────────────────────────────
    getPapersForSubject: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: [] };

        const { data: aliases, error: aliasError } = await supabase
          .from("subject_alias")
          .select("id")
          .eq("subject_id", subjectId);
        if (aliasError) return { error: aliasError };

        const aliasIds = (aliases ?? []).map((a) => a.id);
        if (aliasIds.length === 0) return { data: [] };

        const { data, error } = await supabase
          .from("question_paper")
          .select("id, year, session, pdf_url, total_questions, processing_status")
          .in("subject_alias_id", aliasIds)
          .eq("processing_status", "completed")
          .order("year", { ascending: false })
          .order("session", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    getPaperQuestions: builder.query({
      async queryFn(paperId) {
        if (!paperId) return { data: [] };

        const { data, error } = await supabase
          .from("question_appearance")
          .select(
            `id, question_number, question_text, similarity_score,
             question:question_id ( id, content, marks, question_type, difficulty, topic:topic_id ( id, name ) )`,
          )
          .eq("question_paper_id", paperId)
          .order("question_number", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    // ── AI-generated model papers ────────────────────────────────
    // Reads straight off the shared cache table populated by the
    // `generate-model-papers` Edge Function — this never calls
    // Gemini itself, so it's safe/cheap to poll while a paper is
    // still being generated by (possibly) another student.
    getCachedModelPapers: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: [] };

        const { data, error } = await supabase
          .from("model_question_paper")
          .select("id, paper_number, title, pdf_url, status, generated_at")
          .eq("subject_id", subjectId)
          .order("paper_number", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: (result, error, subjectId) => [{ type: "ModelPapers", id: subjectId }],
    }),

    // Invokes the Edge Function, which itself checks the cache first
    // and only calls Gemini if nothing usable is cached yet for this
    // subject — the mutation exists mainly to (re)trigger that check
    // and to surface a clear pending/error state to the UI.
    generateModelPapers: builder.mutation({
      async queryFn(subjectId) {
        if (!subjectId) return { error: { message: "subjectId is required" } };

        const { data, error } = await supabase.functions.invoke("generate-model-papers", {
          body: { subjectId },
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: (result, error, subjectId) => [{ type: "ModelPapers", id: subjectId }],
    }),

    // ── Subject paywall (Razorpay) ───────────────────────────────
    // Publicly readable so pricing can be *displayed* to every
    // student browsing a subject, even before they've paid for it.
    // A subject with no `subject_pricing` row is treated as free —
    // see `useSubjectAccess`, which is what actually decides whether
    // to gate anything.
    getSubjectPricing: builder.query({
      async queryFn(subjectId) {
        if (!subjectId) return { data: null };

        const { data, error } = await supabase
          .from("subject_pricing")
          .select("base_amount, currency, validity_days")
          .eq("subject_id", subjectId)
          .eq("is_active", true)
          .maybeSingle();

        if (error) return { error };
        return { data: data ?? null };
      },
      providesTags: (result, error, subjectId) => [{ type: "SubjectPricing", id: subjectId }],
    }),

    // Whether the signed-in student currently has a paid, unexpired
    // unlock for this subject. `subscription` rows are only ever
    // written by the create-payment-order/verify-payment/razorpay-
    // webhook Edge Functions (service role) — this is read-only.
    getSubjectAccess: builder.query({
      async queryFn({ subjectId, userId }) {
        if (!subjectId || !userId) return { data: { active: false, expiresAt: null } };

        const { data, error } = await supabase
          .from("subscription")
          .select("status, expires_at")
          .eq("user_id", userId)
          .eq("subject_id", subjectId)
          .eq("status", "active")
          .maybeSingle();

        if (error) return { error };
        const active = Boolean(data) && new Date(data.expires_at) > new Date();
        return { data: { active, expiresAt: data?.expires_at ?? null } };
      },
      providesTags: (result, error, { subjectId }) => [{ type: "Subscription", id: subjectId }],
    }),

    // Every subject the signed-in student currently has active, paid
    // access to — powers the "Your unlocked subjects" list on the
    // Overview page. Filters expiry server-side rather than trusting
    // `status` alone, matching the same "active AND unexpired" check
    // `getSubjectAccess` does per-subject.
    getMyUnlockedSubjects: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("subscription")
          .select("subject_id, activated_at, expires_at, subject:subject_id ( id, canonical_name, full_name )")
          .eq("user_id", userId)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString())
          .order("expires_at", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: (result) => [
        ...(result ?? []).map((row) => ({ type: "Subscription", id: row.subject_id })),
        { type: "Subscription", id: "LIST" },
        { type: "Subscription", id: "MY_LIST" },
      ],
    }),

    getMySubscriptions: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: { active: [], expired: [] } };

        const { data, error } = await supabase
          .from("subscription")
          .select(
            "id, subject_id, status, activated_at, expires_at, order_id, subject:subject_id ( id, canonical_name, full_name )",
          )
          .eq("user_id", userId)
          .order("expires_at", { ascending: false });

        if (error) return { error };

        const now = Date.now();
        const rows = data ?? [];
        const isActiveRow = (row) => row.status === "active" && new Date(row.expires_at).getTime() > now;

        return {
          data: {
            active: rows.filter(isActiveRow),
            expired: rows.filter((row) => !isActiveRow(row)),
          },
        };
      },
      providesTags: [{ type: "Subscription", id: "MY_LIST" }],
    }),

    getMyPayments: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("payment_order")
          .select(
            `id, amount_total, amount_paid, currency, discount_percent, status,
             gateway_order_id, gateway_payment_id, created_at,
             payment_order_item ( id, base_amount, validity_days, subject:subject_id ( id, canonical_name, full_name ) )`,
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: [{ type: "MyPayments", id: "LIST" }],
    }),

    // Kicks off a single Razorpay order covering every subject in
    // `subjectIds` at once — see create-payment-order for the
    // pricing/discount-tier/order-creation logic. One combined popup
    // opens for the whole batch rather than one per subject.
    createPaymentOrder: builder.mutation({
      async queryFn({ subjectIds }) {
        if (!Array.isArray(subjectIds) || subjectIds.length === 0) {
          return { error: { message: "subjectIds is required" } };
        }

        const { data, error } = await supabase.functions.invoke("create-payment-order", {
          body: { subjectIds },
        });
        if (error) return { error };
        return { data };
      },
    }),

    // Confirms a completed Razorpay checkout and activates every
    // subject's subscription in that order — see verify-payment for
    // the signature check. `subjectIds` rides along only for
    // `invalidatesTags` below — the Edge Function itself resolves the
    // real subjects from the order's payment_order_item rows, so
    // sending the extra field is harmless.
    verifyPayment: builder.mutation({
      async queryFn(payload) {
        const { data, error } = await supabase.functions.invoke("verify-payment", { body: payload });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: (result, error, { subjectIds }) => [
        ...(subjectIds ?? []).map((subjectId) => ({ type: "Subscription", id: subjectId })),
        { type: "Subscription", id: "LIST" },
        { type: "Subscription", id: "MY_LIST" },
        { type: "MyPayments", id: "LIST" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    // ── Multi-subject checkout discount ladder ───────────────────
    // "Buy N different subjects together, save X%" — readable by
    // every signed-in student (the checkout modal previews the
    // discount live as subjects are added to the cart), writable only
    // by admins from /admin/pricing (enforced server-side by the
    // `is_admin_user()` RLS policies, not just this client).
    getDiscountTiers: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("pricing_discount_tier")
          .select("id, min_subjects, discount_percent")
          .order("min_subjects", { ascending: true });

        if (error) return { error };
        return {
          data: (data ?? []).map((t) => ({
            id: t.id,
            minSubjects: t.min_subjects,
            discountPercent: Number(t.discount_percent),
          })),
        };
      },
      providesTags: ["PricingConfig"],
    }),

    // Replaces the whole tier ladder rather than diffing it — this is
    // an infrequent admin action edited as one form, so a delete-all +
    // insert-all is simpler than reconciling adds/edits/removes.
    saveDiscountTiers: builder.mutation({
      async queryFn(tiers) {
        const { error: deleteError } = await supabase.from("pricing_discount_tier").delete().gte("min_subjects", 0);
        if (deleteError) return { error: deleteError };

        const rows = (tiers ?? []).map((t) => ({ min_subjects: t.minSubjects, discount_percent: t.discountPercent }));
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from("pricing_discount_tier").insert(rows);
          if (insertError) return { error: insertError };
        }

        return { data: true };
      },
      invalidatesTags: ["PricingConfig"],
    }),

    // Every branch-scoped subject, its live paper count (shown for
    // context only — a subject's price never scales with it), and its
    // currently-saved `subject_pricing` row (if any).
    getAdminSubjectsPricing: builder.query({
      async queryFn() {
        const [subjectsRes, aliasesRes, papersRes, pricingRes] = await Promise.all([
          supabase
            .from("subject")
            .select("id, canonical_name, full_name, branch_id, branch:branch_id ( id, name )")
            .order("canonical_name", { ascending: true }),
          supabase.from("subject_alias").select("id, subject_id"),
          supabase.from("question_paper").select("id, subject_alias_id").eq("processing_status", "completed"),
          supabase.from("subject_pricing").select("subject_id, base_amount, currency, validity_days, is_active"),
        ]);

        if (subjectsRes.error) return { error: subjectsRes.error };
        if (aliasesRes.error) return { error: aliasesRes.error };
        if (papersRes.error) return { error: papersRes.error };
        if (pricingRes.error) return { error: pricingRes.error };

        const subjectIdByAliasId = new Map((aliasesRes.data ?? []).map((a) => [a.id, a.subject_id]));
        const paperCountBySubjectId = new Map();
        for (const paper of papersRes.data ?? []) {
          const subjectId = subjectIdByAliasId.get(paper.subject_alias_id);
          if (!subjectId) continue;
          paperCountBySubjectId.set(subjectId, (paperCountBySubjectId.get(subjectId) ?? 0) + 1);
        }

        const pricingBySubjectId = new Map((pricingRes.data ?? []).map((p) => [p.subject_id, p]));

        const data = (subjectsRes.data ?? []).map((subject) => ({
          id: subject.id,
          canonicalName: subject.canonical_name,
          fullName: subject.full_name,
          branchId: subject.branch_id,
          branchName: subject.branch?.name ?? "—",
          paperCount: paperCountBySubjectId.get(subject.id) ?? 0,
          pricing: pricingBySubjectId.get(subject.id) ?? null,
        }));

        return { data };
      },
      providesTags: (result) => [
        ...(result ?? []).map((s) => ({ type: "SubjectPricing", id: s.id })),
        { type: "SubjectPricing", id: "ADMIN_LIST" },
      ],
    }),

    // Upserts a single subject's flat amount + validity window — both
    // admin-typed directly, with no per-subject discount (the
    // multi-subject discount lives entirely in pricing_discount_tier
    // above and is computed at checkout time, not stored here).
    saveSubjectPricing: builder.mutation({
      async queryFn({ subjectId, baseAmount, validityDays, currency = "INR" }) {
        const { error } = await supabase.from("subject_pricing").upsert(
          {
            subject_id: subjectId,
            base_amount: baseAmount,
            validity_days: validityDays,
            currency,
            is_active: true,
          },
          { onConflict: "subject_id" },
        );
        if (error) return { error };
        return { data: true };
      },
      invalidatesTags: (result, error, { subjectId }) => [
        { type: "SubjectPricing", id: subjectId },
        { type: "SubjectPricing", id: "ADMIN_LIST" },
      ],
    }),

    // Loads the defaults used for newly inserted subjects (DB trigger).
    getSubjectPricingDefaults: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("subject_pricing_defaults")
          .select("base_amount, validity_days, currency")
          .eq("id", 1)
          .maybeSingle();
        if (error) return { error };
        return {
          data: {
            baseAmount: Number(data?.base_amount ?? 99),
            validityDays: Number(data?.validity_days ?? 90),
            currency: data?.currency ?? "INR",
          },
        };
      },
      providesTags: [{ type: "SubjectPricing", id: "DEFAULTS" }],
    }),

    // Saves defaults (for future subjects) and stamps every existing
    // subject with the same amount + validity window.
    applyDefaultSubjectPricing: builder.mutation({
      async queryFn({ subjectIds, baseAmount, validityDays, currency = "INR" }) {
        const { error: defaultsError } = await supabase.from("subject_pricing_defaults").upsert(
          {
            id: 1,
            base_amount: baseAmount,
            validity_days: validityDays,
            currency,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (defaultsError) return { error: defaultsError };

        const rows = (subjectIds ?? []).map((subjectId) => ({
          subject_id: subjectId,
          base_amount: baseAmount,
          validity_days: validityDays,
          currency,
          is_active: true,
        }));
        if (rows.length > 0) {
          const { error } = await supabase.from("subject_pricing").upsert(rows, { onConflict: "subject_id" });
          if (error) return { error };
        }
        return { data: true };
      },
      invalidatesTags: (result, error, { subjectIds }) => [
        ...(subjectIds ?? []).map((id) => ({ type: "SubjectPricing", id })),
        { type: "SubjectPricing", id: "ADMIN_LIST" },
        { type: "SubjectPricing", id: "DEFAULTS" },
      ],
    }),

    // ── Admin: Users console ─────────────────────────────────────
    // Paginated + filterable read of every student, reachable only
    // because of the "admin_read_all_users" RLS policy added
    // alongside "own_profile" in 02_permissions.sql — a non-admin
    // calling this would just get their own single row back (or an
    // empty page past page 1). university/program/branch/college are
    // joined in purely for display; each filter is an optional exact
    // match, applied only when the caller actually passes it.
    getAdminUsers: builder.query({
      async queryFn({ page = 1, pageSize = 15, search = "", universityId, programId, branchId, isVerified, isAdmin } = {}) {
        let request = supabase
          .from("app_user")
          .select(
            `id, full_name, first_name, last_name, phone, current_sem, is_verified, is_admin, created_at,
             university:university_id ( id, name ),
             program:program_id ( id, name ),
             branch:branch_id ( id, name ),
             college:college_id ( id, canonical_name )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        const trimmed = search.trim();
        if (trimmed) {
          const escaped = trimmed.replace(/[%_,]/g, "\\$&");
          request = request.or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
        }
        if (universityId) request = request.eq("university_id", universityId);
        if (programId) request = request.eq("program_id", programId);
        if (branchId) request = request.eq("branch_id", branchId);
        if (isVerified !== undefined && isVerified !== null) request = request.eq("is_verified", isVerified);
        if (isAdmin !== undefined && isAdmin !== null) request = request.eq("is_admin", isAdmin);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminUsers", id: "LIST" }],
    }),

    // ── Admin: Payments console ───────────────────────────────────
    // Paginated + filterable read of every payment_order, reachable
    // via the "admin_read_all_orders"/"admin_read_all_order_items" RLS
    // policies added in 02_permissions.sql. Search-by-buyer is done as
    // a two-step lookup (resolve matching app_user ids first, then
    // filter payment_order.user_id IN (...)) rather than trying to
    // filter on a joined column directly — PostgREST can't apply an
    // ilike/or filter against an embedded resource's own columns in a
    // single request.
    // Flat subject list for admin consoles (payments filter, etc.) —
    // unlike getSubjectOptions this is not branch-scoped.
    getAdminSubjectOptions: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("subject")
          .select("id, canonical_name, full_name")
          .eq("is_active", true)
          .order("canonical_name", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    getAdminPayments: builder.query({
      async queryFn({
        page = 1,
        pageSize = 15,
        statuses,
        discountPercents,
        subjectIds,
        dateFrom,
        dateTo,
        search = "",
      } = {}) {
        let matchingUserIds = null;
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          const escaped = trimmedSearch.replace(/[%_,]/g, "\\$&");
          const { data: matchedUsers, error: userSearchError } = await supabase
            .from("app_user")
            .select("id")
            .or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
          if (userSearchError) return { error: userSearchError };

          matchingUserIds = (matchedUsers ?? []).map((u) => u.id);
          if (matchingUserIds.length === 0) {
            return { data: { rows: [], totalCount: 0 } };
          }
        }

        const hasSubjectFilter = Array.isArray(subjectIds) && subjectIds.length > 0;
        const itemRelation = hasSubjectFilter ? "payment_order_item!inner" : "payment_order_item";

        let request = supabase
          .from("payment_order")
          .select(
            `id, amount_total, amount_paid, currency, discount_percent, status,
             gateway_order_id, gateway_payment_id, created_at,
             user:user_id ( id, full_name, phone ),
             ${itemRelation} ( id, base_amount, validity_days, subject:subject_id ( id, canonical_name, full_name ) )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (Array.isArray(statuses) && statuses.length > 0) request = request.in("status", statuses);
        if (Array.isArray(discountPercents) && discountPercents.length > 0) {
          request = request.in(
            "discount_percent",
            discountPercents.map((value) => Number(value)),
          );
        }
        if (hasSubjectFilter) request = request.in("payment_order_item.subject_id", subjectIds);
        if (dateFrom) request = request.gte("created_at", dateFrom);
        if (dateTo) request = request.lte("created_at", dateTo);
        if (matchingUserIds) request = request.in("user_id", matchingUserIds);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminPayments", id: "LIST" }],
    }),

    // Paginated admin read of syllabus-search credit pack purchases.
    getAdminCreditPayments: builder.query({
      async queryFn({ page = 1, pageSize = 15, statuses, credits, dateFrom, dateTo, search = "" } = {}) {
        let matchingUserIds = null;
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          const escaped = trimmedSearch.replace(/[%_,]/g, "\\$&");
          const { data: matchedUsers, error: userSearchError } = await supabase
            .from("app_user")
            .select("id")
            .or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
          if (userSearchError) return { error: userSearchError };

          matchingUserIds = (matchedUsers ?? []).map((u) => u.id);
          if (matchingUserIds.length === 0) {
            return { data: { rows: [], totalCount: 0 } };
          }
        }

        let request = supabase
          .from("search_credit_order")
          .select(
            `id, credits, amount_total, amount_paid, currency, status,
             gateway_order_id, gateway_payment_id, created_at,
             user:user_id ( id, full_name, phone ),
             pack:pack_id ( id, credits, amount )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (Array.isArray(statuses) && statuses.length > 0) request = request.in("status", statuses);
        if (Array.isArray(credits) && credits.length > 0) {
          request = request.in(
            "credits",
            credits.map((value) => Number(value)),
          );
        }
        if (dateFrom) request = request.gte("created_at", dateFrom);
        if (dateTo) request = request.lte("created_at", dateTo);
        if (matchingUserIds) request = request.in("user_id", matchingUserIds);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminCreditPayments", id: "LIST" }],
    }),

    // Paste syllabus / topic notes → Gemini extracts topics/keywords,
    // then we match questions in this subject's bank. Consumes one
    // search credit on success.
    searchBySyllabus: builder.mutation({
      async queryFn({ subjectId, text }) {
        // Retry transient "Failed to send a request to the Edge Function"
        // errors (common on the first call after the function is cold).
        const { data, error } = await invokeEdgeFunction(
          "syllabus-search",
          { body: { subjectId, text } },
          { retries: 2, delayMs: 1000 },
        );
        if (error) {
          const message = String(error.message ?? "");
          if (message.toLowerCase().includes("failed to send a request to the edge function")) {
            return {
              error: {
                message: "Search is starting up — please try Find questions again in a moment.",
              },
            };
          }
          return { error };
        }
        if (data?.error) return { error: { message: data.error, status: data.status } };
        const rawQuestions = Array.isArray(data?.questions) ? data.questions : [];
        return {
          data: {
            extractedTopics: data?.extractedTopics ?? [],
            extractedKeywords: data?.extractedKeywords ?? [],
            topics: data?.topics ?? [],
            keywords: data?.keywords ?? [],
            questions: rawQuestions.map(normalizeSyllabusQuestion),
            creditsRemaining: data?.creditsRemaining ?? null,
            message: data?.message ?? null,
            aiReport: data?.aiReport ?? null,
            reportId: data?.reportId ?? null,
            expiresAt: data?.expiresAt ?? null,
          },
        };
      },
      invalidatesTags: [
        { type: "SearchCredits", id: "ME" },
        { type: "SearchInsights", id: "LIST" },
      ],
    }),

    getMySearchInsights: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        await supabase.rpc("deactivate_expired_syllabus_search_reports");

        const { data, error } = await supabase
          .from("syllabus_search_report")
          .select(
            "id, subject_id, subject_name, headline, question_count, extracted_topics, extracted_keywords, ai_report, expires_at, created_at",
          )
          .eq("user_id", userId)
          .eq("is_active", true)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false });

        if (error) return { error };

        return {
          data: (data ?? []).map((row) => {
            const aiReport = row.ai_report ?? {};
            const questionPriorities = Array.isArray(aiReport.questionPriorities)
              ? aiReport.questionPriorities
              : [];
            const priorityTopics = Array.isArray(aiReport.priorityTopics)
              ? aiReport.priorityTopics
              : [];

            return {
              id: row.id,
              subjectId: row.subject_id,
              subjectName: row.subject_name,
              headline: row.headline || aiReport.headline || null,
              summary: aiReport.summary || null,
              scoreOutlook: aiReport.scoreOutlook || null,
              questionCount: Number(row.question_count) || 0,
              extractedTopics: row.extracted_topics ?? [],
              extractedKeywords: row.extracted_keywords ?? [],
              priorityTopicLabels: priorityTopics.slice(0, 3).map((item) => item.topic).filter(Boolean),
              highPriorityCount: questionPriorities.filter((item) => item.tier === "high").length,
              hasStudyPlans: Boolean(aiReport.studyPlans || aiReport.oneDayPlan || aiReport.twoDayPlan),
              expiresAt: row.expires_at,
              createdAt: row.created_at,
            };
          }),
        };
      },
      providesTags: [{ type: "SearchInsights", id: "LIST" }],
    }),

    getDashboardPreviewReport: builder.query({
      async queryFn() {
        const { data, error } = await supabase.rpc("get_dashboard_preview_report");
        if (error) return { error };
        if (!data) return { data: null };
        return { data: normalizeSearchInsightRow(data) };
      },
      providesTags: [{ type: "SearchInsights", id: "DASHBOARD_PREVIEW" }],
    }),

    getSearchInsightById: builder.query({
      async queryFn({ userId, reportId }) {
        if (!userId || !reportId) return { error: { message: "Report not found" } };

        await supabase.rpc("deactivate_expired_syllabus_search_reports");

        const { data, error } = await supabase
          .from("syllabus_search_report")
          .select("*")
          .eq("id", reportId)
          .eq("user_id", userId)
          .eq("is_active", true)
          .gt("expires_at", new Date().toISOString())
          .maybeSingle();

        if (error) return { error };
        if (!data) return { error: { message: "Report not found or expired" } };

        return { data: normalizeSearchInsightRow(data) };
      },
      providesTags: (_result, _error, arg) => [{ type: "SearchInsights", id: arg.reportId }],
    }),

    getMySearchCredits: builder.query({
      async queryFn() {
        // RPC may return JSONB object or (legacy) an array of rows.
        const { data, error } = await supabase.rpc("get_my_search_credits");

        let row = data;
        if (Array.isArray(data)) row = data[0];
        if (typeof row === "string") {
          try {
            row = JSON.parse(row);
          } catch {
            row = null;
          }
        }

        // Source of truth fallback: balance is on user_search_credit.
        // Covers RPC shape mismatches / older RETURNS TABLE shadowing bugs.
        const {
          data: { user },
        } = await supabase.auth.getUser();
        let tableBalance = null;
        let tableIncluded = null;
        if (user?.id) {
          const { data: creditRow } = await supabase
            .from("user_search_credit")
            .select("balance, included_granted")
            .eq("user_id", user.id)
            .maybeSingle();
          if (creditRow) {
            tableBalance = Number(creditRow.balance);
            tableIncluded = Number(creditRow.included_granted);
          }
        }

        if (error && tableBalance == null) return { error };

        // Prefer the table row (source of truth). Older RPC shapes could
        // return null balance even when user_search_credit.balance > 0.
        const balance =
          tableBalance != null && Number.isFinite(tableBalance)
            ? tableBalance
            : Number(row?.balance ?? 0);

        return {
          data: {
            balance,
            includedGranted: Number(
              tableIncluded != null && Number.isFinite(tableIncluded)
                ? tableIncluded
                : (row?.included_granted ?? 0),
            ),
            includedLimit: Number(row?.included_limit ?? 1),
            creditsPerSubject: Number(row?.credits_per_subject ?? 5),
            isPaidUser: Boolean(row?.is_paid_user),
            isAdmin: Boolean(row?.is_admin),
          },
        };
      },
      providesTags: [{ type: "SearchCredits", id: "ME" }],
    }),

    getSearchCreditPacks: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("search_credit_pack")
          .select("id, credits, amount, currency, is_active, sort_order")
          .eq("is_active", true)
          .order("sort_order", { ascending: true });
        if (error) return { error };
        return {
          data: (data ?? []).map((pack) => ({
            id: pack.id,
            credits: Number(pack.credits),
            amount: Number(pack.amount),
            currency: pack.currency ?? "INR",
          })),
        };
      },
      providesTags: [{ type: "SearchCredits", id: "PACKS" }],
    }),

    getAdminSearchCreditPacks: builder.query({
      async queryFn() {
        const [packsRes, settingsRes] = await Promise.all([
          supabase
            .from("search_credit_pack")
            .select("id, credits, amount, currency, is_active, sort_order")
            .eq("is_active", true)
            .order("sort_order", { ascending: true }),
          supabase
            .from("search_credit_settings")
            .select("credits_per_subject, free_included_credits")
            .eq("id", 1)
            .maybeSingle(),
        ]);
        if (packsRes.error) return { error: packsRes.error };
        if (settingsRes.error) return { error: settingsRes.error };
        return {
          data: {
            creditsPerSubject: Number(settingsRes.data?.credits_per_subject ?? 5),
            freeIncludedCredits: Number(settingsRes.data?.free_included_credits ?? 1),
            packs: (packsRes.data ?? []).map((pack) => ({
              id: pack.id,
              credits: Number(pack.credits),
              amount: Number(pack.amount),
              currency: pack.currency ?? "INR",
              isActive: Boolean(pack.is_active),
              sortOrder: Number(pack.sort_order ?? 0),
            })),
          },
        };
      },
      providesTags: [
        { type: "SearchCredits", id: "PACKS" },
        { type: "SearchCredits", id: "SETTINGS" },
      ],
    }),

    saveSearchCreditPacks: builder.mutation({
      async queryFn({ packs, creditsPerSubject, freeIncludedCredits }) {
        const perSubject = Number(creditsPerSubject);
        const freeIncluded = Number(freeIncludedCredits);
        if (Number.isNaN(perSubject) || perSubject < 0) {
          return { error: { message: "Credits per subject must be 0 or more." } };
        }
        if (Number.isNaN(freeIncluded) || freeIncluded < 0) {
          return { error: { message: "Free included credits must be 0 or more." } };
        }

        const { error: settingsError } = await supabase.from("search_credit_settings").upsert(
          {
            id: 1,
            credits_per_subject: perSubject,
            free_included_credits: freeIncluded,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (settingsError) return { error: settingsError };

        const { data: existingPacks, error: fetchError } = await supabase
          .from("search_credit_pack")
          .select("id");
        if (fetchError) return { error: fetchError };

        const savedIds = new Set();
        const now = new Date().toISOString();

        for (let index = 0; index < (packs ?? []).length; index++) {
          const pack = packs[index];
          const row = {
            credits: Number(pack.credits),
            amount: Number(pack.amount),
            currency: pack.currency ?? "INR",
            is_active: pack.isActive !== false,
            sort_order: index + 1,
            updated_at: now,
          };

          if (pack.id) {
            const { error: updateError } = await supabase
              .from("search_credit_pack")
              .update(row)
              .eq("id", pack.id);
            if (updateError) return { error: updateError };
            savedIds.add(pack.id);
          } else {
            const { data: inserted, error: insertError } = await supabase
              .from("search_credit_pack")
              .insert(row)
              .select("id")
              .single();
            if (insertError) return { error: insertError };
            savedIds.add(inserted.id);
          }
        }

        const removedIds = (existingPacks ?? []).map((p) => p.id).filter((id) => !savedIds.has(id));

        for (const packId of removedIds) {
          const { count, error: countError } = await supabase
            .from("search_credit_order")
            .select("id", { count: "exact", head: true })
            .eq("pack_id", packId);
          if (countError) return { error: countError };

          if (count && count > 0) {
            // Keep the row for payment history — orders FK to pack_id.
            const { error: retireError } = await supabase
              .from("search_credit_pack")
              .update({ is_active: false, updated_at: now })
              .eq("id", packId);
            if (retireError) return { error: retireError };
          } else {
            const { error: deleteError } = await supabase
              .from("search_credit_pack")
              .delete()
              .eq("id", packId);
            if (deleteError) return { error: deleteError };
          }
        }

        return { data: true };
      },
      invalidatesTags: [
        { type: "SearchCredits", id: "PACKS" },
        { type: "SearchCredits", id: "SETTINGS" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    createCreditOrder: builder.mutation({
      async queryFn({ packId }) {
        const { data, error } = await supabase.functions.invoke("create-credit-order", {
          body: { packId },
        });
        if (error) return { error };
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
    }),

    verifyCreditPayment: builder.mutation({
      async queryFn(payload) {
        const { data, error } = await supabase.functions.invoke("verify-credit-payment", {
          body: payload,
        });
        if (error) return { error };
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
      invalidatesTags: [{ type: "SearchCredits", id: "ME" }],
    }),
  }),
});

export const {
  useLazyGetSubjectOptionsQuery,
  useGetMostAppearedQuestionsQuery,
  useGetQuestionAppearancesQuery,
  useGetMostAskedTopicsQuery,
  useGetQuestionsByTopicQuery,
  useGetMostAskedKeywordsQuery,
  useGetQuestionsByKeywordQuery,
  useGetPredictedQuestionsQuery,
  useGetBookmarksQuery,
  useAddBookmarkMutation,
  useRemoveBookmarkMutation,
  useGetPapersForSubjectQuery,
  useGetPaperQuestionsQuery,
  useGetCachedModelPapersQuery,
  useGenerateModelPapersMutation,
  useGetSubjectPricingQuery,
  useGetSubjectAccessQuery,
  useGetMyUnlockedSubjectsQuery,
  useGetMySubscriptionsQuery,
  useGetMyPaymentsQuery,
  useCreatePaymentOrderMutation,
  useVerifyPaymentMutation,
  useGetDiscountTiersQuery,
  useSaveDiscountTiersMutation,
  useGetAdminSubjectsPricingQuery,
  useSaveSubjectPricingMutation,
  useGetSubjectPricingDefaultsQuery,
  useApplyDefaultSubjectPricingMutation,
  useGetAdminUsersQuery,
  useGetAdminSubjectOptionsQuery,
  useGetAdminPaymentsQuery,
  useGetAdminCreditPaymentsQuery,
  useSearchBySyllabusMutation,
  useGetMySearchInsightsQuery,
  useGetDashboardPreviewReportQuery,
  useGetSearchInsightByIdQuery,
  useGetMySearchCreditsQuery,
  useGetSearchCreditPacksQuery,
  useGetAdminSearchCreditPacksQuery,
  useSaveSearchCreditPacksMutation,
  useCreateCreditOrderMutation,
  useVerifyCreditPaymentMutation,
} = contentApi;
