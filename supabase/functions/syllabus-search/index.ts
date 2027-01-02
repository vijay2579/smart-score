// deno-lint-ignore-file no-explicit-any
// Single-call Gemini 4 syllabus question prediction:
//   1. Gemini 4 (gemini-4-hydrogen, low thinking) extracts topics + keywords
//      from the student's pasted syllabus/units/modules and checks subject relevance.
//   2. Hybrid lexical + semantic retrieval matches questions from this subject's bank.
//   3. Union-find deduplication + 8-per-module selection (8 for 1 module, 16 for 2,
//      ..., up to 40 max), sorted module-wise with appearances high -> low.
//   4. Predicted questions are saved to syllabus_search_report (30-day retention,
//      no AI report generation call).
//
// Deploy: supabase functions deploy syllabus-search
// Secrets: GEMINI_API_KEY
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { thinkingConfigFor } from "../_shared/ai-settings.ts";
import { readGeneratedReportProjection } from "../_shared/personal-report-response.ts";
import {
  expandSyllabusEquivalents,
  hybridSyllabusRelevance,
  mergeSyllabusCandidates,
  retrieveSemanticSyllabusQuestions,
} from "../_shared/semantic-syllabus.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODEL = "gemini-4-hydrogen";
const GEMINI_THINKING_LEVEL = "low";
const MAX_TEXT_CHARS = 8_000;
const MAX_EXTRACTED_TERMS = 40;
const MAX_QUESTIONS = 40;
/** Hard cap on questions picked from any single syllabus module (unit). */
const MAX_QUESTIONS_PER_MODULE = 8;
const MAX_DEDUP_CANDIDATES = 200;
const REPORT_RETENTION_DAYS = 30;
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

const ROMAN_TO_MODULE: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
};

