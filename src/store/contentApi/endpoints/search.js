import { invokeEdgeFunction, supabase } from "../../../utils/supabase";
import { normalizeSearchInsightRow, normalizeSyllabusQuestion } from "../normalizers";
import { studentPageRead } from "../../../utils/studentPageRead";
import {
  normalizeSyllabusSearchResponse,
  validateSyllabusSearchInput,
} from "../../../lib/syllabusReportAccess";

export function buildSearchEndpoints(builder) {
  return {
    publicSyllabusSearch: builder.mutation({
      async queryFn(payload, api) {
        const validation = validateSyllabusSearchInput(payload);
        if (!validation.ok) return { error: { message: validation.message } };
        const result = await studentPageRead(
          {
            action: "syllabusSearch",
            subjectId: validation.value.subjectId,
            text: validation.value.text,
          },
          api.signal,
        );
        if (result.error) return result;
        const data = normalizeSyllabusSearchResponse(result.data);
        if (!data) {
          return {
            error: {
              status: "CUSTOM_ERROR",
              message: "The syllabus search returned an invalid response.",
            },
          };
        }
        return { data };
      },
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
          const response = error.context;
          if (response && typeof response.clone === "function") {
            const responseBody = await response.clone().json().catch(() => null);
            const responseMessage = responseBody?.error || responseBody?.message;
            if (responseMessage) {
              return {
                error: {
                  status: response.status,
                  data: { error: responseMessage, message: responseMessage },
                },
              };
            }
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
            retrieval: data?.retrieval ?? data?.aiReport?.retrieval ?? null,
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

    compareQuestionPaper: builder.mutation({
      async queryFn({ reportId, file }) {
        const formData = new FormData();
        formData.append("reportId", reportId);
        formData.append("paper", file, file.name);
        const { data, error } = await invokeEdgeFunction(
          "compare-question-paper",
          { body: formData },
          { retries: 0 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error, status: data.status } };
        return { data };
      },
      invalidatesTags: [
        { type: "SearchCredits", id: "ME" },
        { type: "QuestionPaperComparisons", id: "LIST" },
      ],
    }),

    getQuestionPaperComparison: builder.mutation({
      async queryFn({ reportId }) {
        const { data, error } = await invokeEdgeFunction(
          "compare-question-paper",
          { body: { action: "get-report", reportId } },
          { retries: 0 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error, status: data.status } };
        return { data };
      },
    }),

    getMyQuestionPaperComparisons: builder.query({
      async queryFn() {
        const { data, error } = await invokeEdgeFunction(
          "compare-question-paper",
          { body: { action: "list-reports" } },
          { retries: 0 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error, status: data.status } };
        return { data: Array.isArray(data?.reports) ? data.reports : [] };
      },
      providesTags: [{ type: "QuestionPaperComparisons", id: "LIST" }],
    }),

    deleteQuestionPaperComparison: builder.mutation({
      async queryFn({ reportId }) {
        const { data, error } = await invokeEdgeFunction(
          "compare-question-paper",
          { body: { action: "delete-report", reportId } },
          { retries: 0 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error, status: data.status } };
        return { data };
      },
      invalidatesTags: [{ type: "QuestionPaperComparisons", id: "LIST" }],
    }),

    getMySearchInsights: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        await supabase.rpc("deactivate_expired_syllabus_search_reports");

        const { data, error } = await supabase
          .from("syllabus_search_report")
          .select(
            "id, subject_id, subject_name, headline, question_count, extracted_topics, extracted_keywords, ai_report, expires_at, created_at, share_token, share_expires_at",
          )
          .eq("user_id", userId)
          .eq("is_active", true)
          .or(`expires_at.gt.${new Date().toISOString()},and(share_token.not.is.null,share_expires_at.is.null)`)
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
              keptWhileShared: Boolean(row.share_token && row.share_expires_at == null),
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
          .or(`expires_at.gt.${new Date().toISOString()},and(share_token.not.is.null,share_expires_at.is.null)`)
          .maybeSingle();

        if (error) return { error };
        if (!data) return { error: { message: "Report not found or expired" } };

        return { data: normalizeSearchInsightRow(data) };
      },
      providesTags: (_result, _error, arg) => [{ type: "SearchInsights", id: arg.reportId }],
    }),

    deleteMySearchInsight: builder.mutation({
      async queryFn({ reportId }) {
        const { data, error } = await supabase.rpc("delete_my_syllabus_search_report", {
          p_report_id: reportId,
        });
        if (error) return { error };
        if (!data) return { error: { message: "Report not found or could not be removed." } };
        return { data: true };
      },
      invalidatesTags: (_result, _error, arg) => [
        { type: "SearchInsights", id: "LIST" },
        { type: "SearchInsights", id: arg.reportId },
      ],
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
      invalidatesTags: [
        { type: "SearchCredits", id: "ME" },
        { type: "MyCreditPayments", id: "LIST" },
      ],
    }),
  };
}
