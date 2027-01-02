import { invokeEdgeFunction, supabase } from "../../../utils/supabase";
import {
  normalizeSearchInsightListRow,
  normalizeSearchInsightRow,
  normalizeSyllabusQuestion,
} from "../normalizers";
import { studentPageRead } from "../../../utils/studentPageRead";
import {
  isUuid,
  normalizeSyllabusSearchResponse,
  validateSyllabusSearchInput,
} from "../../../lib/syllabusReportAccess";

const PERSONAL_REPORT_PAGE_SIZE = 100;

function isPersonalReportDetailPayload(raw) {
  return Boolean(
    raw &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      isUuid(raw.id) &&
      Array.isArray(raw.questions) &&
      typeof raw.preview_locked === "boolean" &&
      typeof raw.total_questions === "number" &&
      typeof raw.returned_questions === "number" &&
      typeof raw.preview_limit === "number" &&
      typeof raw.max_questions === "number" &&
      typeof raw.payments_enabled === "boolean" &&
      typeof raw.subscription_required === "boolean"
  );
}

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
        const hasSavedReport = Boolean(data?.reportId ?? data?.report_id);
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
            // A persisted report must carry server-authorized lock metadata;
            // missing metadata fails closed.  Early/no-match responses have no
            // report ID and remain unlocked because there is no saved payload.
            previewLocked: hasSavedReport
              ? typeof data?.previewLocked === "boolean"
                ? data.previewLocked
                : true
              : Boolean(data?.previewLocked),
            totalQuestions: Number(data?.totalQuestions ?? data?.total_questions ?? rawQuestions.length) || 0,
            returnedQuestions: Number(data?.returnedQuestions ?? data?.returned_questions ?? rawQuestions.length) || 0,
            previewLimit: Number(data?.previewLimit ?? data?.preview_limit ?? 6) || 6,
            maxQuestions: Number(data?.maxQuestions ?? data?.max_questions ?? 40) || 40,
            paymentsEnabled:
              typeof data?.paymentsEnabled === "boolean"
                ? data.paymentsEnabled
                : typeof data?.payments_enabled === "boolean"
                  ? data.payments_enabled
                  : null,
            subscriptionRequired: hasSavedReport
              ? typeof (data?.subscriptionRequired ?? data?.subscription_required) === "boolean"
                ? (data.subscriptionRequired ?? data.subscription_required)
                : true
              : Boolean(data?.subscriptionRequired ?? data?.subscription_required),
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

        const rows = [];
        for (let offset = 0; ; offset += PERSONAL_REPORT_PAGE_SIZE) {
          const { data, error } = await supabase.rpc("get_my_syllabus_search_reports", {
            p_limit: PERSONAL_REPORT_PAGE_SIZE,
            p_offset: offset,
          });
          if (error) return { error };
          const page = Array.isArray(data) ? data : [];
          rows.push(...page);
          if (page.length < PERSONAL_REPORT_PAGE_SIZE) break;
        }
        return {
          data: rows
            .map(normalizeSearchInsightListRow)
            .filter(Boolean),
        };
      },
      // The user ID is a cache scope only; ownership is always auth.uid() in
      // the RPC.  The generic tag lets payment/policy changes clear all
      // account-scoped report caches without leaking rows between accounts.
      providesTags: (result, _error, userId) => [
        { type: "SearchInsights", id: "LIST" },
        { type: "SearchInsights", id: `LIST:${userId || "none"}` },
        { type: "PaywallSettings", id: "CONFIG" },
        ...Array.from(new Set((result ?? []).map((row) => row.subjectId).filter(Boolean))).map(
          (subjectId) => ({ type: "Subscription", id: subjectId }),
        ),
      ],
    }),

    getSearchInsightById: builder.query({
      async queryFn({ userId, reportId }) {
        if (!userId || !isUuid(reportId)) return { error: { message: "Report not found" } };

        const { data, error } = await supabase.rpc("get_my_syllabus_search_report", {
          p_report_id: reportId,
        });
        if (error) return { error };
        if (!data) return { error: { message: "Report not found or expired" } };
        if (!isPersonalReportDetailPayload(data)) {
          return {
            error: {
              status: "CUSTOM_ERROR",
              message: "The saved report response was invalid.",
            },
          };
        }
        const normalized = normalizeSearchInsightRow(data);
        return normalized
          ? { data: normalized }
          : {
              error: {
                status: "CUSTOM_ERROR",
                message: "The saved report response was invalid.",
              },
            };
      },
      providesTags: (result, _error, arg) => [
        { type: "SearchInsights", id: "LIST" },
        { type: "SearchInsights", id: arg.reportId },
        { type: "PaywallSettings", id: "CONFIG" },
        ...(result?.subjectId ? [{ type: "Subscription", id: result.subjectId }] : []),
      ],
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
            reportPaywallEnabled:
              typeof row?.report_paywall_enabled === "boolean"
                ? row.report_paywall_enabled
                : true,
            reportPriceAmount: Number(row?.report_price_amount ?? 49),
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
            .select("credits_per_subject, free_included_credits, report_paywall_enabled, report_price_amount")
            .eq("id", 1)
            .maybeSingle(),
        ]);
        if (packsRes.error) return { error: packsRes.error };
        if (settingsRes.error) return { error: settingsRes.error };
        return {
          data: {
            creditsPerSubject: Number(settingsRes.data?.credits_per_subject ?? 5),
            freeIncludedCredits: Number(settingsRes.data?.free_included_credits ?? 1),
            reportPaywallEnabled:
              typeof settingsRes.data?.report_paywall_enabled === "boolean"
                ? settingsRes.data.report_paywall_enabled
                : true,
            reportPriceAmount: Number(settingsRes.data?.report_price_amount ?? 49),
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
      async queryFn({
        packs,
        creditsPerSubject,
        freeIncludedCredits,
        reportPaywallEnabled = true,
        reportPriceAmount = 49,
      }) {
        const perSubject = Number(creditsPerSubject);
        const freeIncluded = Number(freeIncludedCredits);
        const reportPrice = Number(reportPriceAmount);
        if (Number.isNaN(perSubject) || perSubject < 0) {
          return { error: { message: "Credits per subject must be 0 or more." } };
        }
        if (Number.isNaN(freeIncluded) || freeIncluded < 0) {
          return { error: { message: "Free included credits must be 0 or more." } };
        }
        if (Number.isNaN(reportPrice) || reportPrice < 0) {
          return { error: { message: "Report price must be 0 or more." } };
        }

        const { error: settingsError } = await supabase.from("search_credit_settings").upsert(
          {
            id: 1,
            credits_per_subject: perSubject,
            free_included_credits: freeIncluded,
            report_paywall_enabled: Boolean(reportPaywallEnabled),
            report_price_amount: reportPrice,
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

    submitCreditUpiRequest: builder.mutation({
      async queryFn({ packId, upiReference = "", studentNote = "" }) {
        const { data, error } = await supabase.rpc("submit_credit_upi_request", {
          p_pack_id: packId,
          p_upi_reference: upiReference?.trim() || null,
          p_student_note: studentNote?.trim() || null,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "AdminCreditPayments", id: "LIST" }],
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
