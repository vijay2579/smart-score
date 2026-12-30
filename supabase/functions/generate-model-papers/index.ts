import { loadAiSettings, thinkingConfigFor } from "../_shared/ai-settings.ts";
import { resolveReportModel } from "../_shared/ai-auto.ts";
// Builds one cached "Predicted Exam Paper" per subject: the top 40
// unique repeat questions (same ranking as Top Questions), optionally
// curated by Gemini for semantic diversity. Stored in
// model_question_paper.questions_json — no VTU PDF assembly.
//
// Deploy: supabase functions deploy generate-model-papers
// Secrets:  supabase secrets set GEMINI_API_KEY=your-key-here
//           (optionally) GEMINI_MODEL=gemini-2.5-flash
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
  const chosen = resolveReportModel(ai, "modelQuestionPaper");
  GEMINI_MODEL = chosen.model;
  GEMINI_THINKING_LEVEL = chosen.thinkingLevel;
  console.log(`[ai-settings] modelQuestionPaper: ${chosen.mode} -> ${GEMINI_MODEL}`);
};
const PAPER_NUMBERS = [1];
const GENERATING_STALE_MS = 3 * 60 * 1000;
const TOP_QUESTIONS_LIMIT = 40;
const CANDIDATE_POOL_LIMIT = 60;
const MIN_COMPLETED_PAPERS = 5;
const MODEL_TIMEOUT_MS = 45_000;
const MAX_MODEL_RESPONSE_BYTES = 64 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function databaseError(context, error) {
  console.error(context, String(error?.message ?? "Database operation failed").slice(0, 500));
  return httpError(500, "Could not load or save predicted papers. Please try again.");
}

function isStale(generatedAt) {
  if (!generatedAt) return true;
  return Date.now() - new Date(generatedAt).getTime() > GENERATING_STALE_MS;
}

