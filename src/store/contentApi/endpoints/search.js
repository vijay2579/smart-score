import { invokeEdgeFunction, supabase } from "../../../utils/supabase";
import { normalizeSearchInsightRow, normalizeSyllabusQuestion } from "../normalizers";

export function buildSearchEndpoints(builder) {
  return {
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
          { retries: 1, delayMs: 1000 },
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
            subjectMismatch: Boolean(data?.subjectMismatch),
            detectedSubjectHint: data?.detectedSubjectHint ?? null,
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
      invalidatesTags: (result) =>
        result?.subjectMismatch
          ? [{ type: "SearchCredits", id: "ME" }]
          : [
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
              expiresAt: row.expires_at,
              createdAt: row.created_at,
            };
          }),
        };
      },
      providesTags: [{ type: "SearchInsights", id: "LIST" }],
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
        // Use local session (no /auth/v1/user network call).
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const userId = session?.user?.id;
        let tableBalance = null;
        let tableIncluded = null;
        if (userId) {
          const { data: creditRow } = await supabase
            .from("user_search_credit")
            .select("balance, included_granted")
            .eq("user_id", userId)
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
      invalidatesTags: [
        { type: "SearchCredits", id: "ME" },
        { type: "MyCreditPayments", id: "LIST" },
      ],
    }),
  };
}
