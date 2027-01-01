// deno-lint-ignore-file no-explicit-any
// Serves syllabus-based Predicted Questions (40 questions per subject & scheme: 2022 vs 2025),
// Multiple Ways Asked (Gemini + past paper wordings), and 10-Mark VTU Answers (Gemini cached).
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

const WAYS_SCHEMA = {
  type: "object",
  properties: {
    variations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          style: {
            type: "string",
            description: "Short exam-framing label, e.g. Direct 10-Mark Question, Compare & Contrast, Diagram + Explanation, Application / Numerical Twist, Two-Part (5+5 Marks)",
          },
          phrasing: {
            type: "string",
            description: "Exact realistic VTU exam wording of how this same question can be asked",
          },
          whatToWrite: {
            type: "string",
            description: "1-2 sentences on what VTU evaluators expect for this specific wording",
          },
        },
        required: ["style", "phrasing", "whatToWrite"],
      },
    },
    examTip: {
      type: "string",
      description: "2-3 sentence VTU exam tip on spotting this concept regardless of phrasing",
    },
  },
  required: ["variations", "examTip"],
};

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

async function resolveOrBuildPack(
  db: any,
  geminiKey: string,
  subject: any,
  completedPaperCount: number,
  requestedSchemeYear: number | null,
  forceRegenerate: boolean,
) {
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

  const ai = await loadAiSettings(db);
  const chosen = resolveReportModel(ai, "syllabusReport");
  const model = chosen.model || "gemini-2.5-flash";
  const thinkingLevel = chosen.thinkingLevel || "";

  await db.from("predicted_question_pack").upsert(
    {
      subject_id: subject.id,
      scheme_year: activeSchemeYear,
      syllabus_id: activeSyllabus?.syllabusId ?? null,
      syllabus_code: activeSyllabus?.code ?? null,
      syllabus_title: activeSyllabus?.title ?? null,
      status: "generating",
      completed_paper_count: completedPaperCount,
      generated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "subject_id,scheme_year" },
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
      .upsert(finalRow, { onConflict: "subject_id,scheme_year" });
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
      .eq("scheme_year", activeSchemeYear);
    throw err;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!supabaseUrl || !serviceRoleKey) throw httpError(500, "Server misconfigured: missing Supabase env");
    if (!geminiKey) throw httpError(500, "Server misconfigured: missing GEMINI_API_KEY");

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
      if (completedPaperCount < MIN_COMPLETED_PAPERS) {
        return jsonResponse({
          eligible: false,
          completedPaperCount,
          minRequiredPapers: MIN_COMPLETED_PAPERS,
          subject,
          availableSchemes: [],
          activeSchemeYear: null,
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
          questions: [],
          settings,
          access,
        });
      }

      const questionIds = packResult.questions.map((q: any) => q.id).filter(Boolean);
      const { data: enrichments } = questionIds.length
        ? await db
            .from("predicted_question_enrichment")
            .select("question_id, alternative_ways, answer_10_marks")
            .eq("subject_id", subjectId)
            .in("question_id", questionIds)
        : { data: [] };

      const enrichById = new Map((enrichments ?? []).map((e: any) => [String(e.question_id), e]));

      const projectedQuestions = packResult.questions.map((q: any, idx: number) => {
        const rank = Number(q.rank ?? idx + 1);
        const isFreePreview = rank <= settings.freeQuestionsCount;
        const unlocked = access.hasQuestionsAccess || isFreePreview;
        const enrich = enrichById.get(String(q.id));
        const waysCount = Array.isArray(enrich?.alternative_ways) ? enrich.alternative_ways.length : 0;

        if (!unlocked) {
          return {
            id: q.id,
            rank,
            module_number: q.module_number ?? null,
            topic_name: q.topic_name ?? "",
            marks: q.marks ?? 10,
            occurrence_count: q.occurrence_count ?? 0,
            locked: true,
            is_free_preview: false,
          };
        }

        return {
          ...q,
          rank,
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
      let matchedSchemeYear: number | null = requestedSchemeYear;
      const orderedPacks = (packs ?? []).sort((a: any, b: any) =>
        requestedSchemeYear
          ? (a.scheme_year === requestedSchemeYear ? -1 : b.scheme_year === requestedSchemeYear ? 1 : 0)
          : 0,
      );
      for (const p of orderedPacks) {
        const list = Array.isArray(p.questions_json) ? p.questions_json : [];
        const found = list.find((item: any) => String(item.id) === questionId);
        if (found) {
          matchedPackQuestion = found;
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
      const isFreeQuestion = rank <= settings.freeQuestionsCount;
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

        const [{ data: existingEnrich }, { data: appearances }] = await Promise.all([
          db
            .from("predicted_question_enrichment")
            .select("*")
            .eq("subject_id", subjectId)
            .eq("question_id", questionId)
            .maybeSingle(),
          db
            .from("question_appearance")
            .select("id, question_text, marks, scheme_year, question_number, question_paper:question_paper_id(year, session, exam_variant)")
            .eq("question_id", questionId)
            .order("created_at", { ascending: false })
            .limit(20),
        ]);

        const seenWordings = new Set<string>();
        const pastExamWordings: any[] = [];
        for (const app of appearances ?? []) {
          const wording = String(app.question_text ?? "").trim();
          const key = wording.toLowerCase().replace(/\s+/g, " ");
          if (!wording || seenWordings.has(key)) continue;
          seenWordings.add(key);
          pastExamWordings.push({
            id: app.id,
            question_text: wording,
            marks: app.marks ?? matchedPackQuestion.marks ?? 10,
            scheme_year: app.scheme_year ?? null,
            question_number: app.question_number ?? null,
            exam_year: app.question_paper?.year ?? null,
            exam_session: app.question_paper?.session ?? null,
          });
        }

        let alternativeWays = Array.isArray(existingEnrich?.alternative_ways)
          ? existingEnrich.alternative_ways
          : [];
        let examTip = existingEnrich?.exam_tip ?? "";

        if (alternativeWays.length === 0) {
          const ai = await loadAiSettings(db);
          const chosen = resolveReportModel(ai, "modelQuestionPaper");
          const model = chosen.model || "gemini-2.5-flash";
          const thinkingLevel = chosen.thinkingLevel || "";
          const subjectName = subject.full_name || subject.canonical_name;
          const pastContext = pastExamWordings.length > 0
            ? `\nPast VTU exam wordings already seen:\n${pastExamWordings.map((w, i) => `${i + 1}. ${w.question_text}`).join("\n")}`
            : "";

          const prompt = `You are a VTU (Visvesvaraya Technological University, India) exam-pattern specialist for "${subjectName}".

Given this predicted exam question (assume 10 marks by default):
Question: "${matchedPackQuestion.question_text}"
Topic: "${matchedPackQuestion.topic_name || "General"}"
Scheme: ${matchedSchemeYear ? `${matchedSchemeYear} Scheme` : "VTU CBCS"}${pastContext}

Generate 5 distinct, realistic ways a VTU question paper setter can ask this EXACT same concept in an upcoming exam:
1. Direct 10-Mark Question (standard VTU phrasing)
2. Diagram / Architecture + Explanation framing
3. Compare / Differentiate or Advantages-Limitations twist
4. Two-Part Split (e.g., 5+5 or 4+6 marks sub-question framing)
5. Application / Scenario / Derivation / Numerical framing (whichever fits this topic)

Rules:
- Keep every phrasing faithful to VTU engineering exam style.
- Do not repeat verbatim copies; make each phrasing a genuinely different angle of the same concept.
- For each variation, give a concise 1-2 sentence "whatToWrite" note telling the student how to adapt their answer.
- Provide a short, practical "examTip" on recognizing this question under any wording.
- Return JSON only.`;

          const generated = await callGeminiJson(
            geminiKey,
            model,
            thinkingLevel,
            prompt,
            WAYS_SCHEMA,
            3072,
          );
          alternativeWays = Array.isArray(generated?.variations) ? generated.variations : [];
          examTip = typeof generated?.examTip === "string" ? generated.examTip : "";

          await db.from("predicted_question_enrichment").upsert(
            {
              subject_id: subjectId,
              question_id: questionId,
              alternative_ways: alternativeWays,
              exam_tip: examTip,
              ways_model_used: model,
              ways_generated_at: new Date().toISOString(),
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
          pastExamWordings,
          alternativeWays,
          examTip,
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
