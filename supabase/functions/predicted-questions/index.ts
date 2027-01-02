// deno-lint-ignore-file no-explicit-any
// Serves syllabus-based Predicted Questions (40 questions per subject & scheme: 2022 vs 2025),
// Ways Asked in Past Exams (database question_appearance records), and 10-Mark VTU Answers (Gemini cached).
// Enforces independent backend paywall toggles for Questions Only (₹99, 5 free) and
// Questions + 10-Mark Answers (₹249).
//
// Deploy with --no-verify-jwt (validates optional user JWT itself so guests can view free preview).
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { loadAiSettings, thinkingConfigFor } from "../_shared/ai-settings.ts";
import { resolveReportModel } from "../_shared/ai-auto.ts";
import {
  generateSyllabusPredicted40Questions,
  guessSchemeFromCode,
  MIN_COMPLETED_PAPERS,
  resolveSubjectSyllabiByScheme,
} from "../_shared/syllabus-prediction.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERATING_STALE_MS = 3 * 60 * 1000;

function getPackQuestionGroupIds(q: any): string[] {
  const ids = Array.isArray(q?.merged_question_ids) && q.merged_question_ids.length > 0
    ? q.merged_question_ids
    : [q?.id];
  return ids.filter((id: any) => UUID_RE.test(String(id))).map(String);
}

// Order every pack (including already-cached packs) module-wise (Module 1..5,
// unassigned last) and within each module by previous exam appearances from
// high to low, then marks descending, then original rank ascending.
function sortPackQuestionsModuleWise(
  questions: any[],
  appearanceCountByQuestionId?: Map<string, number>,
) {
  return [...questions]
    .map((q: any, originalIdx: number) => {
      const groupIds = getPackQuestionGroupIds(q);
      const dbCount = appearanceCountByQuestionId
        ? groupIds.reduce((sum, id) => sum + (appearanceCountByQuestionId.get(id) ?? 0), 0)
        : 0;
      const effectiveOccurrences = Math.max(Number(q?.occurrence_count ?? 0), dbCount);
      const modNum = Number(q?.module_number ?? 0);
      return {
        q,
        originalIdx,
        originalRank: Number(q?.rank ?? originalIdx + 1),
        moduleNumber: Number.isFinite(modNum) && modNum > 0 ? modNum : 0,
        effectiveOccurrences,
        marks: Number(q?.marks ?? 0),
      };
    })
    .sort(
      (a, b) =>
        (a.moduleNumber === 0 ? 1 : 0) - (b.moduleNumber === 0 ? 1 : 0) ||
        a.moduleNumber - b.moduleNumber ||
        b.effectiveOccurrences - a.effectiveOccurrences ||
        b.marks - a.marks ||
        a.originalRank - b.originalRank ||
        a.originalIdx - b.originalIdx,
    )
    .map((entry, idx) => ({
      ...entry.q,
      rank: idx + 1,
      occurrence_count: entry.effectiveOccurrences,
    }));
}

// Select the free preview question IDs from a module-sorted pack:
// Pass 1 picks the #1 most-asked question from each module (Modules 1..5).
// Pass 2 tops up by highest occurrence count if freeQuestionsCount > module count.
function selectFreePreviewQuestionIds(sortedQuestions: any[], freeQuestionsCount: number): Set<string> {
  const freeIds = new Set<string>();
  const freeLimit = Math.max(0, Number(freeQuestionsCount ?? 5));
  if (freeLimit <= 0 || !Array.isArray(sortedQuestions) || sortedQuestions.length === 0) {
    return freeIds;
  }

  const seenModules = new Set<number>();
  for (let i = 0; i < sortedQuestions.length && freeIds.size < freeLimit; i++) {
    const q = sortedQuestions[i];
    const mod = Number(q?.module_number ?? 0);
    if (mod >= 1 && mod <= 5 && !seenModules.has(mod) && q?.id) {
      seenModules.add(mod);
      freeIds.add(String(q.id));
    }
  }

  if (freeIds.size < freeLimit) {
    const remaining = sortedQuestions
      .map((item: any, idx: number) => ({
        id: item?.id ? String(item.id) : "",
        idx,
        occ: Number(item?.occurrence_count ?? 0),
      }))
      .filter((item) => item.id && !freeIds.has(item.id))
      .sort((a, b) => b.occ - a.occ || a.idx - b.idx);
    for (const item of remaining) {
      if (freeIds.size >= freeLimit) break;
      freeIds.add(item.id);
    }
  }

  return freeIds;
}

