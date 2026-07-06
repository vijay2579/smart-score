// Three-step syllabus search:
//   1. Gemini extracts topics + keywords from the student's paste
//      (open-ended — no catalog in the prompt).
//   2. Those terms are queried against our topic / keyword bank for
//      the selected subject, and matching questions are returned.
//   3. Gemini analyses the matched set and returns a student-facing report.
//   4. Report is saved to syllabus_search_report (7-day retention).
//
// Deploy: supabase functions deploy syllabus-search
// Secrets: GEMINI_API_KEY (shared with generate-model-papers)
//          optional GEMINI_MODEL=gemini-2.5-flash
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
const MAX_TEXT_CHARS = 8_000;
const MAX_EXTRACTED_TERMS = 40;
const MAX_QUESTIONS = 80;
const MIN_TERM_LEN = 3;

const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    topics: {
      type: "array",
      items: { type: "string" },
      description: "Study topics / units / chapters found in the paste",
    },
    keywords: {
      type: "array",
      items: { type: "string" },
      description: "Important concepts, terms, or techniques found in the paste",
    },
    subjectRelevant: {
      type: "boolean",
      description:
        "True if the paste is primarily about the given subject; false if it clearly belongs to a different academic subject",
    },
    detectedSubjectHint: {
      type: "string",
      description:
        "When subjectRelevant is false, the subject the paste most likely belongs to (e.g. Operating Systems)",
    },
  },
  required: ["topics", "keywords", "subjectRelevant"],
};

const PLAN_DAY_SCHEMA = {
  type: "object",
  properties: {
    day: { type: "string", description: "e.g. Today, Day 1, Day 2" },
    title: { type: "string" },
    hours: { type: "string", description: "Study hours for this day e.g. 6-8 hours" },
    blocks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          time: { type: "string", description: "e.g. 9:00-11:00 or Morning" },
          focus: { type: "string" },
        },
        required: ["time", "focus"],
      },
    },
  },
  required: ["day", "title", "hours", "blocks"],
};

const STUDY_PLAN_ENTRY_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    hours: { type: "string", description: "Total study hours across the horizon e.g. 6-8 hours" },
    summary: { type: "string", description: "1 sentence on how to use this horizon" },
    days: {
      type: "array",
      items: PLAN_DAY_SCHEMA,
    },
  },
  required: ["title", "hours", "summary", "days"],
};

const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    headline: {
      type: "string",
      description: "Short, motivating title for the student (max ~12 words)",
    },
    summary: {
      type: "string",
      description: "2–3 sentences on what this question set means for exam prep",
    },
    scoreOutlook: {
      type: "string",
      enum: ["strong", "moderate", "needs-work"],
      description: "How well the matched set covers the pasted syllabus",
    },
    priorityTopics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          topic: { type: "string" },
          reason: { type: "string" },
          focus: { type: "string", description: "Concrete next action for this topic" },
        },
        required: ["topic", "reason", "focus"],
      },
    },
    studyPlan: {
      type: "array",
      items: {
        type: "object",
        properties: {
          step: { type: "string", description: "Step number as string, e.g. 1" },
          action: { type: "string" },
        },
        required: ["step", "action"],
      },
    },
    examTips: {
      type: "array",
      items: { type: "string" },
    },
    gaps: {
      type: "array",
      items: { type: "string" },
      description: "Risks, weak spots, or syllabus areas under-represented in the bank",
    },
    timeCrunchSummary: {
      type: "string",
      description: "1-2 sentences: how to split study time across 1, 2, or 3 days with this question set",
    },
    questionPriorities: {
      type: "array",
      items: {
        type: "object",
        properties: {
          questionId: { type: "string" },
          tier: { type: "string", enum: ["high", "medium", "low"] },
          reason: { type: "string", description: "Why this tier for a time-crunched student" },
        },
        required: ["questionId", "tier", "reason"],
      },
      description: "Assign EVERY listed question id to high, medium, or low for time-crunched prep",
    },
    studyPlans: {
      type: "object",
      properties: {
        oneDay: STUDY_PLAN_ENTRY_SCHEMA,
        twoDay: STUDY_PLAN_ENTRY_SCHEMA,
        threeDay: STUDY_PLAN_ENTRY_SCHEMA,
      },
      required: ["oneDay", "twoDay", "threeDay"],
    },
    examDayStrategy: {
      type: "string",
      description: "How to attempt the paper — order, time splits, what to skip",
    },
    quickWins: {
      type: "array",
      items: { type: "string" },
      description: "Short topics or question types for fast marks with minimal prep",
    },
  },
  required: [
    "headline",
    "summary",
    "scoreOutlook",
    "priorityTopics",
    "studyPlan",
    "examTips",
    "timeCrunchSummary",
    "questionPriorities",
    "studyPlans",
    "examDayStrategy",
    "quickWins",
  ],
};

