import { loadAiSettings, thinkingConfigFor } from "../_shared/ai-settings.ts";
import { resolveReportModel } from "../_shared/ai-auto.ts";
// AI-enhanced Prediction Analysis: runs Gemini once per subject +
// scheme filter + latest paper to judge how much of the latest exam
// a student could have prepared for using only pre-exam Smart Score data.
//
// Deploy: supabase functions deploy prediction-retrospective-report
// Secrets: GEMINI_API_KEY (shared with generate-model-papers)
//          optional GEMINI_MODEL=gemini-2.5-flash
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

let GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
let GEMINI_THINKING_LEVEL = "";
const loadAiFeatureSetting = async (db: any) => {
  const ai = await loadAiSettings(db);
  const chosen = resolveReportModel(ai, "predictionReport");
  GEMINI_MODEL = chosen.model;
  GEMINI_THINKING_LEVEL = chosen.thinkingLevel;
  console.log(`[ai-settings] predictionReport: ${chosen.mode} -> ${GEMINI_MODEL}`);
};
const GENERATING_STALE_MS = 3 * 60 * 1000;

const CLASSIFY_SCHEMA = {
  type: "object",
  properties: {
    headline: {
      type: "string",
      description: "Short motivating headline for the student (max ~16 words)",
    },
    summary: {
      type: "string",
      description: "2-3 sentences explaining how much of the latest exam prior Smart Score data would have covered",
    },
    latestQuestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          questionId: { type: "string" },
          prepared: {
            type: "boolean",
            description:
              "True if a student who thoroughly practiced the prior repeat pool would be reasonably ready for this question",
          },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          reason: {
            type: "string",
            description: "One short sentence: why prepared or not (mention topic or prior question when relevant)",
          },
          matchedPriorQuestionId: {
            type: "string",
            description: "UUID of the closest prior-pool question, or empty string if none",
          },
        },
        required: ["questionId", "prepared", "confidence", "reason"],
      },
    },
    studyDepthTiers: {
      type: "array",
      description:
        "If a student mastered only the top N most-repeated prior questions, how much of the latest exam would they be ready for?",
      items: {
        type: "object",
        properties: {
          studyQuestionCount: { type: "integer", description: "Must be exactly 20, 30, or 40" },
          coveredMarks: { type: "integer" },
          coveredQuestions: { type: "integer" },
        },
        required: ["studyQuestionCount", "coveredMarks", "coveredQuestions"],
      },
    },
  },
  required: ["headline", "summary", "latestQuestions", "studyDepthTiers"],
};

function httpError(status: number, message: string) {
  const err = new Error(message);
  (err as Error & { status: number }).status = status;
  return err;
}

async function requireAuthenticatedUser(
  req: Request,
  supabaseUrl: string,
  anonKey: string,
) {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw httpError(401, "Sign in required");

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user) throw httpError(401, "Sign in required");
  return data.user;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function schemeKey(schemeIds: string[] = []) {
  return [...new Set(schemeIds.filter(Boolean))].sort().join(",") || "";
}

function isStale(generatedAt: string | null | undefined) {
  if (!generatedAt) return true;
  return Date.now() - new Date(generatedAt).getTime() > GENERATING_STALE_MS;
}

function truncate(text: string | null | undefined, max = 420) {
  const value = (text ?? "").trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

type Analysis = Record<string, unknown>;

function mergeStudyDepthFromAi(analysis: Analysis, aiReport: Record<string, unknown>) {
  const base = (analysis.study_depth_report as Record<string, unknown>) ?? {};
  const baseTiers = (base.tiers as Array<Record<string, unknown>>) ?? [];
  const baseByCount = new Map(baseTiers.map((tier) => [Number(tier.study_question_count), tier]));
  const aiTiers = aiReport.studyDepthTiers as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(aiTiers) || aiTiers.length === 0) return base;

  const totalMarks = Number(base.total_marks ?? 0);
  const totalQuestions = Number(base.total_questions ?? 0);

  return {
    ...base,
    ai_enhanced: true,
    tiers: aiTiers
      .map((tier) => {
        const studyQuestionCount = Number(tier.studyQuestionCount ?? 0);
        const coveredMarks = Number(tier.coveredMarks ?? 0);
        const coveredQuestions = Number(tier.coveredQuestions ?? 0);
        const baseTier = baseByCount.get(studyQuestionCount) ?? {};
        return {
          ...baseTier,
          study_question_count: studyQuestionCount,
          covered_marks: coveredMarks,
          covered_questions: coveredQuestions,
          marks_rate: totalMarks > 0 ? Math.round((coveredMarks / totalMarks) * 100) : 0,
          question_rate: totalQuestions > 0 ? Math.round((coveredQuestions / totalQuestions) * 100) : 0,
        };
      })
      .filter((tier) => [20, 30, 40].includes(Number(tier.study_question_count)))
      .sort((a, b) => Number(a.study_question_count) - Number(b.study_question_count)),
  };
}