function detectPastedModules(syllabusText: string): { modules: Set<number>; count: number } {
  const modules = new Set<number>();
  const text = String(syllabusText ?? "");

  // Prefer line-start Module / Unit headings (e.g. "Module 1", "Module-2:", "UNIT III").
  const lineStartNumRe = /(?:^|\n)\s*(?:module|unit)\s*[-–:.]?\s*(\d{1,2})\b/gi;
  for (const match of text.matchAll(lineStartNumRe)) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 5) modules.add(n);
  }
  const lineStartRomanRe = /(?:^|\n)\s*(?:module|unit)\s*[-–:.]?\s*(I|II|III|IV|V)\b/gi;
  for (const match of text.matchAll(lineStartRomanRe)) {
    const n = ROMAN_TO_MODULE[String(match[1]).toUpperCase()];
    if (n) modules.add(n);
  }

  // Fallback to inline "Module N" / "Unit N" mentions if no line-start headings matched.
  if (modules.size === 0) {
    const inlineNumRe = /\b(?:module|unit)\s*[-–:.]?\s*([1-5])\b/gi;
    for (const match of text.matchAll(inlineNumRe)) {
      const n = Number(match[1]);
      if (n >= 1 && n <= 5) modules.add(n);
    }
    const inlineRomanRe = /\b(?:module|unit)\s*[-–:.]?\s*(I|II|III|IV|V)\b/gi;
    for (const match of text.matchAll(inlineRomanRe)) {
      const n = ROMAN_TO_MODULE[String(match[1]).toUpperCase()];
      if (n) modules.add(n);
    }
  }

  const count = modules.size > 0 ? Math.min(5, modules.size) : 1;
  return { modules, count };
}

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
async function consumeOneCredit(db: any, userId: string) {
  const { data, error } = await db.rpc("consume_search_credit_for", { p_user_id: userId });
  if (error) throw httpError(500, error.message);
  const consumed = parseRpcRow(data);
  if (!consumed?.ok) {
    throw httpError(402, "No search credits left. Buy a credit (₹49) or upload a new paper to continue.");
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
        ...thinkingConfigFor(GEMINI_MODEL, GEMINI_THINKING_LEVEL),
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: schema,
      },
    }),
    signal: AbortSignal.timeout(45_000),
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
  return `You extract study topics and keywords from a student's pasted syllabus unit(s) or module(s) for ONE subject only.

Subject (only context allowed): ${subjectName}

Student paste:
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
  return `${subjectPart} Search credits are valuable — please select the correct subject before searching again.`;
}

type MatchedQuestion = {
  id: string;
  question_text?: string | null;
  content?: unknown;
  marks?: number | null;
  question_type?: string | null;
  difficulty?: string | null;
  concept?: string | null;
  keywords?: string[] | null;
  ai_importance_score?: number | null;
  occurrence_count?: number | null;
  topic_id?: string;
  topic_name?: string;
  unit_number?: number | null;
  mergedQuestionCount?: number;
  mergedQuestionIds?: string[];
  semantic_similarity?: number;
};

const COMPARISON_INTENT_PATTERN = /\b(compare|compared|comparison|difference|differences|differentiate|distinguish|contrast|versus|vs)\b/i;
const COMPARISON_QUESTION_FILLER = new Set([
  "a", "an", "and", "are", "as", "between", "by", "compare", "compared", "comparison", "concept", "diagram",
  "difference", "differences", "differentiate", "discuss", "distinguish", "do", "draw", "explain", "for", "from",
  "give", "how", "in", "into", "is", "of", "on", "or", "outline", "show", "similarities", "system", "systems",
  "the", "to", "using", "versus", "vs", "what", "with", "write", "define", "describe", "any", "five", "following",
  "introduction", "fundamentals", "fundamental",
]);
const OPTIONAL_QUESTION_SCOPE_TERMS = new Set([
  "characteristic", "characteristics", "feature", "features", "property", "properties", "aspect", "aspects",
]);

function getCoreQuestionTerms(value: string) {
  const canonicalText = value.toLowerCase().replace(/internet\s+of\s+things/g, " iot ");
  return new Set(
    canonicalText.match(/[a-z0-9]+/g)?.map((term) => term.length > 4 && term.endsWith("s") ? term.slice(0, -1) : term)
      .filter((term) => term.length > 1 && !COMPARISON_QUESTION_FILLER.has(term) && !OPTIONAL_QUESTION_SCOPE_TERMS.has(term)) ?? [],
  );
}

function getComparisonQuestionSignature(question: MatchedQuestion) {
  const text = String(question.question_text ?? "").toLowerCase();
  if (!question.topic_id || !COMPARISON_INTENT_PATTERN.test(text)) return null;

  const terms = new Set(
    text.match(/[a-z0-9]+/g)?.filter((term) => term.length > 1 && !COMPARISON_QUESTION_FILLER.has(term)) ?? [],
  );
  return terms.size >= 2 ? { topicId: question.topic_id, terms } : null;
}

type QuestionDeduplicationSignature = {
  normalizedQuestion: string;
  topicId?: string;
  comparisonTerms: Set<string>;
  coreTerms: Set<string>;
  topicTerms: Set<string>;
  implementationFamily: string | null;
};

function getImplementationFamily(questionText: string) {
  const text = questionText.toLowerCase();
  const hasImplementationIntent = /\b(implement(?:ation)?|program|functions?|write|develop|operations?)\b/.test(text);

  if (/\bstacks?\b/.test(text) &&
    (/\barrays?\b/.test(text) || /\bfull\b/.test(text)) &&
    hasImplementationIntent &&
    /\b(push|pop|display|operations?)\b/.test(text)) {
    return "stack-array-operations";
  }

  const isTreeTerminology = /\btrees?\b/.test(text) &&
    /\b(terminolog(?:y|ies)|terms?|degree|ancestor|sibling|height|level|non[ -]?terminal|leaf|node)\b/.test(text) &&
    /\b(define|explain|describe|write|terminolog(?:y|ies)|terms?)\b/.test(text);
  if (isTreeTerminology) return "tree-terminology";

  const isPolynomialAddition = /\bpolynomials?\b/.test(text) &&
    /\b(add|addition|sum|summing|additive)\b/.test(text);
  if (isPolynomialAddition) return "polynomial-addition";

  const isCircularQueueImplementation = /\bcircular\s+queues?\b/.test(text) &&
    /\b(queues?|linear|ordinary|disadvantage|insert|delete|enqueue|dequeue|implement(?:ation)?|algorithm)\b/.test(text);
  if (isCircularQueueImplementation) return "circular-queue-implementation";

  const isSinglyLinkedList = /\bsingly\s+linked\s+lists?\b/.test(text) || /\bsll\b/.test(text);
  const hasLinkedListOperation = /\b(insert|delete|remove|concatenate|display|traverse|operations?|different\s+types)\b/.test(text);
  if (isSinglyLinkedList && hasImplementationIntent && hasLinkedListOperation) {
    return "singly-linked-list-operations";
  }

  return null;
}

function buildQuestionDeduplicationSignature(question: MatchedQuestion): QuestionDeduplicationSignature {
  const questionText = String(question.question_text ?? "");
  const comparisonSignature = getComparisonQuestionSignature(question);
  return {
    normalizedQuestion: normalize(questionText),
    topicId: question.topic_id,
    comparisonTerms: comparisonSignature?.terms ?? new Set<string>(),
    coreTerms: getCoreQuestionTerms(questionText),
    topicTerms: getCoreQuestionTerms(question.topic_name ?? ""),
    implementationFamily: getImplementationFamily(questionText),
  };
}

function shareTerms(left: Set<string>, right: Set<string>) {
  for (const term of left) {
    if (right.has(term)) return true;
  }
  return false;
}

function areComparisonQuestionVariants(
  left: QuestionDeduplicationSignature,
  right: QuestionDeduplicationSignature,
) {
  if (left.comparisonTerms.size < 2 || right.comparisonTerms.size < 2 || left.topicId !== right.topicId) return false;

  let sharedTermCount = 0;
  for (const term of left.comparisonTerms) {
    if (right.comparisonTerms.has(term)) sharedTermCount += 1;
  }
  return sharedTermCount >= 2 &&
    sharedTermCount / Math.max(left.comparisonTerms.size, right.comparisonTerms.size) >= 0.8;
}

function areCoreQuestionVariants(
  left: QuestionDeduplicationSignature,
  right: QuestionDeduplicationSignature,
) {
  if (left.coreTerms.size < 2 || right.coreTerms.size < 2) return false;

  let sharedQuestionTerms = 0;
  for (const term of left.coreTerms) {
    if (right.coreTerms.has(term)) sharedQuestionTerms += 1;
  }
  const questionOverlap = sharedQuestionTerms / Math.max(left.coreTerms.size, right.coreTerms.size);
  if (questionOverlap < 0.9) return false;

  return left.topicId === right.topicId || shareTerms(left.topicTerms, right.topicTerms);
}

function scoreQuestionRelevance(
  question: MatchedQuestion,
  searchTerms: string[],
  matchedTopicIds: Set<string>,
) {
  const topic = question.topic_name || "";
  const concept = question.concept || "";
  const keywords = Array.isArray(question.keywords) ? question.keywords : [];
  const text = String(question.question_text ?? question.content ?? "");
  let score = question.topic_id && matchedTopicIds.has(question.topic_id) ? 1 : 0;

  for (const term of searchTerms) {
    if (topic && termsOverlap(term, topic)) score += 4;
    if (concept && termsOverlap(term, concept)) score += 3;
    if (anyTermOverlaps(term, keywords)) score += 2;
    if (normalize(text).includes(normalize(term))) score += 1;
  }

  return hybridSyllabusRelevance(
    score,
    (question as MatchedQuestion & { semantic_similarity?: number }).semantic_similarity,
  );
}

function selectDistinctMatchedQuestions(
  candidates: MatchedQuestion[],
  searchTerms: string[],
  matchedTopicIds: Set<string>,
  topicModuleById: Map<string, number> = new Map(),
  questionsByModule: Map<number, MatchedQuestion[]> = new Map(),
  options: { maxQuestions?: number; allowedModules?: Set<number> } = {},
) {
  const maxQuestions = Math.max(1, Math.min(MAX_QUESTIONS, Number(options.maxQuestions ?? MAX_QUESTIONS)));
  const explicitModules = options.allowedModules && options.allowedModules.size > 0 ? options.allowedModules : null;

  if (candidates.length === 0 && questionsByModule.size === 0) return [];

  const signatures = candidates.map(buildQuestionDeduplicationSignature);
  const relevanceById = new Map(
    candidates.map((question) => [question.id, scoreQuestionRelevance(question, searchTerms, matchedTopicIds)]),
  );
  const parentById = new Map(candidates.map((question) => [question.id, question.id]));
  function findRoot(questionId: string): string {
    const parent = parentById.get(questionId);
    if (!parent || parent === questionId) return questionId;
    const root = findRoot(parent);
    parentById.set(questionId, root);
    return root;
  }

  function mergePair(leftQuestionId: string, rightQuestionId: string) {
    if (!parentById.has(leftQuestionId) || !parentById.has(rightQuestionId)) return;
    const leftRoot = findRoot(leftQuestionId);
    const rightRoot = findRoot(rightQuestionId);
    if (leftRoot !== rightRoot) parentById.set(rightRoot, leftRoot);
  }

  for (let index = 0; index < candidates.length; index += 1) {
    const signature = signatures[index];
    for (let previousIndex = 0; previousIndex < index; previousIndex += 1) {
      const previousSignature = signatures[previousIndex];
      if (
        previousSignature.normalizedQuestion === signature.normalizedQuestion ||
        (previousSignature.implementationFamily !== null &&
          previousSignature.implementationFamily === signature.implementationFamily &&
          (previousSignature.topicId === signature.topicId || shareTerms(previousSignature.topicTerms, signature.topicTerms))) ||
        areComparisonQuestionVariants(previousSignature, signature) ||
        areCoreQuestionVariants(previousSignature, signature)
      ) {
        mergePair(candidates[previousIndex].id, candidates[index].id);
      }
    }
  }

  const groups = new Map<string, MatchedQuestion[]>();
  for (const question of candidates) {
    const root = findRoot(question.id);
    const group = groups.get(root) ?? [];
    group.push(question);
    groups.set(root, group);
  }

  const rankedEntries = [...groups.values()]
    .map((group) => {
      const representative = [...group].sort((a, b) =>
        (Number(b.marks) || 0) - (Number(a.marks) || 0) ||
        (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
        (relevanceById.get(b.id) ?? 0) - (relevanceById.get(a.id) ?? 0) ||
        (Number(b.ai_importance_score) || 0) - (Number(a.ai_importance_score) || 0),
      )[0];
      const bestRelevance = Math.max(...group.map((question) => relevanceById.get(question.id) ?? 0));
      const maxOccurrences = Math.max(...group.map((question) => Number(question.occurrence_count) || 0));
      const maxImportance = Math.max(...group.map((question) => Number(question.ai_importance_score) || 0));

      return {
        question: {
          ...representative,
          occurrence_count: maxOccurrences,
          ai_importance_score: maxImportance,
          mergedQuestionCount: group.length,
          mergedQuestionIds: [...new Set(group.map((q) => q.id))],
        },
        relevance: bestRelevance,
      };
    })
    .sort((a, b) =>
      b.relevance - a.relevance ||
      (Number(b.question.marks) || 0) - (Number(a.question.marks) || 0) ||
      (Number(b.question.occurrence_count) || 0) - (Number(a.question.occurrence_count) || 0) ||
      (Number(b.question.ai_importance_score) || 0) - (Number(a.question.ai_importance_score) || 0),
    );

  // Only restrict to explicit pasted modules when those module numbers exist in this subject's topics.
  const availableTopicModules = new Set<number>(topicModuleById.values());
  const activeExplicitModules =
    explicitModules && [...explicitModules].some((m) => availableTopicModules.has(m))
      ? new Set([...explicitModules].filter((m) => availableTopicModules.has(m)))
      : null;

  const picked: { question: MatchedQuestion; module: number; relevance: number }[] = [];
  const perModule = new Map<number, number>();
  const pickedIds = new Set<string>();

  // Pass 1: Pick from explicit pasted modules first (or all modules when no explicit headers).
  for (const entry of rankedEntries) {
    if (picked.length >= maxQuestions) break;
    const mod = (entry.question.topic_id && topicModuleById.get(entry.question.topic_id)) || 0;
    if (activeExplicitModules && !activeExplicitModules.has(mod)) continue;
    const used = perModule.get(mod) ?? 0;
    if (used >= MAX_QUESTIONS_PER_MODULE) continue;
    perModule.set(mod, used + 1);
    pickedIds.add(entry.question.id);
    picked.push({
      question: { ...entry.question, unit_number: mod || null },
      module: mod,
      relevance: entry.relevance,
    });
  }

  // Pass 2: Top up ONLY the targeted modules (never unsearched modules!) so each
  // pasted module reaches up to 8 predicted questions.
  const normalizedPicked = new Set(
    picked.map((entry) => normalize(String(entry.question.question_text ?? entry.question.content ?? ""))),
  );

  let topUpModules: number[];
  if (activeExplicitModules) {
    topUpModules = [...activeExplicitModules].sort((a, b) => a - b);
  } else if (options.maxQuestions != null && maxQuestions < MAX_QUESTIONS) {
    // Untitled single-module/short paste: top up only the highest-ranked matched module.
    const primaryMod = picked.length > 0 ? picked[0].module : [...questionsByModule.keys()].sort((a, b) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b)[0];
    topUpModules = primaryMod != null ? [primaryMod] : [];
  } else {
    topUpModules = [...questionsByModule.keys()].sort((a, b) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b);
  }

  for (const mod of topUpModules) {
    const moduleQuestions = questionsByModule.get(mod) ?? [];
    let used = perModule.get(mod) ?? 0;
    if (used >= MAX_QUESTIONS_PER_MODULE) continue;
    for (const question of moduleQuestions) {
      if (used >= MAX_QUESTIONS_PER_MODULE || picked.length >= maxQuestions) break;
      if (pickedIds.has(question.id)) continue;
      const key = normalize(String(question.question_text ?? question.content ?? ""));
      if (key && normalizedPicked.has(key)) continue;
      pickedIds.add(question.id);
      if (key) normalizedPicked.add(key);
      perModule.set(mod, (used += 1));
      picked.push({
        question: { ...question, unit_number: mod || null },
        module: mod,
        relevance: 0,
      });
    }
  }

  // Module-wise ordering: modules ascend (unassigned last); inside each module
  // questions are sorted by previous exam appearances (high -> low).
  return picked
    .sort(
      (a, b) =>
        (a.module === 0 ? 1 : 0) - (b.module === 0 ? 1 : 0) ||
        a.module - b.module ||
        (Number(b.question.occurrence_count) || 0) - (Number(a.question.occurrence_count) || 0) ||
        (Number(b.question.marks) || 0) - (Number(a.question.marks) || 0) ||
        (b.relevance ?? 0) - (a.relevance ?? 0) ||
        (Number(b.question.ai_importance_score) || 0) - (Number(a.question.ai_importance_score) || 0),
    )
    .map(({ question }) => question);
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
        "Paste the unit(s) or module(s) from your syllabus",
      );
    }
    if (syllabusText.length > MAX_TEXT_CHARS) {
      throw httpError(400, `Text is too long (max ${MAX_TEXT_CHARS} characters)`);
    }

    const db = createClient(supabaseUrl, serviceRoleKey);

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

    // Accept the subject when it belongs to the student's university and
    // either sits on their branch, is linked to their branch via
    // subject_branch, or sits on a common branch (e.g. 1st-year common
    // subjects taught to every branch). The old primary-branch-only check
    // rejected all common subjects for regular-branch students.
    const { data: subjectRow, error: subjectError } = await db
      .from("subject")
      .select("id, canonical_name, full_name, university_id, branch_id")
      .eq("id", subjectId)
      .eq("university_id", profile.university_id)
      .eq("is_active", true)
      .maybeSingle();
    if (subjectError) throw httpError(500, subjectError.message);
    let subject = subjectRow;
    if (subject && subject.branch_id !== profile.branch_id) {
      const [{ data: branchLink }, { data: subjectBranchRow }] = await Promise.all([
        db
          .from("subject_branch")
          .select("subject_id")
          .eq("subject_id", subjectId)
          .eq("branch_id", profile.branch_id)
          .maybeSingle(),
        db
          .from("branch")
          .select("is_common")
          .eq("id", subject.branch_id)
          .maybeSingle(),
      ]);
      if (!branchLink && !subjectBranchRow?.is_common) subject = null;
    }
    if (!subject) {
      throw httpError(403, "Subject is not available for your university and branch");
    }

    // Check admin-controlled report paywall & credit balance.
    const { data: creditRows, error: creditError } = await userClient.rpc("get_my_search_credits");
    if (creditError) throw httpError(500, creditError.message);
    const creditInfo = parseRpcRow(creditRows);
    const reportPaywallEnabled =
      typeof creditInfo?.report_paywall_enabled === "boolean"
        ? creditInfo.report_paywall_enabled
        : true;
    const { data: creditRow } = await db
      .from("user_search_credit")
      .select("balance")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    const creditBalance = Number(
      creditRow?.balance ?? creditInfo?.balance ?? 0,
    );
    if (reportPaywallEnabled && !creditInfo?.is_admin && creditBalance <= 0) {
      throw httpError(402, "No search credits left. Buy a credit (₹49) or upload a new paper to continue.");
    }

    // Detect how many modules/units were pasted: 8 questions per module, max 40.
    const pasted = detectPastedModules(syllabusText);
    const targetMaxQuestions = Math.min(MAX_QUESTIONS, pasted.count * MAX_QUESTIONS_PER_MODULE);

    // ── Step 1: Single Gemini 4 call extracts topics & keywords ──
    const subjectName = subject.full_name || subject.canonical_name;
    const aiResult = await callGemini(geminiKey, buildExtractPrompt(subjectName, syllabusText));
    const extractedTopics = cleanTerms(aiResult?.topics);
    const extractedKeywords = cleanTerms(aiResult?.keywords);
    const searchTerms = cleanTerms([
      ...extractedTopics,
      ...extractedKeywords,
      ...[...extractedTopics, ...extractedKeywords].map((term) => expandSyllabusEquivalents(term, subjectName)),
    ]);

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
        message: "Couldn't find any syllabus topics or keywords in that text.",
      });
    }

    // ── Step 2: Query ONLY this subject's bank (lexical + semantic hybrid) ──
    const { data: topics, error: topicError } = await db
      .from("topic")
      .select("id, name, subject_id, unit_number")
      .eq("subject_id", subject.id)
      .eq("is_active", true);
    if (topicError) throw httpError(500, topicError.message);

    const topicRows = (topics ?? []) as { id: string; name: string; unit_number?: number | null }[];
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
    const topicModuleById = new Map(
      topicRows.map((t) => [t.id, Number((t as { unit_number?: number | null }).unit_number) || 0]),
    );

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

    const lexicalMatchedQuestions = (questions ?? [])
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

        const concept = q.concept ? String(q.concept) : "";
        const questionText = String(q.question_text ?? q.content ?? "");
        return searchTerms.some(
          (term) =>
            (concept && termsOverlap(term, concept)) ||
            (questionText && normalize(questionText).includes(normalize(term))),
        );
      });

    const semantic = await retrieveSemanticSyllabusQuestions(
      db, geminiKey, subject.id, profile.university_id, syllabusText, subjectName,
    );
    const retrievalInfo = semantic.info;
    const allowedTopicIds = new Set(topicIds);
    const semanticCandidates = semantic.questions.filter((q) => allowedTopicIds.has(q.topic_id ?? ""));
    const candidateQuestions = mergeSyllabusCandidates<MatchedQuestion>(lexicalMatchedQuestions, semanticCandidates);
    const rankedMatchedQuestions = candidateQuestions
      .map((q) => ({
        question: {
          ...q,
          topic_name: topicNameById.get(q.topic_id ?? "") ?? "",
        },
        relevance: scoreQuestionRelevance({
          ...q,
          topic_name: topicNameById.get(q.topic_id ?? "") ?? "",
        }, searchTerms, topicIdSet),
      }))
      .sort((a, b) =>
        b.relevance - a.relevance ||
        (Number(b.question.marks) || 0) - (Number(a.question.marks) || 0) ||
        (Number(b.question.occurrence_count) || 0) - (Number(a.question.occurrence_count) || 0) ||
        (Number(b.question.ai_importance_score) || 0) - (Number(a.question.ai_importance_score) || 0),
      )
      .slice(0, MAX_DEDUP_CANDIDATES)
      .map(({ question }) => question);

    const questionsByModule = new Map<number, MatchedQuestion[]>();
    for (const q of questions ?? []) {
      const module = (q.topic_id && topicModuleById.get(q.topic_id)) || 0;
      const list = questionsByModule.get(module) ?? [];
      list.push({ ...q, topic_name: topicNameById.get(q.topic_id) ?? "" });
      questionsByModule.set(module, list);
    }
    for (const list of questionsByModule.values()) {
      list.sort((a, b) =>
        (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
        (Number(b.marks) || 0) - (Number(a.marks) || 0),
      );
    }

    const matchedQuestions = selectDistinctMatchedQuestions(
      rankedMatchedQuestions,
      searchTerms,
      topicIdSet,
      topicModuleById,
      questionsByModule,
      {
        maxQuestions: targetMaxQuestions,
        allowedModules: pasted.modules,
      },
    );

    for (const q of matchedQuestions) {
      for (const keyword of q.keywords ?? []) {
        const value = String(keyword).trim();
        if (value && anyTermOverlaps(value, searchTerms)) matchedKeywordSet.add(value);
      }
    }

    const matchedKeywords = Array.from(matchedKeywordSet);

    if (matchedQuestions.length === 0) {
      const creditsRemaining = await consumeOneCredit(db, userData.user.id);
      return jsonResponse({
        extractedTopics,
        extractedKeywords,
        topics: matchedTopicNames,
        keywords: matchedKeywords,
        questions: [],
        creditsRemaining,
        message: "Extracted topics/keywords, but none matched questions in our bank for this subject.",
        retrieval: retrievalInfo,
      });
    }

    // ── Step 3: Consume credit (if report paywall is enabled) & persist predicted questions ──
    const creditsRemaining = await consumeOneCredit(db, userData.user.id);
    const expiresAt = new Date(Date.now() + REPORT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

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
          ai_report: null,
          headline: null,
          model_used: GEMINI_MODEL,
          expires_at: expiresAt,
          is_active: true,
        })
        .select("id")
        .single();

      if (saveError) throw httpError(500, "Could not save your predicted questions. Please contact support if your credit balance changed.");
      reportId = savedReport?.id ?? null;
    } catch (saveErr) {
      console.error("syllabus-search report save failed", saveErr);
      throw saveErr;
    }

    const authorizedReport = await readGeneratedReportProjection(userClient, reportId);

    return jsonResponse({
      extractedTopics,
      extractedKeywords,
      topics: matchedTopicNames,
      keywords: matchedKeywords,
      ...authorizedReport,
      reportId,
      expiresAt,
      creditsRemaining,
      moduleCount: pasted.count,
      targetQuestionCount: targetMaxQuestions,
      model: GEMINI_MODEL,
      retrieval: retrievalInfo,
    });
  } catch (err) {
    console.error("syllabus-search failed", err);
    const status = (err as { status?: number })?.status ?? 500;
    const message = (err as Error)?.message ?? "Unexpected error";
    return jsonResponse({ error: message }, status);
  }
});