function httpError(status: number, message: string) {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** RPC may return JSONB object or a legacy array of rows. */
function parseRpcRow(data: unknown): Record<string, unknown> | null {
  let row: unknown = data;
  if (Array.isArray(data)) row = data[0];
  if (typeof row === "string") {
    try {
      row = JSON.parse(row);
    } catch {
      return null;
    }
  }
  if (row && typeof row === "object") return row as Record<string, unknown>;
  return null;
}

/** Deduct one credit via service-role RPC (reliable; does not use auth.uid()). */
// deno-lint-ignore no-explicit-any
async function consumeOneCredit(db: any, userId: string) {
  const { data, error } = await db.rpc("consume_search_credit_for", { p_user_id: userId });
  if (error) throw httpError(500, error.message);
  const consumed = parseRpcRow(data);
  if (!consumed?.ok) {
    throw httpError(402, "No search credits left. Buy more credits to continue.");
  }
  return Number(consumed.balance ?? 0);
}

function cleanTerms(candidates: unknown) {
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const raw of Array.isArray(candidates) ? candidates : []) {
    if (typeof raw !== "string") continue;
    const term = raw.trim().replace(/\s+/g, " ");
    if (term.length < MIN_TERM_LEN) continue;
    const key = normalize(term);
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= MAX_EXTRACTED_TERMS) break;
  }

  return terms;
}

// True when two labels refer to the same concept: exact match, or one
// contains the other (for "Normalization" vs "Database Normalization").
function termsOverlap(a: string, b: string) {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length < MIN_TERM_LEN || right.length < MIN_TERM_LEN) return false;
  return left.includes(right) || right.includes(left);
}

function anyTermOverlaps(needle: string, haystack: string[]) {
  return haystack.some((term) => termsOverlap(needle, term));
}

