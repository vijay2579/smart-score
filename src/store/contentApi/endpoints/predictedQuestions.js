import {
  invokeAuthenticatedEdgeFunction,
  invokeEdgeFunction,
  supabase,
} from "../../../utils/supabase";

const ALLOWED_QR_TYPES = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/webp", "webp"],
]);

const EXT_TO_MIME = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
]);

function resolveQrFileMeta(file) {
  if (!file) return null;
  const rawType = String(file.type || "").toLowerCase().trim();
  if (ALLOWED_QR_TYPES.has(rawType)) {
    const ext = ALLOWED_QR_TYPES.get(rawType);
    return { ext, contentType: rawType === "image/jpg" ? "image/jpeg" : rawType };
  }
  const extMatch = String(file.name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch?.[1] || "";
  if (EXT_TO_MIME.has(ext)) {
    return { ext: ext === "jpeg" ? "jpg" : ext, contentType: EXT_TO_MIME.get(ext) };
  }
  return null;
}

function safeRandomId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // Fall back below when randomUUID is unavailable.
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function extractEdgeError(error, fallback) {
  if (!error) return fallback;
  if (error?.context && typeof error.context.json === "function") {
    try {
      const body = await error.context.json();
      if (body?.error) return body.error;
      if (body?.message) return body.message;
    } catch {
      // Ignore body parse failure and fall back to error.message.
    }
  }
  return error?.message || fallback;
}

async function invokePredictedEdge(body) {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers = session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : {};

  const { data, error } = await invokeEdgeFunction("predicted-questions", {
    body,
    headers,
  });

  if (error) {
    const message = await extractEdgeError(error, "Could not load predicted questions.");
    return { error: { status: "CUSTOM_ERROR", message } };
  }
  if (data?.error) {
    return { error: { status: "CUSTOM_ERROR", message: data.error } };
  }
  return { data };
}

function resolveQrPublicUrl(path) {
  if (!path || typeof path !== "string" || !path.trim()) return null;
  return supabase.storage.from("donation-qr").getPublicUrl(path.trim()).data.publicUrl;
}

function normalizePredictedSettings(row, fallbackDonationQrPath = null) {
  const qrPath = row?.qr_image_path || null;
  const effectivePath = qrPath || fallbackDonationQrPath || null;
  return {
    questionsOnlyPaywallEnabled: row ? Boolean(row.questions_only_paywall_enabled) : true,
    answersPaywallEnabled: row ? Boolean(row.answers_paywall_enabled) : true,
    questionsOnlyAmount: Number(row?.questions_only_amount ?? 99),
    questionsWithAnswersAmount: Number(row?.questions_with_answers_amount ?? 249),
    freeQuestionsCount: Number(row?.free_questions_count ?? 5),
    validityDays: Number(row?.validity_days ?? 180),
    currency: row?.currency || "INR",
    qrImagePath: qrPath,
    qrImageUrl: resolveQrPublicUrl(effectivePath),
    usingFallbackDonationQr: !qrPath && Boolean(fallbackDonationQrPath),
    upiId: row?.upi_id || "",
    contactEmail: row?.contact_email || "ashwinidn1994@gmail.com",
    contactWhatsapp: row?.contact_whatsapp || "",
    qrInstructions:
      row?.qr_instructions ||
      "Scan the QR code to pay via UPI, then contact us with your payment screenshot / UTR reference and account email so we can enable access.",
    refundGuaranteeMarks: Number(row?.refund_guarantee_marks ?? 110),
    refundGuaranteeTotalMarks: Number(row?.refund_guarantee_total_marks ?? 200),
    refundWindowHours: Number(row?.refund_window_hours ?? 24),
    refundGuaranteeVisible: row ? row.refund_guarantee_visible !== false : true,
    updatedAt: row?.updated_at ?? null,
  };
}

function normalizeAccess(raw) {
  if (!raw) return null;
  return {
    ...raw,
    activeTier: raw.grantTier ?? raw.activeTier ?? null,
    hasPendingQrRequest: Boolean(raw.pendingQrOrder || raw.hasPendingQrRequest),
  };
}

function normalizeQuestionItem(q, access) {
  if (!q) return null;
  return {
    id: q.id,
    rank: Number(q.rank ?? 0),
    moduleNumber: q.module_number ?? q.moduleNumber ?? null,
    moduleTitle: q.module_title ?? q.moduleTitle ?? "",
    questionText: q.question_text ?? q.questionText ?? "",
    content: q.content ?? null,
    marks: Number(q.marks ?? 10) || 10,
    occurrenceCount: Number(q.occurrence_count ?? q.occurrenceCount ?? 0),
    topicName: q.topic_name ?? q.topicName ?? "",
    difficulty: q.difficulty ?? null,
    questionType: q.question_type ?? q.questionType ?? null,
    probability: q.probability ?? null,
    reason: q.reason ?? "",
    locked: Boolean(q.locked),
    isFreePreview: Boolean(q.is_free_preview ?? q.isFreePreview),
    waysCount: Number(q.ways_count ?? q.waysCount ?? 0),
    hasAnswerCached: Boolean(q.has_answer_cached ?? q.hasAnswerCached),
    answerUnlocked: Boolean(access?.hasAnswersAccess),
  };
}

function normalizePackResponse(data) {
  if (!data) return data;
  const access = normalizeAccess(data.access);
  const questions = (Array.isArray(data.questions) ? data.questions : []).map((q) =>
    normalizeQuestionItem(q, access),
  );
  return {
    ...data,
    minCompletedPapers: Number(data.minRequiredPapers ?? data.minCompletedPapers ?? 4),
    access,
    questions,
  };
}

function normalizeWaysResponse(data) {
  if (!data) return data;
  const access = normalizeAccess(data.access);
  const rawPast = Array.isArray(data.pastExamWordings) ? data.pastExamWordings : [];
  const pastWordings = rawPast.map((pw) => ({
    id: pw.id,
    questionId: pw.question_id ?? pw.questionId ?? null,
    paperId: pw.paper_id ?? pw.paperId ?? null,
    questionText: pw.question_text ?? pw.questionText ?? "",
    content: pw.content ?? null,
    marks: pw.marks ?? 10,
    schemeYear: pw.scheme_year ?? pw.schemeYear ?? null,
    questionNumber: pw.question_number ?? pw.questionNumber ?? null,
    similarityScore: pw.similarity_score ?? pw.similarityScore ?? null,
    examYear: pw.exam_year ?? pw.examYear ?? null,
    examSession: pw.exam_session ?? pw.examSession ?? null,
    examVariant: pw.exam_variant ?? pw.examVariant ?? null,
    printedSubjectCode: pw.printed_subject_code ?? pw.printedSubjectCode ?? null,
    isDistinctWording: pw.is_distinct_wording ?? pw.isDistinctWording ?? true,
    examLabel:
      [pw.exam_session ? String(pw.exam_session).toUpperCase() : null, pw.exam_year]
        .filter(Boolean)
        .join(" ") || "Past VTU Exam",
  }));
  return {
    ...data,
    activeSchemeYear: data.schemeYear ?? data.activeSchemeYear ?? null,
    source: data.source || "database",
    access,
    question: normalizeQuestionItem(data.question, access),
    pastWordings,
    distinctWordingsCount: Number(data.distinctWordingsCount ?? pastWordings.length),
    totalAppearancesCount: Number(data.totalAppearancesCount ?? pastWordings.length),
  };
}

function normalizeAnswerResponse(data) {
  if (!data) return data;
  const access = normalizeAccess(data.access);
  return {
    ...data,
    activeSchemeYear: data.schemeYear ?? data.activeSchemeYear ?? null,
    access,
    question: normalizeQuestionItem(data.question, access),
  };
}

export function buildPredictedQuestionsEndpoints(builder) {
  return {
    getPredictedQuestionsPack: builder.query({
      async queryFn({ subjectId, schemeYear = null, model = null }) {
        if (!subjectId) {
          return { error: { status: "CUSTOM_ERROR", message: "Subject is required." } };
        }
        const body = { action: "getPack", subjectId };
        if (model === "v4" || model === "v31") body.model = model;
        if (schemeYear != null && Number.isFinite(Number(schemeYear)) && Number(schemeYear) > 0) {
          body.schemeYear = Number(schemeYear);
        }
        const res = await invokePredictedEdge(body);
        if (res.error) return res;
        return { data: normalizePackResponse(res.data) };
      },
      providesTags: (_result, _error, arg) => [
        { type: "PredictedQuestions", id: arg?.subjectId || "LIST" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
      keepUnusedDataFor: 60,
    }),

    getPredictedQuestionWays: builder.query({
      async queryFn({ subjectId, questionId, schemeYear = null }) {
        if (!subjectId || !questionId) {
          return { error: { status: "CUSTOM_ERROR", message: "Subject and question are required." } };
        }
        const body = { action: "getQuestionWays", subjectId, questionId };
        if (schemeYear != null && Number.isFinite(Number(schemeYear)) && Number(schemeYear) > 0) {
          body.schemeYear = Number(schemeYear);
        }
        const res = await invokePredictedEdge(body);
        if (res.error) return res;
        return { data: normalizeWaysResponse(res.data) };
      },
      providesTags: (_result, _error, arg) => [
        { type: "PredictedQuestions", id: arg?.subjectId || "LIST" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
      keepUnusedDataFor: 300,
    }),

    getPredictedQuestionAnswer: builder.query({
      async queryFn({ subjectId, questionId, schemeYear = null }) {
        if (!subjectId || !questionId) {
          return { error: { status: "CUSTOM_ERROR", message: "Subject and question are required." } };
        }
        const body = { action: "getQuestionAnswer", subjectId, questionId };
        if (schemeYear != null && Number.isFinite(Number(schemeYear)) && Number(schemeYear) > 0) {
          body.schemeYear = Number(schemeYear);
        }
        const res = await invokePredictedEdge(body);
        if (res.error) return res;
        return { data: normalizeAnswerResponse(res.data) };
      },
      providesTags: (_result, _error, arg) => [
        { type: "PredictedQuestions", id: arg?.subjectId || "LIST" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
      keepUnusedDataFor: 300,
    }),

    unlockPredictedQuestionsWithCredit: builder.mutation({
      async queryFn({ subjectId }) {
        const { data, error } = await invokeAuthenticatedEdgeFunction(
          "predicted-questions",
          { body: { action: "unlockWithCredit", subjectId } },
        );
        if (error) {
          const message = await extractEdgeError(error, "Could not unlock with credit.");
          return { error: { status: "CUSTOM_ERROR", message } };
        }
        if (data?.error) {
          return { error: { status: "CUSTOM_ERROR", message: data.error } };
        }
        return { data };
      },
      invalidatesTags: (_result, _error, arg) => [
        { type: "PredictedQuestions", id: arg?.subjectId || "LIST" },
        { type: "PredictedQuestions", id: "ALL" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    createPredictedPaymentOrder: builder.mutation({
      async queryFn({ subjectId, accessTier }) {
        const { data, error } = await invokeAuthenticatedEdgeFunction(
          "create-predicted-payment-order",
          {
            body: { subjectId, accessTier },
          },
        );
        if (error) {
          const message = await extractEdgeError(error, "Could not start payment checkout.");
          return { error: { status: "CUSTOM_ERROR", message } };
        }
        if (data?.error) {
          return { error: { status: "CUSTOM_ERROR", message: data.error } };
        }
        return { data };
      },
    }),

    verifyPredictedPayment: builder.mutation({
      async queryFn({ orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
        const { data, error } = await invokeAuthenticatedEdgeFunction(
          "verify-predicted-payment",
          {
            body: {
              orderId,
              razorpayOrderId,
              razorpayPaymentId,
              razorpaySignature,
            },
          },
        );
        if (error) {
          const message = await extractEdgeError(error, "Could not verify payment.");
          return { error: { status: "CUSTOM_ERROR", message } };
        }
        if (data?.error) {
          return { error: { status: "CUSTOM_ERROR", message: data.error } };
        }
        return { data };
      },
      invalidatesTags: [
        { type: "PredictedQuestions", id: "ALL" },
        { type: "AdminPredictedQuestions", id: "MANAGEMENT" },
      ],
    }),

    submitPredictedQrRequest: builder.mutation({
      async queryFn({ subjectId, accessTier, upiReference = "", studentNote = "" }) {
        const { data, error } = await supabase.rpc("submit_predicted_qr_request", {
          p_subject_id: subjectId,
          p_access_tier: accessTier,
          p_upi_reference: upiReference?.trim() || null,
          p_student_note: studentNote?.trim() || null,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "PredictedQuestions", id: "ALL" },
        { type: "AdminPredictedQuestions", id: "MANAGEMENT" },
      ],
    }),

    getPredictedQuestionsSettings: builder.query({
      async queryFn() {
        const [predRes, paywallRes] = await Promise.all([
          supabase.from("predicted_questions_settings").select("*").eq("id", 1).maybeSingle(),
          supabase.from("paywall_settings").select("donation_qr_path").eq("id", 1).maybeSingle(),
        ]);
        if (predRes.error) return { error: predRes.error };
        return {
          data: normalizePredictedSettings(
            predRes.data,
            paywallRes.data?.donation_qr_path ?? null,
          ),
        };
      },
      providesTags: [{ type: "PredictedQuestionsSettings", id: "CONFIG" }],
    }),

    savePredictedQuestionsSettings: builder.mutation({
      async queryFn(payload) {
        const { data, error } = await supabase.rpc("save_predicted_questions_settings", {
          p_questions_only_paywall_enabled: Boolean(payload.questionsOnlyPaywallEnabled),
          p_answers_paywall_enabled: Boolean(payload.answersPaywallEnabled),
          p_questions_only_amount: Number(payload.questionsOnlyAmount),
          p_questions_with_answers_amount: Number(payload.questionsWithAnswersAmount),
          p_free_questions_count: Number(payload.freeQuestionsCount),
          p_validity_days: Number(payload.validityDays),
          p_qr_image_path: payload.qrImagePath ?? null,
          p_upi_id: payload.upiId ?? null,
          p_contact_email: payload.contactEmail ?? null,
          p_contact_whatsapp: payload.contactWhatsapp ?? null,
          p_qr_instructions: payload.qrInstructions ?? null,
          p_refund_guarantee_marks: Number(payload.refundGuaranteeMarks ?? 110),
          p_refund_guarantee_total_marks: Number(payload.refundGuaranteeTotalMarks ?? 200),
          p_refund_window_hours: Number(payload.refundWindowHours ?? 24),
          p_refund_guarantee_visible: payload.refundGuaranteeVisible !== false,
        });
        if (error) return { error };
        const row = Array.isArray(data) ? data[0] : data;
        return { data: normalizePredictedSettings(row) };
      },
      invalidatesTags: [
        { type: "PredictedQuestionsSettings", id: "CONFIG" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
    }),

    savePredictedQuestionsQrCode: builder.mutation({
      async queryFn({ file, remove = false }) {
        try {
          const meta = remove ? null : resolveQrFileMeta(file);
          if (!remove && !meta) {
            return {
              error: { status: "CUSTOM_ERROR", message: "Choose a PNG, JPEG, or WebP QR-code image." },
            };
          }
          if (!remove && file.size > 5 * 1024 * 1024) {
            return {
              error: { status: "CUSTOM_ERROR", message: "The QR-code image must be 5 MB or smaller." },
            };
          }

          const { data: current, error: currentError } = await supabase
            .from("predicted_questions_settings")
            .select("qr_image_path")
            .eq("id", 1)
            .maybeSingle();
          if (currentError) {
            return {
              error: {
                status: "CUSTOM_ERROR",
                message: currentError.message || "Could not read current QR settings.",
              },
            };
          }

          const previousPath = current?.qr_image_path ?? null;
          let nextPath = null;
          if (!remove) {
            nextPath = `predicted-qr/${safeRandomId()}.${meta.ext}`;
            const { error: uploadError } = await supabase.storage
              .from("donation-qr")
              .upload(nextPath, file, {
                cacheControl: "3600",
                contentType: meta.contentType,
                upsert: false,
              });
            if (uploadError) {
              return {
                error: {
                  status: "CUSTOM_ERROR",
                  message: uploadError.message || "Could not upload QR image to storage.",
                },
              };
            }
          }

          const { error: saveError } = await supabase.rpc("save_predicted_questions_qr_path", {
            p_qr_image_path: nextPath,
          });
          if (saveError) {
            if (nextPath) {
              await supabase.storage.from("donation-qr").remove([nextPath]);
            }
            return {
              error: {
                status: "CUSTOM_ERROR",
                message: saveError.message || "Could not save QR image path.",
              },
            };
          }

          if (previousPath && previousPath !== nextPath) {
            await supabase.storage.from("donation-qr").remove([previousPath]);
          }

          return {
            data: {
              qrImagePath: nextPath,
              qrImageUrl: resolveQrPublicUrl(nextPath),
            },
          };
        } catch (err) {
          return {
            error: {
              status: "CUSTOM_ERROR",
              message: err?.message || "Unexpected error while uploading QR code.",
            },
          };
        }
      },
      invalidatesTags: [
        { type: "PredictedQuestionsSettings", id: "CONFIG" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
    }),

    getAdminPredictedQuestionsManagement: builder.query({
      async queryFn(limit = 50) {
        const { data, error } = await supabase.rpc("admin_list_predicted_questions_management", {
          p_limit: Number(limit) || 50,
        });
        if (error) return { error };
        return {
          data: {
            orders: Array.isArray(data?.orders) ? data.orders : [],
            grants: Array.isArray(data?.grants) ? data.grants : [],
          },
        };
      },
      providesTags: [{ type: "AdminPredictedQuestions", id: "MANAGEMENT" }],
    }),

    searchAdminStudentsForPredictedAccess: builder.query({
      async queryFn({ query = "", limit = 15 } = {}) {
        const { data, error } = await supabase.rpc("admin_search_students_for_predicted_access", {
          p_query: query,
          p_limit: Number(limit) || 15,
        });
        if (error) return { error };
        return { data: Array.isArray(data) ? data : [] };
      },
    }),

    adminGrantPredictedQuestionsAccess: builder.mutation({
      async queryFn({
        userId,
        subjectId,
        accessTier,
        paymentMethod = "qr_manual",
        validityDays = null,
        note = null,
      }) {
        const { data, error } = await supabase.rpc("admin_grant_predicted_questions_access", {
          p_user_id: userId,
          p_subject_id: subjectId,
          p_access_tier: accessTier,
          p_payment_method: paymentMethod,
          p_validity_days: validityDays ? Number(validityDays) : null,
          p_note: note?.trim() || null,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "AdminPredictedQuestions", id: "MANAGEMENT" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
    }),

    adminRevokePredictedQuestionsAccess: builder.mutation({
      async queryFn({ userId, subjectId }) {
        const { error } = await supabase.rpc("admin_revoke_predicted_questions_access", {
          p_user_id: userId,
          p_subject_id: subjectId,
        });
        if (error) return { error };
        return { data: { userId, subjectId } };
      },
      invalidatesTags: [
        { type: "AdminPredictedQuestions", id: "MANAGEMENT" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
    }),

    adminReviewPredictedQrOrder: builder.mutation({
      async queryFn({ orderId, action, accessTier = null, note = null }) {
        const { data, error } = await supabase.rpc("admin_review_predicted_qr_order", {
          p_order_id: orderId,
          p_action: action,
          p_access_tier: accessTier || null,
          p_note: note?.trim() || null,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "AdminPredictedQuestions", id: "MANAGEMENT" },
        { type: "PredictedQuestions", id: "ALL" },
      ],
    }),
  };
}