function httpError(status: number, message: string) {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function resolveOptionalUser(db: any, req: Request): Promise<{ id: string; isAdmin: boolean } | null> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user?.id) return null;

  const { data: appUser } = await db
    .from("app_user")
    .select("is_admin")
    .eq("id", data.user.id)
    .maybeSingle();

  return { id: data.user.id, isAdmin: Boolean(appUser?.is_admin) };
}

async function countCompletedPapers(db: any, subjectId: string): Promise<number> {
  const { data: aliases, error: aliasError } = await db
    .from("subject_alias")
    .select("id")
    .eq("subject_id", subjectId);
  if (aliasError) throw httpError(500, "Failed to load subject aliases");

  const aliasIds = (aliases ?? []).map((a: any) => a.id);
  if (aliasIds.length === 0) return 0;

  const { count, error } = await db
    .from("question_paper")
    .select("id", { count: "exact", head: true })
    .in("subject_alias_id", aliasIds)
    .eq("processing_status", "completed");
  if (error) throw httpError(500, "Failed to count completed papers");
  return count ?? 0;
}

async function loadPredictedSettings(db: any) {
  const [{ data: settings }, { data: paywall }] = await Promise.all([
    db.from("predicted_questions_settings").select("*").eq("id", 1).maybeSingle(),
    db.from("paywall_settings").select("donation_qr_path").eq("id", 1).maybeSingle(),
  ]);

  const rawQrPath = settings?.qr_image_path || paywall?.donation_qr_path || null;
  const qrImageUrl = rawQrPath
    ? db.storage.from("donation-qr").getPublicUrl(rawQrPath).data.publicUrl
    : null;

  return {
    questionsOnlyPaywallEnabled: settings ? Boolean(settings.questions_only_paywall_enabled) : true,
    answersPaywallEnabled: settings ? Boolean(settings.answers_paywall_enabled) : true,
    questionsOnlyAmount: settings ? Number(settings.questions_only_amount) : 99,
    questionsWithAnswersAmount: settings ? Number(settings.questions_with_answers_amount) : 249,
    freeQuestionsCount: settings ? Number(settings.free_questions_count) : 5,
    validityDays: settings ? Number(settings.validity_days) : 180,
    currency: settings?.currency || "INR",
    qrImageUrl,
    upiId: settings?.upi_id || null,
    contactEmail: settings?.contact_email || "ashwinidn1994@gmail.com",
    contactWhatsapp: settings?.contact_whatsapp || null,
    qrInstructions:
      settings?.qr_instructions ||
      "Scan the QR code to pay via UPI, then contact us with your payment screenshot / UTR reference and account email so we can enable access.",
    refundGuaranteeMarks: settings ? Number(settings.refund_guarantee_marks ?? 110) : 110,
    refundGuaranteeTotalMarks: settings ? Number(settings.refund_guarantee_total_marks ?? 200) : 200,
    refundWindowHours: settings ? Number(settings.refund_window_hours ?? 24) : 24,
    refundGuaranteeVisible: settings ? settings.refund_guarantee_visible !== false : true,
  };
}

async function loadUserAccessForSubject(
  db: any,
  user: { id: string; isAdmin: boolean } | null,
  subjectId: string,
  settings: Awaited<ReturnType<typeof loadPredictedSettings>>,
) {
  let grantTier: "questions" | "questions_with_answers" | null = null;
  let expiresAt: string | null = null;
  let paymentMethod: string | null = null;
  let pendingQrOrder: any = null;

  if (user?.id) {
    const [{ data: grant }, { data: pendingOrder }] = await Promise.all([
      db
        .from("predicted_questions_access")
        .select("access_tier, expires_at, payment_method, status")
        .eq("user_id", user.id)
        .eq("subject_id", subjectId)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString())
        .maybeSingle(),
      db
        .from("predicted_questions_payment_order")
        .select("id, access_tier, amount_total, status, upi_reference, created_at")
        .eq("user_id", user.id)
        .eq("subject_id", subjectId)
        .eq("status", "qr_pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (grant?.access_tier === "questions" || grant?.access_tier === "questions_with_answers") {
      grantTier = grant.access_tier;
      expiresAt = grant.expires_at;
      paymentMethod = grant.payment_method;
    }
    if (pendingOrder) pendingQrOrder = pendingOrder;
  }

  const isAdmin = Boolean(user?.isAdmin);
  const hasQuestionsAccess =
    isAdmin ||
    !settings.questionsOnlyPaywallEnabled ||
    grantTier === "questions" ||
    grantTier === "questions_with_answers";

  const hasAnswersAccess =
    isAdmin ||
    !settings.answersPaywallEnabled ||
    grantTier === "questions_with_answers";

  const upgradeToAnswersAmount =
    grantTier === "questions"
      ? Math.max(0, settings.questionsWithAnswersAmount - settings.questionsOnlyAmount)
      : settings.questionsWithAnswersAmount;

  return {
    signedIn: Boolean(user?.id),
    isAdmin,
    grantTier,
    expiresAt,
    paymentMethod,
    hasQuestionsAccess,
    hasAnswersAccess,
    upgradeToAnswersAmount,
    pendingQrOrder,
  };
}

const ANSWER_10_MARKS_SCHEMA = {
  type: "object",
  properties: {
    markSplit: {
      type: "array",
      items: {
        type: "object",
        properties: {
          section: { type: "string" },
          marks: { type: "integer" },
        },
        required: ["section", "marks"],
      },
      description: "Breakdown of how the 10 marks are awarded in VTU evaluation (must total 10)",
    },
    introduction: {
      type: "string",
      description: "Clear 2-4 sentence definition / introduction worth ~2 marks",
    },
    keyPoints: {
      type: "array",
      items: {
        type: "object",
        properties: {
          heading: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["heading", "explanation"],
      },
      description: "4 to 6 structured headings with detailed technical explanation worth ~4-5 marks",
    },
    diagramOrExample: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: {
          type: "string",
          description: "Neat ASCII block diagram, step-by-step derivation, algorithm/code, or worked numerical example worth ~2-3 marks",
        },
      },
      required: ["title", "content"],
    },
    conclusion: {
      type: "string",
      description: "Concise concluding summary / applications / advantages worth ~1 mark",
    },
    examinerTips: {
      type: "array",
      items: { type: "string" },
      description: "3 concise VTU answer-sheet presentation tips to score 9-10 out of 10",
    },
  },
  required: ["markSplit", "introduction", "keyPoints", "diagramOrExample", "conclusion", "examinerTips"],
};

