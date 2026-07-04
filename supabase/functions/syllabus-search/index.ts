// Two-step syllabus search:
//   1. Gemini extracts topics + keywords from the student's paste
//      (open-ended — no catalog in the prompt).
//   2. Those terms are queried against our topic / keyword bank for
//      the selected subject, and matching questions are returned.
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
  },
  required: ["topics", "keywords"],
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

async function callGemini(apiKey: string, prompt: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: EXTRACT_SCHEMA,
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
  return `You extract study topics and keywords from a student's pasted syllabus or notes for ONE subject only.

Subject (only context allowed): ${subjectName}

Student paste:
"""
${syllabusText}
"""

Rules:
1. Extract concrete topics, units, chapters, and module names into "topics".
2. Extract important concepts, techniques, algorithms, and terms into "keywords".
3. Prefer short, searchable phrases (2–6 words). Do not invent content that is not in the paste.
4. Stay relevant to "${subjectName}" only — ignore other subjects if mentioned.
5. Deduplicate near-identical phrases.
6. If the paste is empty of academic content, return empty arrays.
7. Do not explain — only return the JSON fields.`;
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
    if (!syllabusText) throw httpError(400, "Paste some topics or syllabus text to search");
    if (syllabusText.length > MAX_TEXT_CHARS) {
      throw httpError(400, `Text is too long (max ${MAX_TEXT_CHARS} characters)`);
    }

    const db = createClient(supabaseUrl, serviceRoleKey);

    // Scope every lookup to this student's university + branch + the
    // subject they selected — never search other subjects or orgs.
    const { data: profile, error: profileError } = await db
      .from("app_user")
      .select("id, university_id, branch_id")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profileError) throw httpError(500, profileError.message);
    if (!profile) throw httpError(403, "Profile not found");
    if (!profile.university_id || !profile.branch_id) {
      throw httpError(400, "Set your university and branch in Profile before searching");
    }

    const { data: subject, error: subjectError } = await db
      .from("subject")
      .select("id, canonical_name, full_name, university_id, branch_id")
      .eq("id", subjectId)
      .eq("university_id", profile.university_id)
      .eq("branch_id", profile.branch_id)
      .eq("is_active", true)
      .maybeSingle();
    if (subjectError) throw httpError(500, subjectError.message);
    if (!subject) {
      throw httpError(403, "Subject is not available for your university and branch");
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

    if (searchTerms.length === 0) {
      const { data: consumedRows, error: consumeError } = await userClient.rpc("consume_search_credit");
      if (consumeError) throw httpError(500, consumeError.message);
      const consumed = parseRpcRow(consumedRows);
      if (!consumed?.ok) {
        throw httpError(402, "No search credits left. Buy more credits to continue.");
      }
      return jsonResponse({
        extractedTopics: [],
        extractedKeywords: [],
        topics: [],
        keywords: [],
        questions: [],
        creditsRemaining: Number(consumed.balance ?? 0),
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
      const { data: consumedRows, error: consumeError } = await userClient.rpc("consume_search_credit");
      if (consumeError) throw httpError(500, consumeError.message);
      const consumed = parseRpcRow(consumedRows);
      if (!consumed?.ok) {
        throw httpError(402, "No search credits left. Buy more credits to continue.");
      }
      return jsonResponse({
        extractedTopics,
        extractedKeywords,
        topics: [],
        keywords: [],
        questions: [],
        creditsRemaining: Number(consumed.balance ?? 0),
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
      .eq("university_id", profile.university_id)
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

    const { data: consumedRows, error: consumeError } = await userClient.rpc("consume_search_credit");
    if (consumeError) throw httpError(500, consumeError.message);
    const consumed = parseRpcRow(consumedRows);
    if (!consumed?.ok) {
      throw httpError(402, "No search credits left. Buy more credits to continue.");
    }
    const creditsRemaining = Number(consumed.balance ?? 0);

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

    return jsonResponse({
      extractedTopics,
      extractedKeywords,
      topics: matchedTopicNames,
      keywords: matchedKeywords,
      questions: matchedQuestions,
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
