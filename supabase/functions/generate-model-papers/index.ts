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

const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
const PAPER_NUMBERS = [1];
const GENERATING_STALE_MS = 3 * 60 * 1000;
const TOP_QUESTIONS_LIMIT = 40;
const CANDIDATE_POOL_LIMIT = 60;
const MIN_COMPLETED_PAPERS = 5;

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
  if (error) throw httpError(500, `Failed to read cache: ${error.message}`);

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
  if (error) throw httpError(500, `Failed to claim generation slot: ${error.message}`);
}

async function markFailed(db, subjectId) {
  await db
    .from("model_question_paper")
    .update({ status: "failed", generated_at: new Date().toISOString() })
    .eq("subject_id", subjectId)
    .eq("status", "generating");
}

async function countCompletedPapers(db, subjectId) {
  const { data: aliases, error: aliasError } = await db
    .from("subject_alias")
    .select("id")
    .eq("subject_id", subjectId);
  if (aliasError) throw httpError(500, `Failed to load subject aliases: ${aliasError.message}`);

  const aliasIds = (aliases ?? []).map((alias) => alias.id);
  if (aliasIds.length === 0) return 0;

  const { count, error } = await db
    .from("question_paper")
    .select("id", { count: "exact", head: true })
    .in("subject_alias_id", aliasIds)
    .eq("processing_status", "completed");
  if (error) throw httpError(500, `Failed to count completed papers: ${error.message}`);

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
  if (topicError) throw httpError(500, `Failed to load topics: ${topicError.message}`);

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
  if (questionError) throw httpError(500, `Failed to load questions: ${questionError.message}`);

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
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: CURATION_SCHEMA,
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
    console.warn("Gemini curation failed, using deterministic top list", error);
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
    if (!subjectId) throw httpError(400, "subjectId is required");

    const db = createClient(supabaseUrl, serviceRoleKey);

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
      if (upsertError) throw httpError(500, `Failed to save predicted paper: ${upsertError.message}`);

      await db
        .from("model_question_paper")
        .delete()
        .eq("subject_id", subjectId)
        .gt("paper_number", 1);

      return jsonResponse({ papers: [finalRow] });
    } catch (genErr) {
      await markFailed(db, subjectId);
      throw genErr;
    }
  } catch (err) {
    console.error("generate-model-papers failed", err);
    return jsonResponse({ error: err?.message ?? "Unexpected error" }, err?.status ?? 500);
  }
});