function normalizeQuestionText(text) {
  return String(text ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

async function fetchCachedPapers(db, subjectId) {
  const { data, error } = await db
    .from("model_question_paper")
    .select("id, paper_number, title, pdf_url, questions_json, status, generated_at")
    .eq("subject_id", subjectId);
  if (error) throw databaseError("Failed to read model-paper cache", error);

  const rows = data ?? [];
  return PAPER_NUMBERS.map((n) => rows.find((r) => r.paper_number === n) ?? null);
}

function paperHasQuestions(row) {
  const questions = row?.questions_json?.questions;
  return Array.isArray(questions) && questions.length > 0;
}

async function claimGenerationSlot(db, subjectId) {
  const placeholders = PAPER_NUMBERS.map((n) => ({
    subject_id: subjectId,
    paper_number: n,
    title: "Predicted Exam Paper",
    storage_path: "",
    pdf_url: "",
    questions_json: { version: 1, questions: [] },
    status: "generating",
    generated_at: new Date().toISOString(),
  }));
  const { error } = await db
    .from("model_question_paper")
    .upsert(placeholders, { onConflict: "subject_id,paper_number" });
  if (error) throw databaseError("Failed to claim model-paper generation slot", error);
}

async function markFailed(db, subjectId, detail = "Predicted paper generation failed. Please try again.") {
  const { error } = await db
    .from("model_question_paper")
    .update({
      status: "failed",
      questions_json: { version: 1, questions: [], failure_detail: detail.slice(0, 500) },
      generated_at: new Date().toISOString(),
    })
    .eq("subject_id", subjectId)
    .eq("status", "generating");
  if (error) console.error("Failed to record model-paper generation failure", error.message.slice(0, 500));
}

async function countCompletedPapers(db, subjectId) {
  const { data: aliases, error: aliasError } = await db
    .from("subject_alias")
    .select("id")
    .eq("subject_id", subjectId);
  if (aliasError) throw databaseError("Failed to load subject aliases", aliasError);

  const aliasIds = (aliases ?? []).map((alias) => alias.id);
  if (aliasIds.length === 0) return 0;

  const { count, error } = await db
    .from("question_paper")
    .select("id", { count: "exact", head: true })
    .in("subject_alias_id", aliasIds)
    .eq("processing_status", "completed");
  if (error) throw databaseError("Failed to count completed papers", error);

  return count ?? 0;
}

async function loadSubjectQuestions(db, subjectId) {
  const { data: subject, error: subjectError } = await db
    .from("subject")
    .select("id, canonical_name, full_name")
    .eq("id", subjectId)
    .single();
  if (subjectError || !subject) throw httpError(404, "Subject not found");

  const { data: topics, error: topicError } = await db
    .from("topic")
    .select("id, name")
    .eq("subject_id", subjectId)
    .eq("is_active", true);
  if (topicError) throw databaseError("Failed to load topics", topicError);

  const topicById = new Map((topics ?? []).map((topic) => [topic.id, topic.name]));
  const topicIds = [...topicById.keys()];
  if (topicIds.length === 0) {
    return { subject, rankedQuestions: [], uniqueCandidates: [], totalQuestionCount: 0 };
  }

  const { data: questions, error: questionError } = await db
    .from("question")
    .select(
      "id, question_text, content, marks, occurrence_count, ai_importance_score, topic_id, difficulty, question_type",
    )
    .in("topic_id", topicIds)
    .eq("is_active", true)
    .order("occurrence_count", { ascending: false })
    .order("ai_importance_score", { ascending: false });
  if (questionError) throw databaseError("Failed to load model-paper candidates", questionError);

  const rankedQuestions = (questions ?? [])
    .slice()
    .sort((a, b) => {
      const occurrenceDiff = (b.occurrence_count ?? 0) - (a.occurrence_count ?? 0);
      if (occurrenceDiff !== 0) return occurrenceDiff;
      return (b.ai_importance_score ?? 0) - (a.ai_importance_score ?? 0);
    })
    .map((question) => ({
      ...question,
      topic_name: topicById.get(question.topic_id) ?? "",
    }));

  const seenText = new Set();
  const uniqueCandidates = [];
  for (const question of rankedQuestions) {
    const key = normalizeQuestionText(question.question_text);
    if (!key || seenText.has(key)) continue;
    seenText.add(key);
    uniqueCandidates.push(question);
    if (uniqueCandidates.length >= CANDIDATE_POOL_LIMIT) break;
  }

  return {
    subject,
    rankedQuestions,
    uniqueCandidates,
    totalQuestionCount: rankedQuestions.length,
  };
}

function serializeQuestion(question, rank) {
  return {
    id: question.id,
    rank,
    question_text: question.question_text ?? "",
    content: question.content ?? null,
    marks: question.marks ?? null,
    occurrence_count: question.occurrence_count ?? 0,
    topic_name: question.topic_name ?? "",
    difficulty: question.difficulty ?? null,
    question_type: question.question_type ?? null,
  };
}

const CURATION_SCHEMA = {
  type: "OBJECT",
  properties: {
    questionIds: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["questionIds"],
};

function buildCurationPrompt(subjectName, candidates) {
  const lines = candidates
    .map(
      (q, index) =>
        `${index + 1}. id=${q.id} · ${q.occurrence_count ?? 0}× · [${q.topic_name}] ${String(q.question_text ?? "").slice(0, 220)}`,
    )
    .join("\n");

  return `You are curating a predicted exam question list for "${subjectName}".

Below are candidate questions from Smart Score's Top Questions ranking (already de-duplicated by exact wording). Pick exactly ${TOP_QUESTIONS_LIMIT} question IDs for the final list.

Rules:
1. Every selected ID must appear in the candidate list — do not invent IDs.
2. No two selected questions may cover the same concept or be paraphrases of each other.
3. Prefer higher repeat counts (the × number) when choosing between similar options.
4. Spread selections across different topics/modules when possible.
5. Return exactly ${TOP_QUESTIONS_LIMIT} IDs unless fewer than ${TOP_QUESTIONS_LIMIT} candidates exist.

Candidates:
${lines}

Respond ONLY with JSON matching the schema: { "questionIds": ["uuid", ...] }`;
}

async function callGemini(apiKey, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const requestBody = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
		...thinkingConfigFor(GEMINI_MODEL, GEMINI_THINKING_LEVEL),
        temperature: 0.2,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema: CURATION_SCHEMA,
      },
  });

  let responseData: Uint8Array | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: requestBody,
        signal: controller.signal,
      });
      if (!res.body) throw new Error("Model response has no body");
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_MODEL_RESPONSE_BYTES) {
            await reader.cancel();
            throw httpError(502, "Gemini returned an oversized question selection");
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      responseData = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        responseData.set(chunk, offset);
        offset += chunk.byteLength;
      }
      if (!res.ok) {
        console.error("Gemini question curation failed", res.status, size);
        if (attempt === 0 && [429, 500, 502, 503, 504].includes(res.status)) continue;
        throw httpError(res.status === 429 ? 429 : 502, "Gemini could not curate the question selection");
      }
      break;
    } catch (error) {
      if (error?.status) throw error;
      if (controller.signal.aborted) throw httpError(504, "Gemini question curation timed out");
      if (attempt === 1) throw httpError(502, "Gemini could not curate the question selection");
    } finally {
      clearTimeout(timeout);
    }
  }
  if (!responseData) throw httpError(502, "Gemini could not curate the question selection");

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(responseData));
  } catch {
    throw httpError(502, "Gemini returned malformed JSON");
  }
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw httpError(502, "Gemini returned no content");

  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw httpError(502, "Gemini returned malformed JSON");
  }
  if (!Array.isArray(result?.questionIds) || result.questionIds.length > CANDIDATE_POOL_LIMIT
    || !result.questionIds.every((id) => typeof id === "string" && id.length <= 64)) {
    throw httpError(502, "Gemini returned malformed question IDs");
  }
  return result;
}

function selectQuestionsDeterministic(candidates, limit = TOP_QUESTIONS_LIMIT) {
  return candidates.slice(0, limit);
}