async function callGeminiJson(
  apiKey: string,
  model: string,
  thinkingLevel: string,
  prompt: string,
  schema: Record<string, unknown>,
  maxOutputTokens = 4096,
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        ...thinkingConfigFor(model, thinkingLevel),
        temperature: 0.25,
        maxOutputTokens,
        responseMimeType: "application/json",
        responseSchema: schema,
      },
    }),
    signal: AbortSignal.timeout(55_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw httpError(502, `Gemini request failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  const payload = await res.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw httpError(502, "Gemini returned no content");
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(502, "Gemini returned malformed JSON");
  }
}

// Two prediction engines are kept side by side for every subject so students
// can compare them. Only the keyword-extraction model differs; retrieval,
// embeddings, dedupe and the 40-question selection stay identical.
const MODEL_FAMILIES = {
  v31: { key: "v31", label: "Gemini 3.1", model: "gemini-3.1-flash-lite", thinkingLevel: "" },
  v4: { key: "v4", label: "Gemini 4", model: "gemini-4-hydrogen", thinkingLevel: "low" },
} as const;
type ModelFamilyKey = keyof typeof MODEL_FAMILIES;
const DEFAULT_MODEL_FAMILY: ModelFamilyKey = "v4";
const MODEL_FAMILY_ORDER: ModelFamilyKey[] = ["v31", "v4"];

function normalizeModelFamily(value: unknown): ModelFamilyKey {
  return value === "v4" || value === "v31" ? value : DEFAULT_MODEL_FAMILY;
}

async function loadAvailableModels(db: any, subjectId: string) {
  const { data } = await db
    .from("predicted_question_pack")
    .select("model_family, scheme_year, status, questions_json")
    .eq("subject_id", subjectId)
    .eq("status", "ready");
  const rows = Array.isArray(data) ? data : [];
  return MODEL_FAMILY_ORDER.map((key) => {
    const ready = rows.filter(
      (r: any) => normalizeModelFamily(r.model_family) === key && Array.isArray(r.questions_json) && r.questions_json.length > 0,
    );
    return {
      key,
      label: MODEL_FAMILIES[key].label,
      model: MODEL_FAMILIES[key].model,
      ready: ready.length > 0,
      questionCount: Math.max(0, ...ready.map((r: any) => r.questions_json.length)),
    };
  });
}

async function resolveOrBuildPack(
  db: any,
  geminiKey: string,
  subject: any,
  completedPaperCount: number,
  requestedSchemeYear: number | null,
  forceRegenerate: boolean,
  modelFamily: ModelFamilyKey = DEFAULT_MODEL_FAMILY,
) {
  const family = MODEL_FAMILIES[modelFamily];
  const syllabi = await resolveSubjectSyllabiByScheme(db, subject);
  const availableSchemes = syllabi.map((s) => ({
    scheme: s.scheme,
    syllabusId: s.syllabusId,
    code: s.code,
    title: s.title,
    semester: s.semester,
  }));

  let activeSyllabus = syllabi.find((s) => s.scheme === requestedSchemeYear) ?? null;
  if (!activeSyllabus && syllabi.length > 0) {
    const guessed = guessSchemeFromCode(subject.canonical_name) ?? guessSchemeFromCode(subject.full_name);
    activeSyllabus = syllabi.find((s) => s.scheme === guessed) ?? syllabi[0];
  }
  const activeSchemeYear = activeSyllabus ? activeSyllabus.scheme : 0;

  const { data: cached } = await db
    .from("predicted_question_pack")
    .select("*")
    .eq("subject_id", subject.id)
    .eq("scheme_year", activeSchemeYear)
    .eq("model_family", modelFamily)
    .maybeSingle();

  const cachedQuestions = Array.isArray(cached?.questions_json) ? cached.questions_json : [];
  if (!forceRegenerate && cached?.status === "ready" && cachedQuestions.length > 0) {
    return {
      pack: cached,
      questions: cachedQuestions,
      availableSchemes,
      activeSchemeYear,
      activeSyllabus,
    };
  }

  // Gemini 4 is the default. Until a subject's Gemini 4 pack exists, serve the
  // Gemini 3.1 pack instead (both cover the same syllabus) without generating.
  if (!cached?.questions_json?.length && modelFamily === "v4") {
    const { data: fallback } = await db
      .from("predicted_question_pack")
      .select("*")
      .eq("subject_id", subject.id)
      .eq("scheme_year", activeSchemeYear)
      .eq("model_family", "v31")
      .maybeSingle();
    const fallbackQuestions = Array.isArray(fallback?.questions_json) ? fallback.questions_json : [];
    if (fallback?.status === "ready" && fallbackQuestions.length > 0) {
      return {
        pack: { ...fallback, served_model: "v31" },
        questions: fallbackQuestions,
        availableSchemes,
        activeSchemeYear,
        activeSyllabus,
      };
    }
  }

  const isGeneratingFresh =
    !forceRegenerate &&
    cached?.status === "generating" &&
    cached?.generated_at &&
    Date.now() - new Date(cached.generated_at).getTime() < GENERATING_STALE_MS;

  if (isGeneratingFresh) {
    return {
      pack: cached,
      questions: [],
      status: "generating",
      availableSchemes,
      activeSchemeYear,
      activeSyllabus,
    };
  }

  if (!geminiKey) throw httpError(500, "Server misconfigured: missing GEMINI_API_KEY");

  const model = family.model;
  const thinkingLevel = family.thinkingLevel;

  await db.from("predicted_question_pack").upsert(
    {
      subject_id: subject.id,
      scheme_year: activeSchemeYear,
      model_family: modelFamily,
      syllabus_id: activeSyllabus?.syllabusId ?? null,
      syllabus_code: activeSyllabus?.code ?? null,
      syllabus_title: activeSyllabus?.title ?? null,
      status: "generating",
      completed_paper_count: completedPaperCount,
      generated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "subject_id,scheme_year,model_family" },
  );

  try {
    const generated = await generateSyllabusPredicted40Questions({
      db,
      geminiKey,
      model,
      thinkingLevel,
      subject,
      syllabus: activeSyllabus,
    });

    const finalRow = {
      subject_id: subject.id,
      scheme_year: activeSchemeYear,
      model_family: modelFamily,
      syllabus_id: activeSyllabus?.syllabusId ?? null,
      syllabus_code: activeSyllabus?.code ?? null,
      syllabus_title: activeSyllabus?.title ?? null,
      status: "ready",
      completed_paper_count: completedPaperCount,
      extracted_topics: generated.extractedTopics,
      extracted_keywords: generated.extractedKeywords,
      questions_json: generated.questions,
      retrieval_info: generated.retrievalInfo,
      model_used: model,
      failure_detail: null,
      generated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { error: saveErr } = await db
      .from("predicted_question_pack")
      .upsert(finalRow, { onConflict: "subject_id,scheme_year,model_family" });
    if (saveErr) throw new Error(saveErr.message);

    return {
      pack: finalRow,
      questions: generated.questions,
      availableSchemes,
      activeSchemeYear,
      activeSyllabus,
    };
  } catch (err) {
    await db
      .from("predicted_question_pack")
      .update({
        status: "failed",
        failure_detail: String((err as Error)?.message ?? "Generation failed").slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("subject_id", subject.id)
      .eq("scheme_year", activeSchemeYear)
      .eq("model_family", modelFamily);
    throw err;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) throw httpError(500, "Server misconfigured: missing Supabase env");

    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let body: any;
    try {
      body = await req.json();
    } catch {
      throw httpError(400, "Invalid JSON body");
    }

    const action = String(body?.action ?? "");
    const subjectId = typeof body?.subjectId === "string" ? body.subjectId : "";
    const requestedSchemeYear =
      body?.schemeYear === 2022 || body?.schemeYear === 2025 ? Number(body.schemeYear) : null;

    if (!UUID_RE.test(subjectId)) throw httpError(400, "A valid subjectId is required");

    const user = await resolveOptionalUser(db, req);
    const settings = await loadPredictedSettings(db);
    const access = await loadUserAccessForSubject(db, user, subjectId, settings);

    const { data: subject, error: subjectError } = await db
      .from("subject")
      .select("id, university_id, branch_id, canonical_name, full_name")
      .eq("id", subjectId)
      .maybeSingle();
    if (subjectError || !subject) throw httpError(404, "Subject not found");

    const completedPaperCount = await countCompletedPapers(db, subjectId);

    if (action === "getPack") {
      const requestedModel = normalizeModelFamily(body?.model);
      const availableModels = await loadAvailableModels(db, subjectId);

      if (completedPaperCount < MIN_COMPLETED_PAPERS) {
        return jsonResponse({
          eligible: false,
          completedPaperCount,
          minRequiredPapers: MIN_COMPLETED_PAPERS,
          subject,
          availableSchemes: [],
          activeSchemeYear: null,
          availableModels,
          requestedModel,
          questions: [],
          settings,
          access,
        });
      }

      const forceRegenerate = Boolean(body?.forceRegenerate) && Boolean(user?.isAdmin);
      const packResult = await resolveOrBuildPack(
        db,
        geminiKey,
        subject,
        completedPaperCount,
        requestedSchemeYear,
        forceRegenerate,
        requestedModel,
      );

      if (packResult.status === "generating") {
        return jsonResponse({
          eligible: true,
          status: "generating",
          completedPaperCount,
          minRequiredPapers: MIN_COMPLETED_PAPERS,
          subject,
          availableSchemes: packResult.availableSchemes,
          activeSchemeYear: packResult.activeSchemeYear,
          availableModels,
          requestedModel,
          questions: [],
          settings,
          access,
        });
      }

      const questionIds = packResult.questions.map((q: any) => q.id).filter(Boolean);
      const allRelatedQuestionIds = [
        ...new Set(
          packResult.questions.flatMap((q: any) => {
            const ids = Array.isArray(q.merged_question_ids) && q.merged_question_ids.length > 0
              ? q.merged_question_ids
              : [q.id];
            return ids.filter((id: any) => UUID_RE.test(String(id)));
          }),
        ),
      ];

      const [{ data: enrichments }, { data: appearanceRows }] = await Promise.all([
        questionIds.length
          ? db
              .from("predicted_question_enrichment")
              .select("question_id, answer_10_marks")
              .eq("subject_id", subjectId)
              .in("question_id", questionIds)
          : Promise.resolve({ data: [] }),
        allRelatedQuestionIds.length
          ? db
              .from("question_appearance")
              .select("question_id, question_text")
              .in("question_id", allRelatedQuestionIds)
          : Promise.resolve({ data: [] }),
      ]);

      const enrichById = new Map((enrichments ?? []).map((e: any) => [String(e.question_id), e]));
      const appearancesByQuestionId = new Map<string, string[]>();
      for (const row of appearanceRows ?? []) {
        const qid = String(row.question_id);
        const list = appearancesByQuestionId.get(qid) ?? [];
        list.push(String(row.question_text ?? "").trim());
        appearancesByQuestionId.set(qid, list);
      }

      const appearanceCountByQuestionId = new Map<string, number>();
      for (const [qid, list] of appearancesByQuestionId.entries()) {
        appearanceCountByQuestionId.set(qid, list.length);
      }

      const sortedPackQuestions = sortPackQuestionsModuleWise(
        packResult.questions,
        appearanceCountByQuestionId,
      );

      const freePreviewIds = selectFreePreviewQuestionIds(
        sortedPackQuestions,
        settings.freeQuestionsCount,
      );

      const projectedQuestions = sortedPackQuestions.map((q: any, idx: number) => {
        const rank = Number(q.rank ?? idx + 1);
        const isFreePreview = freePreviewIds.has(String(q.id));
        const unlocked = access.hasQuestionsAccess || isFreePreview;
        const enrich = enrichById.get(String(q.id));
        const groupIds = getPackQuestionGroupIds(q);
        const rawWordings = groupIds.flatMap((id: string) => appearancesByQuestionId.get(String(id)) ?? []);
        const distinctSet = new Set(
          rawWordings
            .map((w: string) => w.toLowerCase().replace(/\s+/g, " ").trim())
            .filter(Boolean),
        );
        const waysCount = distinctSet.size || rawWordings.length;

        if (!unlocked) {
          return {
            id: q.id,
            rank,
            module_number: q.module_number ?? null,
            topic_name: q.topic_name ?? "",
            marks: q.marks ?? 10,
            occurrence_count: Math.max(Number(q.occurrence_count ?? 0), rawWordings.length),
            locked: true,
            is_free_preview: false,
          };
        }

        return {
          ...q,
          rank,
          occurrence_count: Math.max(Number(q.occurrence_count ?? 0), rawWordings.length),
          locked: false,
          is_free_preview: isFreePreview && !access.hasQuestionsAccess,
          ways_count: waysCount,
          has_answer_cached: Boolean(enrich?.answer_10_marks),
        };
      });

      return jsonResponse({
        eligible: true,
        status: "ready",
        completedPaperCount,
        minRequiredPapers: MIN_COMPLETED_PAPERS,
        subject,
        availableSchemes: packResult.availableSchemes,
        activeSchemeYear: packResult.activeSchemeYear,
        availableModels,
        requestedModel,
        activeSyllabus: packResult.activeSyllabus
          ? {
              scheme: packResult.activeSyllabus.scheme,
              code: packResult.activeSyllabus.code,
              title: packResult.activeSyllabus.title,
            }
          : null,
        totalQuestions: projectedQuestions.length,
        questions: projectedQuestions,
        extractedTopics: packResult.pack?.extracted_topics ?? [],
        generatedAt: packResult.pack?.generated_at ?? null,
        settings,
        access,
      });
    }

    if (action === "getQuestionWays" || action === "getQuestionAnswer") {
      const questionId = typeof body?.questionId === "string" ? body.questionId : "";
      if (!UUID_RE.test(questionId)) throw httpError(400, "A valid questionId is required");

      // Locate question in cached packs (for rank check) or fall back to question table
      const { data: packs } = await db
        .from("predicted_question_pack")
        .select("scheme_year, syllabus_code, syllabus_title, questions_json")
        .eq("subject_id", subjectId)
        .eq("status", "ready");

      let matchedPackQuestion: any = null;
      let matchedIsFreePreview = false;
      let matchedSchemeYear: number | null = requestedSchemeYear;
      const orderedPacks = (packs ?? []).sort((a: any, b: any) =>
        requestedSchemeYear
          ? (a.scheme_year === requestedSchemeYear ? -1 : b.scheme_year === requestedSchemeYear ? 1 : 0)
          : 0,
      );
      for (const p of orderedPacks) {
        const list = Array.isArray(p.questions_json) ? p.questions_json : [];
        const rawMatch = list.find((item: any) => String(item.id) === questionId);
        if (rawMatch) {
          const packRelatedIds = [...new Set(list.flatMap((item: any) => getPackQuestionGroupIds(item)))];
          const packAppCounts = new Map<string, number>();
          if (packRelatedIds.length > 0) {
            const { data: packAppRows } = await db
              .from("question_appearance")
              .select("question_id")
              .in("question_id", packRelatedIds);
            for (const row of packAppRows ?? []) {
              const qid = String(row.question_id);
              packAppCounts.set(qid, (packAppCounts.get(qid) ?? 0) + 1);
            }
          }
          const sortedList = sortPackQuestionsModuleWise(list, packAppCounts);
          matchedPackQuestion =
            sortedList.find((item: any) => String(item.id) === questionId) ?? rawMatch;
          matchedIsFreePreview = selectFreePreviewQuestionIds(
            sortedList,
            settings.freeQuestionsCount,
          ).has(questionId);
          matchedSchemeYear = p.scheme_year;
          break;
        }
      }

      if (!matchedPackQuestion) {
        const { data: dbQ } = await db
          .from("question")
          .select("id, question_text, content, marks, occurrence_count, difficulty, question_type, topic:topic_id(name, unit_number)")
          .eq("id", questionId)
          .maybeSingle();
        if (!dbQ) throw httpError(404, "Question not found");
        matchedPackQuestion = {
          id: dbQ.id,
          rank: 999,
          module_number: dbQ.topic?.unit_number ?? null,
          question_text: dbQ.question_text ?? "",
          content: dbQ.content ?? null,
          marks: dbQ.marks ?? 10,
          occurrence_count: dbQ.occurrence_count ?? 0,
          topic_name: dbQ.topic?.name ?? "",
          difficulty: dbQ.difficulty ?? null,
          question_type: dbQ.question_type ?? null,
        };
      }

      const rank = Number(matchedPackQuestion.rank ?? 999);
      const isFreeQuestion = matchedIsFreePreview || rank <= settings.freeQuestionsCount;
      const canViewQuestion = access.hasQuestionsAccess || isFreeQuestion;

      if (action === "getQuestionWays") {
        if (!canViewQuestion) {
          return jsonResponse({
            locked: true,
            requiredTier: "questions",
            subject,
            schemeYear: matchedSchemeYear,
            question: {
              id: matchedPackQuestion.id,
              rank,
              module_number: matchedPackQuestion.module_number ?? null,
              topic_name: matchedPackQuestion.topic_name ?? "",
              marks: matchedPackQuestion.marks ?? 10,
              occurrence_count: matchedPackQuestion.occurrence_count ?? 0,
              locked: true,
            },
            settings,
            access,
          });
        }

        // Fetch real past exam occurrences strictly from the database (question_appearance),
        // across this question and any merged sibling question IDs — zero AI calls.
        const targetQuestionIds = [
          ...new Set(
            [
              questionId,
              ...(Array.isArray(matchedPackQuestion.merged_question_ids)
                ? matchedPackQuestion.merged_question_ids
                : []),
            ].filter((id) => UUID_RE.test(String(id))),
          ),
        ];

        const { data: appearances, error: appErr } = await db
          .from("question_appearance")
          .select(
            "id, question_id, question_paper_id, question_text, content, marks, scheme_year, question_number, similarity_score, created_at, question_paper:question_paper_id(id, year, session, exam_variant, printed_subject_code)",
          )
          .in("question_id", targetQuestionIds)
          .order("created_at", { ascending: false })
          .limit(50);

        if (appErr) throw httpError(500, "Failed to load previous exam occurrences");

        const sortedAppearances = [...(appearances ?? [])].sort((a: any, b: any) => {
          const yearDiff = Number(b.question_paper?.year ?? 0) - Number(a.question_paper?.year ?? 0);
          if (yearDiff !== 0) return yearDiff;
          const simDiff = Number(b.similarity_score ?? 0) - Number(a.similarity_score ?? 0);
          if (simDiff !== 0) return simDiff;
          return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
        });

        const seenPaperTextKeys = new Set<string>();
        const seenWordingKeys = new Set<string>();
        const pastExamWordings: any[] = [];

        for (const app of sortedAppearances) {
          const wording = String(app.question_text ?? "").trim();
          if (!wording) continue;
          const normalizedWording = wording.toLowerCase().replace(/\s+/g, " ");
          const paperId = app.question_paper?.id ?? app.question_paper_id ?? null;
          const paperTextKey = `${paperId ?? app.id}::${normalizedWording}`;
          if (seenPaperTextKeys.has(paperTextKey)) continue;
          seenPaperTextKeys.add(paperTextKey);

          const isDistinctWording = !seenWordingKeys.has(normalizedWording);
          seenWordingKeys.add(normalizedWording);

          pastExamWordings.push({
            id: app.id,
            question_id: app.question_id,
            paper_id: paperId,
            question_text: wording,
            content: app.content ?? null,
            marks: app.marks ?? matchedPackQuestion.marks ?? 10,
            scheme_year: app.scheme_year ?? null,
            question_number: app.question_number ?? null,
            similarity_score: app.similarity_score ?? null,
            exam_year: app.question_paper?.year ?? null,
            exam_session: app.question_paper?.session ?? null,
            exam_variant: app.question_paper?.exam_variant ?? null,
            printed_subject_code: app.question_paper?.printed_subject_code ?? null,
            is_distinct_wording: isDistinctWording,
          });
        }

        if (pastExamWordings.length > 0) {
          const dbWaysSnapshot = pastExamWordings.map((pw) => ({
            appearance_id: pw.id,
            paper_id: pw.paper_id,
            exam_session: pw.exam_session,
            exam_year: pw.exam_year,
            scheme_year: pw.scheme_year,
            question_number: pw.question_number,
            marks: pw.marks,
            question_text: pw.question_text,
            similarity_score: pw.similarity_score,
          }));
          await db.from("predicted_question_enrichment").upsert(
            {
              subject_id: subjectId,
              question_id: questionId,
              alternative_ways: dbWaysSnapshot,
              exam_tip: null,
              ways_model_used: "database:question_appearance",
              ways_generated_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "subject_id,question_id" },
          );
        }

        return jsonResponse({
          locked: false,
          source: "database",
          subject,
          schemeYear: matchedSchemeYear,
          question: {
            ...matchedPackQuestion,
            occurrence_count: Math.max(
              Number(matchedPackQuestion.occurrence_count ?? 0),
              pastExamWordings.length,
            ),
            ways_count: seenWordingKeys.size,
          },
          pastExamWordings,
          distinctWordingsCount: seenWordingKeys.size,
          totalAppearancesCount: pastExamWordings.length,
          settings,
          access,
        });
      }

      // action === "getQuestionAnswer"
      if (!access.hasAnswersAccess) {
        return jsonResponse({
          locked: true,
          requiredTier: "questions_with_answers",
          subject,
          schemeYear: matchedSchemeYear,
          question: canViewQuestion
            ? matchedPackQuestion
            : {
                id: matchedPackQuestion.id,
                rank,
                module_number: matchedPackQuestion.module_number ?? null,
                topic_name: matchedPackQuestion.topic_name ?? "",
                marks: 10,
                occurrence_count: matchedPackQuestion.occurrence_count ?? 0,
                locked: true,
              },
          settings,
          access,
        });
      }

      const { data: existingEnrich } = await db
        .from("predicted_question_enrichment")
        .select("*")
        .eq("subject_id", subjectId)
        .eq("question_id", questionId)
        .maybeSingle();

      let answer10Marks = existingEnrich?.answer_10_marks ?? null;

      if (!answer10Marks) {
        if (!geminiKey) throw httpError(500, "Server misconfigured: missing GEMINI_API_KEY");
        const ai = await loadAiSettings(db);
        const chosen = resolveReportModel(ai, "modelQuestionPaper");
        const model = chosen.model || "gemini-2.5-flash";
        const thinkingLevel = chosen.thinkingLevel || "";
        const subjectName = subject.full_name || subject.canonical_name;

        const prompt = `You are a senior VTU (Visvesvaraya Technological University, India) professor writing a model 10-mark exam answer for "${subjectName}".

Predicted Question (treat as a full 10-mark VTU SEE question by default):
"${matchedPackQuestion.question_text}"
Topic: "${matchedPackQuestion.topic_name || "General"}"
Scheme: ${matchedSchemeYear ? `${matchedSchemeYear} Scheme` : "VTU CBCS"}

Write a complete, well-structured, high-scoring 10-mark VTU exam answer:
- markSplit: Realistic VTU evaluation rubric whose marks add up to exactly 10 (e.g. Definition/Intro 2M, Core Explanation 4M, Diagram/Example/Derivation 3M, Summary/Applications 1M).
- introduction: Clear, precise technical definition and context (2-4 sentences).
- keyPoints: 4 to 6 clear sub-headings with thorough, technically accurate VTU-level explanations (include formulas, syntax, or steps where relevant).
- diagramOrExample: Include a neat labelled ASCII block diagram, step-by-step derivation, algorithm/program snippet, or worked numerical example that earns full diagram/example marks in VTU exams.
- conclusion: Brief summary, practical applications, or advantages/limitations.
- examinerTips: 3 short tips on presenting this answer neatly in the VTU answer booklet to score 9-10/10.

Return ONLY valid JSON matching the schema.`;

        answer10Marks = await callGeminiJson(
          geminiKey,
          model,
          thinkingLevel,
          prompt,
          ANSWER_10_MARKS_SCHEMA,
          6144,
        );

        await db.from("predicted_question_enrichment").upsert(
          {
            subject_id: subjectId,
            question_id: questionId,
            answer_10_marks: answer10Marks,
            answer_model_used: model,
            answer_generated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "subject_id,question_id" },
        );
      }

      return jsonResponse({
        locked: false,
        subject,
        schemeYear: matchedSchemeYear,
        question: matchedPackQuestion,
        answer: answer10Marks,
        settings,
        access,
      });
    }

    if (action === "unlockWithCredit") {
      if (!user) throw httpError(401, "Sign in to unlock predicted questions with a credit.");
      const { data: rpcData, error: rpcError } = await db.rpc(
        "unlock_predicted_subject_with_credit",
        {
          p_user_id: user.id,
          p_subject_id: subjectId,
          p_validity_days: settings.validityDays || 180,
        },
      );
      if (rpcError) throw httpError(500, rpcError.message);
      const outcome = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!outcome?.ok) {
        throw httpError(
          402,
          "No credits left. Upload a new question paper or pay to unlock this subject's predicted questions.",
        );
      }
      const refreshedAccess = await loadUserAccessForSubject(db, user, subjectId, settings);
      return jsonResponse({
        ok: true,
        alreadyUnlocked: Boolean(outcome.already_unlocked),
        creditsRemaining: Number(outcome.balance ?? 0),
        access: refreshedAccess,
      });
    }

    throw httpError(400, "Unsupported action");
  } catch (err) {
    const status = typeof (err as any)?.status === "number" ? (err as any).status : 500;
    const message = status < 500 && (err as Error)?.message
      ? (err as Error).message
      : "Predicted questions request could not be completed. Please try again.";
    console.error("predicted-questions failed", status, String((err as Error)?.message ?? err).slice(0, 500));
    return jsonResponse({ error: message }, status);
  }
});