async function callGemini(
  apiKey: string,
  prompt: string,
  schema: Record<string, unknown> = EXTRACT_SCHEMA,
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: schema,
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

function buildExtractPrompt(subjectName: string, syllabusText: string) {
  return `You extract study topics and keywords from a student's pasted FULL unit description from an official syllabus for ONE subject only.

Subject (only context allowed): ${subjectName}

Student paste (expected: entire unit description from the syllabus, not just a unit title or short topic list):
"""
${syllabusText}
"""

Rules:
1. Extract concrete topics, subtopics, chapters, and module names into "topics".
2. Extract important concepts, techniques, algorithms, and terms into "keywords".
3. Prefer short, searchable phrases (2–6 words). Do not invent content that is not in the paste.
4. Stay relevant to "${subjectName}" only — ignore other subjects if mentioned.
5. Deduplicate near-identical phrases.
6. If the paste is empty of academic content, return empty arrays.
7. Set subjectRelevant to false when the paste is clearly about a different academic subject than "${subjectName}" (e.g. OS syllabus pasted while subject is DBMS). Set detectedSubjectHint to that other subject name.
8. Set subjectRelevant to true when content fits "${subjectName}" or is ambiguous but plausibly related — only use false when the mismatch is clear.
9. Do not explain — only return the JSON fields.`;
}

function buildSubjectMismatchMessage(subjectName: string, detectedHint?: string) {
  const hint = typeof detectedHint === "string" ? detectedHint.trim() : "";
  const subjectPart = hint
    ? `These topics look like they are from ${hint}, not ${subjectName}.`
    : `These topics do not appear to be from ${subjectName}.`;
  return `${subjectPart} Search credits are very expensive — please select the correct subject before searching again.`;
}

type MatchedQuestion = {
  id: string;
  question_text?: string | null;
  marks?: number | null;
  question_type?: string | null;
  occurrence_count?: number | null;
  topic_name?: string;
};

function summarizeQuestionsForAnalysis(questions: MatchedQuestion[]) {
  const marksMap = new Map<number, number>();
  const typeMap = new Map<string, number>();
  const topicMap = new Map<string, { count: number; marks: number; repeats: number }>();
  let totalMarks = 0;
  let repeatCount = 0;

  for (const q of questions) {
    const marks = Number(q.marks) || 0;
    const type = q.question_type || "unknown";
    const topic = q.topic_name?.trim() || "General";
    const occurrence = Number(q.occurrence_count) || 0;

    totalMarks += marks;
    if (occurrence > 1) repeatCount += 1;

    marksMap.set(marks, (marksMap.get(marks) || 0) + 1);
    typeMap.set(type, (typeMap.get(type) || 0) + 1);

    const entry = topicMap.get(topic) || { count: 0, marks: 0, repeats: 0 };
    entry.count += 1;
    entry.marks += marks;
    if (occurrence > 1) entry.repeats += 1;
    topicMap.set(topic, entry);
  }

  const topTopics = [...topicMap.entries()]
    .sort((a, b) => b[1].marks - a[1].marks || b[1].count - a[1].count)
    .slice(0, 8)
    .map(([name, stats]) => ({
      name,
      questions: stats.count,
      marks: stats.marks,
      repeats: stats.repeats,
    }));

  const topRepeats = [...questions]
    .filter((q) => (Number(q.occurrence_count) || 0) > 1)
    .sort(
      (a, b) =>
        (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
        (Number(b.marks) || 0) - (Number(a.marks) || 0),
    )
    .slice(0, 6)
    .map((q) => ({
      topic: q.topic_name || "General",
      marks: Number(q.marks) || 0,
      occurrence: Number(q.occurrence_count) || 0,
      preview: String(q.question_text ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
    }));

  return {
    totalQuestions: questions.length,
    totalMarks,
    repeatCount,
    repeatRate: Math.round((repeatCount / Math.max(questions.length, 1)) * 100),
    marksBreakdown: [...marksMap.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([marks, count]) => ({ marks, count })),
    typeBreakdown: [...typeMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({ type, count })),
    topTopics,
    topRepeats,
  };
}

function buildAnalysisPrompt(
  subjectName: string,
  syllabusText: string,
  extractedTopics: string[],
  extractedKeywords: string[],
  stats: ReturnType<typeof summarizeQuestionsForAnalysis>,
  questions: MatchedQuestion[],
) {
  const questionCatalog = questions.slice(0, 40).map((q, index) => ({
    index: index + 1,
    questionId: q.id,
    topic: q.topic_name || "General",
    marks: Number(q.marks) || 0,
    occurrence: Number(q.occurrence_count) || 0,
    preview: String(q.question_text ?? "").replace(/\s+/g, " ").trim().slice(0, 90),
  }));

  return `You are an exam coach for Indian university students who may have 1, 2, or 3 days before the exam. Analyse this matched past-paper set and produce a time-crunch study report with separate plans for each horizon.

Subject: ${subjectName}

Syllabus paste (truncated):
"""
${syllabusText.slice(0, 1200)}
"""

Extracted from paste:
- Topics: ${extractedTopics.slice(0, 12).join("; ") || "(none)"}
- Keywords: ${extractedKeywords.slice(0, 12).join("; ") || "(none)"}

Question bank stats:
${JSON.stringify(stats, null, 2)}

Questions to tier (use exact questionId values):
${JSON.stringify(questionCatalog, null, 2)}

Rules:
1. Write for a student with limited time — be ruthless about ROI. Offer 1-day, 2-day, and 3-day paths.
2. questionPriorities: assign EVERY questionId above to "high", "medium", or "low". High = repeats + heavy marks + syllabus-critical. Low = skippable if time runs out.
3. timeCrunchSummary: 1-2 sentences comparing when to use 1 vs 2 vs 3 days for this set.
4. studyPlans: provide oneDay (1 day, ~6-8h), twoDay (2 days, ~12-16h), and threeDay (3 days, ~18-24h). Each plan needs title, hours, summary, and days[] with day, title, hours, blocks[] (time + focus). Reference high/medium priorities in blocks.
5. priorityTopics: 3-5 topics to revise first.
6. studyPlan: 4-6 ordered steps (general prep sequence).
7. quickWins: 3-5 fast-mark opportunities (definitions, short numericals, etc.).
8. examDayStrategy: how to attempt the paper — which sections first, time per mark, what to leave blank.
9. examTips: 3-5 concise tips.
10. gaps: syllabus weak spots under-represented in the bank (if any).
11. scoreOutlook: "strong" | "moderate" | "needs-work".
12. Use only the question ids listed — do not invent ids.
13. Never paste raw questionId UUIDs in studyPlans, timeCrunchSummary, or reasons — refer to topics, marks, and question previews instead.
14. Return JSON only.`;
}

async function analyzeQuestionSet(
  apiKey: string,
  subjectName: string,
  syllabusText: string,
  extractedTopics: string[],
  extractedKeywords: string[],
  questions: MatchedQuestion[],
) {
  const stats = summarizeQuestionsForAnalysis(questions);
  const prompt = buildAnalysisPrompt(
    subjectName,
    syllabusText,
    extractedTopics,
    extractedKeywords,
    stats,
    questions,
  );
  return callGemini(apiKey, prompt, ANALYSIS_SCHEMA);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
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

    let subjectId: string | undefined;
    let text: string | undefined;
    try {
      ({ subjectId, text } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }

    if (!subjectId) throw httpError(400, "subjectId is required");
    const syllabusText = (text ?? "").trim();
    if (!syllabusText) {
      throw httpError(
        400,
        "Paste the entire unit description from your syllabus (full unit text, not just the title)",
      );
    }
    if (syllabusText.length > MAX_TEXT_CHARS) {
      throw httpError(400, `Text is too long (max ${MAX_TEXT_CHARS} characters)`);
    }

    const db = createClient(supabaseUrl, serviceRoleKey);

    // Scope every lookup to this user's university + branch + the
    // subject they selected — student app_user, or lecturer profile.
    const { data: profile, error: profileError } = await db
      .from("app_user")
      .select("id, university_id, branch_id")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profileError) throw httpError(500, profileError.message);
    if (!profile) throw httpError(403, "Profile not found");

    let universityId = profile.university_id;
    let branchId = profile.branch_id;

    const { data: lecturerRow, error: lecturerError } = await db
      .from("lecturers")
      .select("university_id, branch_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (lecturerError) throw httpError(500, lecturerError.message);

    if ((!universityId || !branchId) && lecturerRow?.university_id && lecturerRow?.branch_id) {
      universityId = lecturerRow.university_id;
      branchId = lecturerRow.branch_id;
    }

    if (!universityId || !branchId) {
      throw httpError(400, "Set your university and branch in Profile before searching");
    }

    const { data: subject, error: subjectError } = await db
      .from("subject")
      .select("id, canonical_name, full_name, university_id, branch_id")
      .eq("id", subjectId)
      .eq("university_id", universityId)
      .eq("branch_id", branchId)
      .eq("is_active", true)
      .maybeSingle();
    if (subjectError) throw httpError(500, subjectError.message);
    if (!subject) {
      throw httpError(403, "Subject is not available for your university and branch");
    }

    if (lecturerRow) {
      const { data: lecturerSubject, error: lecturerSubjectError } = await db
        .from("lecturer_subject")
        .select("subject_id")
        .eq("user_id", userData.user.id)
        .eq("subject_id", subjectId)
        .eq("is_active", true)
        .maybeSingle();
      if (lecturerSubjectError) throw httpError(500, lecturerSubjectError.message);
      if (!lecturerSubject) {
        throw httpError(403, "Subject is not in your lecturer specializations");
      }
    }

    // Credits: grant free included amount via RPC, then trust balance on
    // user_search_credit (RPC shape mismatches used to report balance 0).
    const { data: creditRows, error: creditError } = await userClient.rpc("get_my_search_credits");
    if (creditError) throw httpError(500, creditError.message);
    const creditInfo = parseRpcRow(creditRows);
    const { data: creditRow } = await db
      .from("user_search_credit")
      .select("balance")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    const creditBalance = Number(
      creditRow?.balance ?? creditInfo?.balance ?? 0,
    );
    if (!creditInfo?.is_admin && creditBalance <= 0) {
      throw httpError(402, "No search credits left. Buy more credits to continue.");
    }

    // ── Step 1: Gemini extracts topics/keywords from the paste ──
    const subjectName = subject.full_name || subject.canonical_name;
    const aiResult = await callGemini(geminiKey, buildExtractPrompt(subjectName, syllabusText));
    const extractedTopics = cleanTerms(aiResult?.topics);
    const extractedKeywords = cleanTerms(aiResult?.keywords);
    const searchTerms = [...extractedTopics, ...extractedKeywords];

    if (aiResult?.subjectRelevant === false) {
      return jsonResponse({
        subjectMismatch: true,
        extractedTopics,
        extractedKeywords,
        topics: [],
        keywords: [],
        questions: [],
        detectedSubjectHint:
          typeof aiResult?.detectedSubjectHint === "string"
            ? aiResult.detectedSubjectHint.trim()
            : null,
        message: buildSubjectMismatchMessage(
          subjectName,
          typeof aiResult?.detectedSubjectHint === "string"
            ? aiResult.detectedSubjectHint
            : undefined,
        ),
      });
    }

    if (searchTerms.length === 0) {
      const creditsRemaining = await consumeOneCredit(db, userData.user.id);
      return jsonResponse({
        extractedTopics: [],
        extractedKeywords: [],
        topics: [],
        keywords: [],
        questions: [],
        creditsRemaining,
        message: "Gemini couldn't find any topics or keywords in that text.",
      });
    }

    // ── Step 2: Query ONLY this subject's bank ──
    const { data: topics, error: topicError } = await db
      .from("topic")
      .select("id, name, subject_id")
      .eq("subject_id", subject.id)
      .eq("is_active", true);
    if (topicError) throw httpError(500, topicError.message);

    const topicRows = topics ?? [];
    if (topicRows.length === 0) {
      const creditsRemaining = await consumeOneCredit(db, userData.user.id);
      return jsonResponse({
        extractedTopics,
        extractedKeywords,
        topics: [],
        keywords: [],
        questions: [],
        creditsRemaining,
        message: "No topics are indexed for this subject yet.",
      });
    }

    const matchedTopicRows = topicRows.filter((topic) => anyTermOverlaps(topic.name, searchTerms));
    const matchedTopicNames = matchedTopicRows.map((t) => t.name);
    const matchedTopicIds = matchedTopicRows.map((t) => t.id);
    const topicIds = topicRows.map((t) => t.id);
    const topicNameById = new Map(topicRows.map((t) => [t.id, t.name]));

    const { data: questions, error: questionError } = await db
      .from("question")
      .select(
        "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id, university_id",
      )
      .in("topic_id", topicIds)
      .eq("university_id", universityId)
      .eq("is_active", true)
      .order("occurrence_count", { ascending: false })
      .limit(800);
    if (questionError) throw httpError(500, questionError.message);

    const matchedKeywordSet = new Set<string>();
    const topicIdSet = new Set(matchedTopicIds);

    const matchedQuestions = (questions ?? [])
      .filter((q) => {
        if (topicIdSet.has(q.topic_id)) return true;

        const questionKeywords = (q.keywords ?? []).map((k: string) => String(k));
        for (const term of searchTerms) {
          if (anyTermOverlaps(term, questionKeywords)) {
            for (const keyword of questionKeywords) {
              if (termsOverlap(term, keyword)) matchedKeywordSet.add(keyword.trim());
            }
            return true;
          }
        }

        // Also allow a hit on concept / question text for extracted terms.
        const concept = q.concept ? String(q.concept) : "";
        const questionText = q.question_text ? String(q.question_text) : "";
        return searchTerms.some(
          (term) =>
            (concept && termsOverlap(term, concept)) ||
            (questionText && normalize(questionText).includes(normalize(term))),
        );
      })
      .slice(0, MAX_QUESTIONS)
      .map((q) => ({
        ...q,
        topic_name: topicNameById.get(q.topic_id) ?? "",
      }));

    // Collect keywords that actually appeared on matched questions.
    for (const q of matchedQuestions) {
      for (const keyword of q.keywords ?? []) {
        const value = String(keyword).trim();
        if (value && anyTermOverlaps(value, searchTerms)) matchedKeywordSet.add(value);
      }
    }

    const matchedKeywords = Array.from(matchedKeywordSet);

    const creditsRemaining = await consumeOneCredit(db, userData.user.id);

    if (matchedQuestions.length === 0) {
      return jsonResponse({
        extractedTopics,
        extractedKeywords,
        topics: matchedTopicNames,
        keywords: matchedKeywords,
        questions: [],
        creditsRemaining,
        message: "Extracted topics/keywords, but none matched questions in our bank for this subject.",
      });
    }

    // ── Step 3: Gemini analyses the matched set ──
    let aiReport: Record<string, unknown> | null = null;
    try {
      aiReport = await analyzeQuestionSet(
        geminiKey,
        subjectName,
        syllabusText,
        extractedTopics,
        extractedKeywords,
        matchedQuestions,
      );
    } catch (analysisErr) {
      console.error("syllabus-search analysis step failed", analysisErr);
    }

    // ── Step 4: Persist report (available to user for 7 days) ──
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const headline =
      typeof aiReport?.headline === "string" ? aiReport.headline : null;

    let reportId: string | null = null;
    try {
      const { data: savedReport, error: saveError } = await db
        .from("syllabus_search_report")
        .insert({
          user_id: userData.user.id,
          subject_id: subject.id,
          subject_name: subjectName,
          syllabus_text: syllabusText,
          extracted_topics: extractedTopics,
          extracted_keywords: extractedKeywords,
          question_count: matchedQuestions.length,
          questions: matchedQuestions,
          ai_report: aiReport,
          headline,
          model_used: GEMINI_MODEL,
          expires_at: expiresAt,
          is_active: true,
        })
        .select("id")
        .single();

      if (saveError) {
        console.error("syllabus-search report save failed", saveError);
      } else {
        reportId = savedReport?.id ?? null;
      }
    } catch (saveErr) {
      console.error("syllabus-search report save failed", saveErr);
    }

    return jsonResponse({
      extractedTopics,
      extractedKeywords,
      topics: matchedTopicNames,
      keywords: matchedKeywords,
      questions: matchedQuestions,
      aiReport,
      reportId,
      expiresAt,
      creditsRemaining,
      model: GEMINI_MODEL,
    });
  } catch (err) {
    console.error("syllabus-search failed", err);
    const status = (err as { status?: number })?.status ?? 500;
    const message = (err as Error)?.message ?? "Unexpected error";
    return jsonResponse({ error: message }, status);
  }
});