function buildPreparednessFromAi(analysis: Analysis, aiReport: Record<string, unknown>) {
  const latestQuestions = (analysis.latest_exam_questions as Array<Record<string, unknown>>) ?? [];
  const aiRows = (aiReport.latestQuestions as Array<Record<string, unknown>>) ?? [];
  const aiById = new Map(aiRows.map((row) => [String(row.questionId), row]));

  let preparedMarks = 0;
  let questionHits = 0;

  const enriched = latestQuestions.map((question) => {
    const ai = aiById.get(String(question.id));
    const statsPrepared = Boolean(question.was_predicted);
    const aiPrepared = Boolean(ai?.prepared);
    const prepared = statsPrepared || aiPrepared;
    const marks = Number(question.marks ?? 0);

    if (prepared) {
      questionHits += 1;
      preparedMarks += marks;
    }

    const matchedPriorId =
      (typeof ai?.matchedPriorQuestionId === "string" && ai.matchedPriorQuestionId)
      || question.matched_prior_question_id
      || null;

    return {
      ...question,
      was_predicted: prepared,
      ai_prepared: aiPrepared,
      ai_confidence: ai?.confidence ?? null,
      ai_reason: ai?.reason ?? null,
      ai_matched_prior_question_id: matchedPriorId,
      stats_prepared: statsPrepared,
    };
  });

  const base = (analysis.preparedness as Record<string, unknown>) ?? {};
  const totalMarks = Number(base.total_marks ?? 0);
  const questionCount = Number(base.question_count ?? 0);

  return {
    ...analysis,
    ai_status: "ready",
    ai_headline: aiReport.headline ?? null,
    ai_summary: aiReport.summary ?? null,
    ai_model: GEMINI_MODEL,
    study_depth_report: mergeStudyDepthFromAi(analysis, aiReport),
    preparedness: {
      ...base,
      stats_prepared_marks: base.prepared_marks ?? 0,
      stats_marks_rate: base.marks_rate ?? 0,
      stats_question_hits: base.question_hits ?? 0,
      stats_question_rate: base.question_rate ?? 0,
      prepared_marks: preparedMarks,
      marks_rate: totalMarks > 0 ? Math.round((preparedMarks / totalMarks) * 100) : 0,
      question_hits: questionHits,
      question_rate: questionCount > 0 ? Math.round((questionHits / questionCount) * 100) : 0,
    },
    latest_exam_questions: enriched,
    predicted_questions: refreshPredictedQuestions(
      (analysis.predicted_questions as Array<Record<string, unknown>>) ?? [],
      enriched,
    ),
  };
}

function refreshPredictedQuestions(
  predictedQuestions: Array<Record<string, unknown>>,
  latestQuestions: Array<Record<string, unknown>>,
) {
  const preparedLatest = latestQuestions.filter((q) => q.was_predicted || q.ai_prepared);

  return predictedQuestions.map((question) => {
    const questionId = String(question.id);
    const appeared = preparedLatest.some((latest) => {
      if (String(latest.id) === questionId) return true;
      const matchedPrior = String(
        latest.ai_matched_prior_question_id ?? latest.matched_prior_question_id ?? "",
      );
      return matchedPrior === questionId;
    });

    return {
      ...question,
      appeared_on_latest_exam: appeared,
    };
  });
}