function mergeCuratedSelection(candidates, requestedIds) {
  const byId = new Map(candidates.map((question) => [String(question.id), question]));
  const picked = [];
  const seenText = new Set();

  for (const rawId of requestedIds ?? []) {
    const question = byId.get(String(rawId));
    if (!question) continue;
    const key = normalizeQuestionText(question.question_text);
    if (!key || seenText.has(key)) continue;
    seenText.add(key);
    picked.push(question);
    if (picked.length >= TOP_QUESTIONS_LIMIT) break;
  }

  for (const question of candidates) {
    if (picked.length >= TOP_QUESTIONS_LIMIT) break;
    const key = normalizeQuestionText(question.question_text);
    if (!key || seenText.has(key)) continue;
    seenText.add(key);
    picked.push(question);
  }

  return picked;
}

async function buildPredictedQuestionList(geminiKey, context) {
  const { subject, uniqueCandidates } = context;
  if (uniqueCandidates.length === 0) return [];

  if (uniqueCandidates.length <= TOP_QUESTIONS_LIMIT) {
    return selectQuestionsDeterministic(uniqueCandidates, TOP_QUESTIONS_LIMIT);
  }

  try {
    const aiResult = await callGemini(
      geminiKey,
      buildCurationPrompt(subject.full_name || subject.canonical_name, uniqueCandidates),
    );
    return mergeCuratedSelection(uniqueCandidates, aiResult?.questionIds);
  } catch (error) {
    console.warn("Gemini curation failed, using deterministic top list", String(error?.message ?? "Unknown error").slice(0, 500));
    return selectQuestionsDeterministic(uniqueCandidates, TOP_QUESTIONS_LIMIT);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }
    if (!geminiKey) throw httpError(500, "Server misconfigured: missing GEMINI_API_KEY secret");

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");

    let subjectId;
    let forceRegenerate = false;
    try {
      ({ subjectId, forceRegenerate = false } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (typeof subjectId !== "string" || !UUID_PATTERN.test(subjectId)) throw httpError(400, "A valid subjectId is required");
    if (typeof forceRegenerate !== "boolean") throw httpError(400, "forceRegenerate must be a boolean");

    const db = createClient(supabaseUrl, serviceRoleKey);
    try { await loadAiFeatureSetting(db); } catch (err) { console.warn(`[ai-settings] defaults kept: ${(err as Error).message}`); }

    const existing = await fetchCachedPapers(db, subjectId);
    const cached = existing[0];
    if (!forceRegenerate && cached?.status === "ready" && paperHasQuestions(cached)) {
      return jsonResponse({ papers: existing.filter(Boolean) });
    }
    if (
      !forceRegenerate
      && existing.some((row) => row?.status === "generating" && !isStale(row.generated_at))
    ) {
      return jsonResponse({ status: "generating", papers: existing });
    }

    await claimGenerationSlot(db, subjectId);

    try {
      const completedPaperCount = await countCompletedPapers(db, subjectId);
      if (completedPaperCount < MIN_COMPLETED_PAPERS) {
        throw httpError(
          422,
          `Not enough past papers yet to build predictions for this subject (${completedPaperCount}/${MIN_COMPLETED_PAPERS} completed).`,
        );
      }

      const context = await loadSubjectQuestions(db, subjectId);
      if (context.uniqueCandidates.length === 0) {
        throw httpError(422, "Not enough question data yet to generate a predicted exam paper for this subject.");
      }

      const selected = await buildPredictedQuestionList(geminiKey, context);
      if (selected.length === 0) {
        throw httpError(502, "Could not build a predicted question list");
      }

      const questionsJson = {
        version: 1,
        question_count: selected.length,
        questions: selected.map((question, index) => serializeQuestion(question, index + 1)),
      };

      const finalRow = {
        subject_id: subjectId,
        paper_number: 1,
        title: "Predicted Exam Paper",
        storage_path: "",
        pdf_url: "",
        questions_json: questionsJson,
        status: "ready",
        source_question_count: context.totalQuestionCount,
        model_used: GEMINI_MODEL,
        generated_at: new Date().toISOString(),
      };

      const { error: upsertError } = await db
        .from("model_question_paper")
        .upsert(finalRow, { onConflict: "subject_id,paper_number" });
      if (upsertError) throw databaseError("Failed to save predicted paper", upsertError);

      const { error: cleanupError } = await db
        .from("model_question_paper")
        .delete()
        .eq("subject_id", subjectId)
        .gt("paper_number", 1);
      if (cleanupError) throw databaseError("Failed to remove obsolete predicted papers", cleanupError);

      return jsonResponse({ papers: [finalRow] });
    } catch (genErr) {
      const detail = genErr?.status && genErr.status < 500 && genErr.message
        ? genErr.message.slice(0, 500) : "Predicted paper generation failed. Please try again.";
      await markFailed(db, subjectId, detail);
      throw genErr;
    }
  } catch (err) {
    const status = typeof err?.status === "number" && err.status >= 400 && err.status <= 599 ? err.status : 500;
    const message = status < 500 && err?.message ? err.message : "Predicted paper generation could not be completed. Please try again.";
    console.error("generate-model-papers failed", status, String(err?.message ?? "Unexpected error").slice(0, 500));
    return jsonResponse({ error: message }, status);
  }
});