function buildPrompt(analysis: Analysis, subjectName: string) {
  const latestPaper = analysis.latest_paper as Record<string, unknown> | undefined;
  const examLabel = `${latestPaper?.session ?? ""} ${latestPaper?.year ?? ""}`.trim() || "latest exam";

  const predictedQuestions = (analysis.predicted_questions as Array<Record<string, unknown>>) ?? [];
  const predictedTopics = (analysis.predicted_topics as Array<Record<string, unknown>>) ?? [];
  const repeatPool = (analysis.prior_repeat_pool as Array<Record<string, unknown>>) ?? [];
  const rankedPrior = (analysis.ranked_prior_questions as Array<Record<string, unknown>>) ?? [];
  const latestQuestions = (analysis.latest_exam_questions as Array<Record<string, unknown>>) ?? [];

  const priorPool = new Map<string, Record<string, unknown>>();
  for (const question of [...predictedQuestions, ...repeatPool, ...rankedPrior]) {
    priorPool.set(String(question.id ?? question.question_id), question);
  }

  const priorLines = [...priorPool.values()]
    .map(
      (q) =>
        `- [${q.id}] (${q.marks ?? "?"} marks, ${q.prior_appearance_count ?? "?"}× before ${examLabel}, topic: ${q.topic_name ?? "Unknown"}) ${truncate(String(q.question_text ?? ""), 360)}`,
    )
    .join("\n");

  const topicLines = predictedTopics
    .map(
      (t) =>
        `- ${t.name} (${t.total_appearances ?? 0} prior appearances, ${t.question_count ?? 0} distinct questions)`,
    )
    .join("\n");

  const latestLines = latestQuestions
    .map(
      (q) =>
        `- [${q.id}] (${q.marks ?? "?"} marks, topic: ${q.topic_name ?? "Unknown"}, statsMatch=${q.was_predicted ? "yes" : "no"}) ${truncate(String(q.question_text ?? ""), 360)}`,
    )
    .join("\n");

  return `You are an expert VTU exam analyst reviewing a retrospective "what Smart Score already knew" report for the subject "${subjectName}".

Context:
- The latest exam is ${examLabel}.
- Smart Score ranked the prior intelligence using ONLY papers that existed before that sitting.
- Database matching already uses the same rules as ingestion dedup: identical question row, normalized identical wording, OR embedding cosine similarity >= 0.93 when both questions have embeddings (questions_match_for_prediction). statsMatch=yes means that 0.93-aware match already found a prior repeat.
- A question counts as "prepared" if a diligent student who practiced the prior repeat pool would reasonably be ready for it on the latest paper — including reworded numericals, same concept under the same topic, or equivalent problem types seen in prior repeats.
- ALWAYS keep statsMatch=yes questions as prepared=true. You may additionally mark statsMatch=no as prepared when a prior-pool question clearly covers the same skill (cite matchedPriorQuestionId).
- Do NOT mark prepared for entirely new topics with no supporting prior repeats, unless the underlying skill is clearly covered by a very similar prior question.
- Be fair but not overly generous: conceptually related is enough when the prior pool contains similar exercises in that topic.

Trending topics from before ${examLabel}:
${topicLines || "(none)"}

Prior repeat pool (top repeats + questions seen at least twice before ${examLabel}):
${priorLines || "(none)"}

Latest exam questions to classify (statsMatch = 0.93-aware database match already applied — never set prepared=false when statsMatch=yes):
${latestLines}

Also estimate studyDepthTiers for exactly 20, 30, and 40: if a student mastered ONLY the top N most-repeated prior questions (by repeat count), how many marks and questions on the latest exam would they be ready for? Use the same generous-but-fair prepared rules as above.

For EVERY latest exam question id listed above, decide if it was prepared.
Respond ONLY with JSON matching the required schema. Use the exact question UUIDs from the latest exam list. Include studyDepthTiers with studyQuestionCount 20, 30, and 40.`;
}

async function callGemini(apiKey: string, prompt: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
		...thinkingConfigFor(GEMINI_MODEL, GEMINI_THINKING_LEVEL),
        temperature: 0.35,
        responseMimeType: "application/json",
        responseSchema: CLASSIFY_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw httpError(502, `Gemini request failed (${res.status}): ${errText.slice(0, 500)}`);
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

async function loadSubjectName(db: ReturnType<typeof createClient>, subjectId: string) {
  const { data, error } = await db
    .from("subject")
    .select("canonical_name, full_name")
    .eq("id", subjectId)
    .maybeSingle();
  if (error) throw httpError(500, `Failed to load subject: ${error.message}`);
  return data?.full_name || data?.canonical_name || "this subject";
}

async function fetchCachedReport(
  db: ReturnType<typeof createClient>,
  subjectId: string,
  schemeKeyValue: string,
  latestPaperId: string,
) {
  const { data, error } = await db
    .from("prediction_retrospective_report")
    .select("status, stats_analysis, ai_report, model_used, generated_at, latest_paper_id")
    .eq("subject_id", subjectId)
    .eq("scheme_key", schemeKeyValue)
    .eq("latest_paper_id", latestPaperId)
    .maybeSingle();
  if (error) throw httpError(500, `Failed to read cache: ${error.message}`);
  return data;
}

async function fetchStaleReadyReport(
  db: ReturnType<typeof createClient>,
  subjectId: string,
  schemeKeyValue: string,
  currentLatestPaperId: string,
) {
  const { data, error } = await db
    .from("prediction_retrospective_report")
    .select("status, stats_analysis, ai_report, model_used, generated_at, latest_paper_id")
    .eq("subject_id", subjectId)
    .eq("scheme_key", schemeKeyValue)
    .eq("status", "ready")
    .neq("latest_paper_id", currentLatestPaperId)
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw httpError(500, `Failed to read stale report: ${error.message}`);
  return data;
}

function withStaleReportMeta(
  merged: Analysis,
  staleStats: Analysis,
  currentAnalysis: Analysis,
) {
  return {
    ...merged,
    report_stale: true,
    report_latest_paper: staleStats.latest_paper ?? null,
    current_latest_paper: currentAnalysis.latest_paper ?? null,
  };
}

async function claimGenerationSlot(
  db: ReturnType<typeof createClient>,
  subjectId: string,
  schemeKeyValue: string,
  latestPaperId: string,
  statsAnalysis: Analysis,
) {
  const { error } = await db.from("prediction_retrospective_report").upsert(
    {
      subject_id: subjectId,
      scheme_key: schemeKeyValue,
      latest_paper_id: latestPaperId,
      status: "generating",
      stats_analysis: statsAnalysis,
      ai_report: null,
      model_used: null,
      generated_at: new Date().toISOString(),
    },
    { onConflict: "subject_id,scheme_key,latest_paper_id" },
  );
  if (error) throw httpError(500, `Failed to claim generation slot: ${error.message}`);
}

async function markFailed(
  db: ReturnType<typeof createClient>,
  subjectId: string,
  schemeKeyValue: string,
  latestPaperId: string,
) {
  await db
    .from("prediction_retrospective_report")
    .update({ status: "failed", generated_at: new Date().toISOString() })
    .eq("subject_id", subjectId)
    .eq("scheme_key", schemeKeyValue)
    .eq("latest_paper_id", latestPaperId)
    .eq("status", "generating");
}

function withAiMeta(analysis: Analysis, status: string, extra: Record<string, unknown> = {}) {
  return {
    ...analysis,
    ai_status: status,
    ...extra,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) throw httpError(500, "Missing Supabase env");
    if (!geminiKey) throw httpError(500, "GEMINI_API_KEY is not configured");

    const user = await requireAuthenticatedUser(req, supabaseUrl, anonKey);

    let subjectId: string;
    let schemeIds: string[] = [];
    let mode: "stats" | "generate" = "stats";
    let forceRegenerate = false;
    try {
      ({ subjectId, schemeIds = [], mode = "stats", forceRegenerate = false } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (!subjectId) throw httpError(400, "subjectId is required");
    if (mode !== "stats" && mode !== "generate") throw httpError(400, "mode must be stats or generate");

    const db = createClient(supabaseUrl, serviceRoleKey);
    try { await loadAiFeatureSetting(db); } catch (err) { console.warn(`[ai-settings] defaults kept: ${(err as Error).message}`); }

    const { data: profile, error: profileError } = await db
      .from("app_user")
      .select("is_admin")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw httpError(500, `Profile lookup failed: ${profileError.message}`);
    const isAdmin = Boolean(profile?.is_admin);

    if (forceRegenerate && !isAdmin) {
      throw httpError(403, "Only admins can force-regenerate the current report.");
    }

    const schemeKeyValue = schemeKey(Array.isArray(schemeIds) ? schemeIds : []);

    const { data: statsAnalysis, error: rpcError } = await db.rpc("get_prediction_retrospective_analysis", {
      p_subject_id: subjectId,
      p_scheme_ids: schemeIds.length > 0 ? schemeIds : null,
    });
    if (rpcError) throw httpError(500, `Analysis RPC failed: ${rpcError.message}`);

    const analysis = (statsAnalysis ?? {}) as Analysis;
    if (!analysis.eligible) {
      if (mode === "generate") {
        throw httpError(400, "Not enough past papers for prediction analysis.");
      }
      return jsonResponse({ status: "ready", analysis });
    }

    const latestPaperId = String((analysis.latest_paper as Record<string, unknown> | undefined)?.id ?? "");
    if (!latestPaperId) throw httpError(500, "Latest paper id missing from analysis");

    const cached = await fetchCachedReport(db, subjectId, schemeKeyValue, latestPaperId);
    const skipCachedReady = mode === "generate" && forceRegenerate;

    if (!skipCachedReady && cached?.status === "ready" && cached.ai_report) {
      const merged = buildPreparednessFromAi(
        (cached.stats_analysis as Analysis) || analysis,
        cached.ai_report as Record<string, unknown>,
      );
      merged.ai_model = cached.model_used ?? GEMINI_MODEL;
      return jsonResponse({ status: "ready", analysis: merged });
    }

    if (cached?.status === "generating" && !isStale(cached.generated_at)) {
      return jsonResponse({
        status: "generating",
        analysis: withAiMeta((cached.stats_analysis as Analysis) || analysis, "generating", {
          report_generated_at: cached.generated_at,
        }),
      });
    }

    if (mode === "stats") {
      const stale = await fetchStaleReadyReport(db, subjectId, schemeKeyValue, latestPaperId);
      if (stale?.status === "ready" && stale.ai_report) {
        const staleStats = (stale.stats_analysis as Analysis) || {};
        const merged = buildPreparednessFromAi(staleStats, stale.ai_report as Record<string, unknown>);
        merged.ai_model = stale.model_used ?? GEMINI_MODEL;
        return jsonResponse({
          status: "ready",
          analysis: withStaleReportMeta(merged, staleStats, analysis),
        });
      }

      const idleStatus = cached?.status === "failed" ? "failed" : "idle";
      return jsonResponse({
        status: idleStatus,
        analysis: withAiMeta(
          analysis,
          idleStatus,
          cached?.status === "failed"
            ? { ai_error: "Previous AI report failed. Try generating again." }
            : {},
        ),
      });
    }

    await claimGenerationSlot(db, subjectId, schemeKeyValue, latestPaperId, analysis);

    try {
      const subjectName = await loadSubjectName(db, subjectId);
      const aiReport = await callGemini(geminiKey, buildPrompt(analysis, subjectName));
      const merged = buildPreparednessFromAi(analysis, aiReport);

      const { error: saveError } = await db.from("prediction_retrospective_report").upsert(
        {
          subject_id: subjectId,
          scheme_key: schemeKeyValue,
          latest_paper_id: latestPaperId,
          status: "ready",
          stats_analysis: analysis,
          ai_report: aiReport,
          model_used: GEMINI_MODEL,
          generated_at: new Date().toISOString(),
        },
        { onConflict: "subject_id,scheme_key,latest_paper_id" },
      );
      if (saveError) throw httpError(500, `Failed to save AI report: ${saveError.message}`);

      return jsonResponse({ status: "ready", analysis: merged });
    } catch (genErr) {
      await markFailed(db, subjectId, schemeKeyValue, latestPaperId);
      console.error("prediction-retrospective-report generation failed", genErr);
      return jsonResponse({
        status: "failed",
        analysis: withAiMeta(analysis, "failed", {
          ai_error: (genErr as Error)?.message ?? "AI report failed",
        }),
      });
    }
  } catch (err) {
    console.error("prediction-retrospective-report failed", err);
    return jsonResponse(
      { error: (err as Error)?.message ?? "Unexpected error" },
      (err as Error & { status?: number })?.status ?? 500,
    );
  }
});
