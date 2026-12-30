import {
  VTU_BE_PROGRAM_ID,
  VTU_UNIVERSITY_ID,
} from "./public-vtu-catalog.ts";
import {
  SYLLABUS_REPORT_MAX_QUESTIONS,
  SYLLABUS_REPORT_PREVIEW_LIMIT,
  selectSyllabusReportQuestions,
} from "./syllabus-report-preview.ts";

export const STUDENT_PAGE_KEYS = Object.freeze([
  "dashboard",
  "mostAppeared",
  "predictionAnalysis",
  "mostTopics",
  "mostKeywords",
  "predicted",
  "browsePaper",
  "bookmarks",
  "syllabusSearch",
  "insights",
  "insightReport",
  "compareQuestionPaper",
  "vtuResults",
  "subscriptions",
  "details",
] as const);

export type StudentPageKey = typeof STUDENT_PAGE_KEYS[number];
export const ACADEMIC_PAGE_KEYS = Object.freeze([
  "mostAppeared",
  "predictionAnalysis",
  "mostTopics",
  "mostKeywords",
  "predicted",
  "browsePaper",
  "syllabusSearch",
] as const);

const QUESTION_PAGE_KEYS = new Set(["mostAppeared", "mostTopics", "mostKeywords", "predicted"]);
const PAPER_PAGE_KEYS = new Set(["browsePaper", "predictionAnalysis", "predicted", "syllabusSearch"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BEARER_PATTERN = /^Bearer\s+([A-Za-z0-9._~+/=-]{1,4096})$/i;

export const MAX_REQUEST_BYTES = 16 * 1024;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const MAX_QUESTION_ROWS = 1000;
export const MAX_PAPER_ROWS = 100;
export const MAX_TOPIC_IDS = 200;
export const MAX_SCHEME_IDS = 32;
export const MAX_SYLLABUS_REPORT_TEXT = 8000;

export type StudentPageDataRequest =
  | { action: "access" }
  | { action: "publicSettings" }
  | { action: "subjectPricing"; subjectId: string }
  | { action: "questions"; subjectId: string; schemeIds: string[]; search: string; pageKey?: string }
  | { action: "topics"; subjectId: string; pageKey?: string }
  | { action: "topicUnits"; topicIds: string[] }
  | { action: "schemes"; subjectId: string }
  | { action: "papers"; subjectId: string; pageKey?: string }
  | { action: "paperQuestions"; paperId: string }
  | { action: "appearances"; questionId: string; schemeIds: string[]; pageKey?: string }
  | { action: "predictionStats"; subjectId: string; schemeIds: string[] }
  | { action: "syllabusList"; scheme: number }
  | { action: "syllabusContent"; id: string }
  | { action: "syllabusReportSettings" }
  | { action: "syllabusSearch"; subjectId: string; text: string };

export type ParseResult =
  | { ok: true; request: StudentPageDataRequest }
  | { ok: false; error: string };

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: RecordValue, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function validUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseUuidList(value: unknown, name: string): { ok: true; value: string[] } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: [] };
  if (!Array.isArray(value) || value.length > MAX_SCHEME_IDS || value.some((id) => !validUuid(id))) {
    return { ok: false, error: `${name} must contain valid identifiers.` };
  }
  return { ok: true, value: [...new Set(value as string[])] };
}

function optionalPageKey(value: unknown, allowed: Set<string>): { ok: true; value?: string } | { ok: false; error: string } {
  if (value == null) return { ok: true };
  if (typeof value !== "string" || !allowed.has(value)) return { ok: false, error: "Invalid page binding." };
  return { ok: true, value };
}

function subjectRequest(value: RecordValue, keys: string[]): string | null {
  if (!hasOnlyKeys(value, keys) || !validUuid(value.subjectId)) return null;
  return value.subjectId;
}

export function parseStudentPageDataRequest(value: unknown): ParseResult {
  if (!isRecord(value) || typeof value.action !== "string") return { ok: false, error: "Invalid page-data request." };
  const action = value.action;

  if (action === "access" || action === "publicSettings" || action === "syllabusReportSettings") {
    return hasOnlyKeys(value, ["action"]) ? { ok: true, request: { action } } : { ok: false, error: "Invalid page-data request." };
  }

  if (action === "syllabusSearch") {
    if (!hasOnlyKeys(value, ["action", "subjectId", "text"]) || !validUuid(value.subjectId) ||
      typeof value.text !== "string" || value.text.trim().length === 0 || value.text.length > MAX_SYLLABUS_REPORT_TEXT) {
      return { ok: false, error: "Enter syllabus text of at most 8000 characters for a valid subject." };
    }
    return { ok: true, request: { action, subjectId: value.subjectId, text: value.text.trim() } };
  }

  if (action === "subjectPricing") {
    const subjectId = subjectRequest(value, ["action", "subjectId"]);
    return subjectId ? { ok: true, request: { action, subjectId } } : { ok: false, error: "Choose a valid subject." };
  }

  if (action === "questions") {
    const subjectId = subjectRequest(value, ["action", "subjectId", "schemeIds", "search", "pageKey"]);
    if (!subjectId) return { ok: false, error: "Choose a valid subject." };
    const schemes = parseUuidList(value.schemeIds, "schemeIds");
    if (!schemes.ok) return schemes;
    if (value.search != null && typeof value.search !== "string") return { ok: false, error: "Invalid question search." };
    const page = optionalPageKey(value.pageKey, QUESTION_PAGE_KEYS);
    if (!page.ok) return page;
    return {
      ok: true,
      request: {
        action,
        subjectId,
        schemeIds: schemes.value,
        search: typeof value.search === "string" ? value.search.trim().slice(0, 160) : "",
        ...(page.value ? { pageKey: page.value } : {}),
      },
    };
  }

  if (action === "topics") {
    const subjectId = subjectRequest(value, ["action", "subjectId", "pageKey"]);
    if (!subjectId) return { ok: false, error: "Choose a valid subject." };
    const page = optionalPageKey(value.pageKey, new Set(ACADEMIC_PAGE_KEYS));
    if (!page.ok) return page;
    return { ok: true, request: { action, subjectId, ...(page.value ? { pageKey: page.value } : {}) } };
  }

  if (action === "topicUnits") {
    if (!hasOnlyKeys(value, ["action", "topicIds"]) || !Array.isArray(value.topicIds) ||
      value.topicIds.length > MAX_TOPIC_IDS || value.topicIds.some((id) => !validUuid(id))) {
      return { ok: false, error: "topicIds must contain at most 200 valid identifiers." };
    }
    return { ok: true, request: { action, topicIds: [...new Set(value.topicIds as string[])] } };
  }

  if (action === "schemes") {
    const subjectId = subjectRequest(value, ["action", "subjectId"]);
    return subjectId ? { ok: true, request: { action, subjectId } } : { ok: false, error: "Choose a valid subject." };
  }

  if (action === "papers") {
    const subjectId = subjectRequest(value, ["action", "subjectId", "pageKey"]);
    if (!subjectId) return { ok: false, error: "Choose a valid subject." };
    const page = optionalPageKey(value.pageKey, PAPER_PAGE_KEYS);
    if (!page.ok) return page;
    return { ok: true, request: { action, subjectId, ...(page.value ? { pageKey: page.value } : {}) } };
  }

  if (action === "paperQuestions") {
    return validUuid(value.paperId) && hasOnlyKeys(value, ["action", "paperId"])
      ? { ok: true, request: { action, paperId: value.paperId } }
      : { ok: false, error: "Choose a valid paper." };
  }

  if (action === "appearances") {
    if (!validUuid(value.questionId) || !hasOnlyKeys(value, ["action", "questionId", "schemeIds", "pageKey"])) {
      return { ok: false, error: "Choose a valid question." };
    }
    const schemes = parseUuidList(value.schemeIds, "schemeIds");
    if (!schemes.ok) return schemes;
    const page = optionalPageKey(value.pageKey, new Set(ACADEMIC_PAGE_KEYS));
    if (!page.ok) return page;
    return {
      ok: true,
      request: { action, questionId: value.questionId, schemeIds: schemes.value, ...(page.value ? { pageKey: page.value } : {}) },
    };
  }

  if (action === "predictionStats") {
    const subjectId = subjectRequest(value, ["action", "subjectId", "schemeIds"]);
    if (!subjectId) return { ok: false, error: "Choose a valid subject." };
    const schemes = parseUuidList(value.schemeIds, "schemeIds");
    if (!schemes.ok) return schemes;
    return { ok: true, request: { action, subjectId, schemeIds: schemes.value } };
  }

  if (action === "syllabusList") {
    if (!hasOnlyKeys(value, ["action", "scheme"])) return { ok: false, error: "Invalid syllabus request." };
    const scheme = typeof value.scheme === "number" ? value.scheme : Number(value.scheme);
    return Number.isInteger(scheme) && scheme >= 1900 && scheme <= 2100
      ? { ok: true, request: { action, scheme } }
      : { ok: false, error: "Choose a valid VTU scheme." };
  }

  if (action === "syllabusContent") {
    return validUuid(value.id) && hasOnlyKeys(value, ["action", "id"])
      ? { ok: true, request: { action, id: value.id } }
      : { ok: false, error: "Choose a valid syllabus." };
  }

  return { ok: false, error: "Unsupported page-data action." };
}

export function parseBearerToken(header: string | null): string | null {
  const match = header?.match(BEARER_PATTERN);
  return match?.[1] ?? null;
}

export function serializeStudentPageDataResponse(body: unknown): string {
  const serialized = JSON.stringify(body);
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_RESPONSE_BYTES) {
    throw new RangeError("Student page-data response exceeds its size limit.");
  }
  return serialized;
}

function boundedString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function boundedNumber(value: unknown, min = -Infinity, max = Infinity): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

function boundedSimilarityScore(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return boundedNumber(value, 0, 1);
}

function boundedStrings(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((item) => {
    const text = boundedString(item, maxLength);
    return text ? [text] : [];
  }))].slice(0, maxItems);
}

const QUESTION_IMAGES_PUBLIC_PREFIX = "/storage/v1/object/public/question-images/";

function safeQuestionImageUrl(value: unknown, supabaseUrl: string | undefined): string | null {
  const safe = safeOriginUrl(value, supabaseUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (!parsed.pathname.startsWith(QUESTION_IMAGES_PUBLIC_PREFIX)) return null;
    if (parsed.pathname.includes("..")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeAcademicImages(value: unknown, supabaseUrl: string | undefined): RecordValue[] {
  if (!Array.isArray(value)) return [];
  const out: RecordValue[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, 20)) {
    if (!isRecord(item)) continue;
    const url = safeQuestionImageUrl(item.url, supabaseUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const clean: RecordValue = { url };
    const alt = boundedString(item.alt, 300);
    if (alt !== null) clean.alt = alt;
    const type = boundedString(item.type, 40);
    if (type !== null) clean.type = type;
    out.push(clean);
  }
  return out;
}

function safeJsonValue(value: unknown, depth = 0, supabaseUrl?: string): unknown {
  if (depth > 5) return null;
  if (typeof value === "string") return value.slice(0, 16000);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 80).map((item) => safeJsonValue(item, depth + 1, supabaseUrl)).filter((item) => item !== null);
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of ["stem", "context", "instruction", "sub_parts", "label", "text", "marks", "tables", "rows", "cells", "headers"]) {
      if (Object.hasOwn(value, key)) {
        const clean = safeJsonValue(value[key], depth + 1, supabaseUrl);
        if (clean !== null) out[key] = clean;
      }
    }
    if (depth === 0 && Object.hasOwn(value, "images")) {
      const images = sanitizeAcademicImages(value.images, supabaseUrl);
      if (images.length > 0) out.images = images;
    }
    return Object.keys(out).length ? out : null;
  }
  return null;
}

export function sanitizeAcademicContent(value: unknown, supabaseUrl?: string): unknown {
  return safeJsonValue(value, 0, supabaseUrl);
}

export function sanitizeQuestionRow(row: RecordValue, topicName?: string, supabaseUrl?: string): RecordValue {
  return {
    id: validUuid(row.id) ? row.id : null,
    question_text: boundedString(row.question_text, 16000),
    content: sanitizeAcademicContent(row.content, supabaseUrl),
    marks: boundedNumber(row.marks, 0, 1000),
    question_type: boundedString(row.question_type, 32),
    difficulty: boundedString(row.difficulty, 32),
    concept: boundedString(row.concept, 500),
    keywords: boundedStrings(row.keywords, 40, 120),
    occurrence_count: boundedNumber(row.occurrence_count, 0, 1000000) ?? 0,
    ai_importance_score: boundedNumber(row.ai_importance_score, 0, 100),
    topic_id: validUuid(row.topic_id) ? row.topic_id : null,
    topic_name: boundedString(topicName ?? row.topic_name, 240) ?? "",
    unit_number: boundedNumber(row.unit_number, 0, 100),
  };
}

type PredictionStatsSanitizeOptions = { questionLimit?: number; supabaseUrl?: string };

const PREDICTION_QUESTION_LIST_KEYS = [
  "ranked_prior_questions",
  "predicted_questions",
  "prior_repeat_pool",
  "latest_exam_questions",
] as const;

function sanitizePredictionPaper(value: unknown): RecordValue | null {
  if (!isRecord(value)) return null;
  const out: RecordValue = {};
  if (validUuid(value.id)) out.id = value.id;
  for (const [key, min, max] of [
    ["year", 1900, 2200],
    ["sort_key", 190001, 220012],
  ] as const) {
    const number = boundedNumber(value[key], min, max);
    if (number !== null) out[key] = number;
  }
  for (const [key, max] of [["session", 32], ["exam_variant", 40]] as const) {
    const text = boundedString(value[key], max);
    if (text !== null) out[key] = text;
  }
  return Object.keys(out).length ? out : null;
}

function sanitizePredictionQuestion(value: unknown, supabaseUrl?: string): RecordValue | null {
  if (!isRecord(value)) return null;
  const id = validUuid(value.id) ? value.id : validUuid(value.question_id) ? value.question_id : null;
  if (!id) return null;
  const out: RecordValue = {
    id,
    question_text: boundedString(value.question_text, 16000),
    content: sanitizeAcademicContent(value.content, supabaseUrl),
    marks: boundedNumber(value.marks, 0, 1000),
    question_type: boundedString(value.question_type, 32),
    topic_id: validUuid(value.topic_id) ? value.topic_id : null,
    topic_name: boundedString(value.topic_name, 240),
    prior_appearance_count: boundedNumber(value.prior_appearance_count ?? value.occurrence_count, 0, 1000000) ?? 0,
  };
  const repeatRank = boundedNumber(value.repeat_rank, 1, 1000000);
  if (repeatRank !== null) out.repeat_rank = repeatRank;
  if (typeof value.appeared_on_latest_exam === "boolean") out.appeared_on_latest_exam = value.appeared_on_latest_exam;
  if (typeof value.was_predicted === "boolean") out.was_predicted = value.was_predicted;
  const matchedPriorId = validUuid(value.matched_prior_question_id) ? value.matched_prior_question_id : null;
  if (matchedPriorId) out.matched_prior_question_id = matchedPriorId;
  const matchedCount = boundedNumber(value.matched_prior_appearance_count, 0, 1000000);
  if (matchedCount !== null) out.matched_prior_appearance_count = matchedCount;
  return out;
}

function sanitizePredictionQuestionList(
  value: unknown,
  state: { ids: Set<string>; modules: Map<number, number> },
  questionLimit: number,
  supabaseUrl?: string,
): RecordValue[] {
  if (!Array.isArray(value)) return [];
  const out: RecordValue[] = [];
  for (const item of value) {
    const row = sanitizePredictionQuestion(item, supabaseUrl);
    if (!row || typeof row.id !== "string") continue;
    if (out.some((existing) => existing.id === row.id)) continue;
    if (!state.ids.has(row.id) && state.ids.size >= questionLimit) continue;
    const rawItem = isRecord(item) ? item : {};
    const module = boundedNumber(rawItem.unit_number ?? rawItem.module_number, 0, 100);
    if (module !== null && (state.modules.get(module) ?? 0) >= 8) continue;
    state.ids.add(row.id);
    if (module !== null) state.modules.set(module, (state.modules.get(module) ?? 0) + 1);
    out.push(row);
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizePredictionMetricBlock(value: unknown, keys: string[]): RecordValue | null {
  if (!isRecord(value)) return null;
  const out: RecordValue = {};
  for (const key of keys) {
    const number = boundedNumber(value[key], 0, 1000000000);
    if (number !== null) out[key] = number;
  }
  return Object.keys(out).length ? out : null;
}

function sanitizePredictionTopics(value: unknown): RecordValue[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).flatMap((item) => {
    if (!isRecord(item)) return [];
    const out: RecordValue = {
      id: validUuid(item.id) ? item.id : null,
      name: boundedString(item.name, 240),
      question_count: boundedNumber(item.question_count, 0, 1000000),
      total_appearances: boundedNumber(item.total_appearances, 0, 1000000),
    };
    if (typeof item.appeared_on_latest_exam === "boolean") out.appeared_on_latest_exam = item.appeared_on_latest_exam;
    return out.id || out.name ? [out] : [];
  });
}

export function sanitizePredictionStats(value: unknown, options: PredictionStatsSanitizeOptions = {}): unknown {
  if (!isRecord(value)) return null;
  const questionLimit = Math.max(0, Math.min(40, Number.isFinite(options.questionLimit) ? Number(options.questionLimit) : 40));
  const out: RecordValue = {};
  const booleanKeys = ["eligible", "report_stale"] as const;
  for (const key of booleanKeys) if (typeof value[key] === "boolean") out[key] = value[key];
  for (const key of ["prior_paper_count", "required_prior_papers", "total_questions", "matched_questions", "matched_marks", "repeat_rate"] as const) {
    const number = boundedNumber(value[key], 0, 1000000000);
    if (number !== null) out[key] = number;
  }
  for (const key of ["reason", "status", "ai_status", "report_generated_at"] as const) {
    const text = boundedString(value[key], key === "report_generated_at" ? 80 : 240);
    if (text !== null) out[key] = text;
  }
  for (const key of ["latest_paper", "current_latest_paper", "report_latest_paper"] as const) {
    const paper = sanitizePredictionPaper(value[key]);
    if (paper) out[key] = paper;
  }
  const latestExam = sanitizePredictionMetricBlock(value.latest_exam, ["question_count", "total_marks"]);
  if (latestExam) out.latest_exam = latestExam;
  const examSnapshot = sanitizePredictionMetricBlock(value.exam_snapshot, ["distinct_repeat_questions", "ranked_questions_available"]);
  if (examSnapshot) out.exam_snapshot = examSnapshot;
  const preparedness = sanitizePredictionMetricBlock(value.preparedness, [
    "prepared_marks", "total_marks", "marks_rate", "question_hits", "question_count", "question_rate",
    "topics_hit", "topics_total", "topics_rate", "stats_prepared_marks", "stats_marks_rate", "stats_question_hits", "stats_question_rate",
  ]);
  if (preparedness) out.preparedness = preparedness;
  const studyDepth = isRecord(value.study_depth_report) ? sanitizePredictionMetricBlock(value.study_depth_report, ["total_marks", "total_questions"]) : null;
  if (studyDepth) {
    const tiers = isRecord(value.study_depth_report) && Array.isArray(value.study_depth_report.tiers)
      ? value.study_depth_report.tiers.slice(0, 8).flatMap((tier) => sanitizePredictionMetricBlock(tier, [
        "study_question_count", "pool_questions", "pool_marks", "avg_repeat_count", "pool_topics", "exam_topics_covered",
        "covered_marks", "covered_questions", "marks_rate", "question_rate",
      ]) ? [sanitizePredictionMetricBlock(tier, [
        "study_question_count", "pool_questions", "pool_marks", "avg_repeat_count", "pool_topics", "exam_topics_covered",
        "covered_marks", "covered_questions", "marks_rate", "question_rate",
      ])] : [])
      : [];
    out.study_depth_report = { ...studyDepth, tiers };
  }
  const priorPapers = Array.isArray(value.prior_papers) ? value.prior_papers.slice(0, 40).flatMap((paper) => {
    const safe = sanitizePredictionPaper(paper);
    return safe ? [safe] : [];
  }) : [];
  if (priorPapers.length) out.prior_papers = priorPapers;
  const state = { ids: new Set<string>(), modules: new Map<number, number>() };
  for (const key of PREDICTION_QUESTION_LIST_KEYS) {
    const rows = sanitizePredictionQuestionList(value[key], state, questionLimit, options.supabaseUrl);
    if (Array.isArray(value[key])) out[key] = rows;
  }
  const predictedTopics = sanitizePredictionTopics(value.predicted_topics);
  if (Array.isArray(value.predicted_topics)) out.predicted_topics = predictedTopics;
  return out;
}

const PAYWALL_DEFAULTS = {
  payments_enabled: true,
  free_question_limit: 10,
  free_topics_count: 3,
  free_keywords_count: 3,
  free_questions_per_section: 5,
  free_papers_count: 3,
  donation_button_enabled: true,
};

export type HandlerDeps = {
  db: any;
  authenticate?: (token: string) => Promise<{ id: string } | null>;
  now?: () => Date;
  corsHeaders?: Record<string, string>;
};

export type StudentPageDataResult = { status: number; body: unknown };

function jsonResponse(body: unknown, status: number, cors: Record<string, string>): Response {
  let serialized: string;
  try {
    serialized = serializeStudentPageDataResponse(body);
  } catch {
    serialized = JSON.stringify({ error: "The requested data is unavailable." });
    status = 503;
  }
  return new Response(serialized, {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function errorResult(status: number, error = "The requested data is unavailable."): StudentPageDataResult {
  return { status, body: { error } };
}

async function one(db: any, table: string, columns: string, filters: Array<[string, string, unknown]> = []): Promise<any> {
  let query = db.from(table).select(columns);
  for (const [method, column, value] of filters) query = query[method](column, value);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function many(db: any, table: string, columns: string, configure?: (query: any) => any): Promise<any[]> {
  let query = db.from(table).select(columns);
  if (configure) query = configure(query);
  const { data, error } = await query;
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function loadAccess(db: any): Promise<Record<StudentPageKey, boolean> | null> {
  const rows = await many(db, "student_page_access", "page_key, login_required, updated_at", (query) => query.limit(STUDENT_PAGE_KEYS.length + 1));
  if (rows.length !== STUDENT_PAGE_KEYS.length) return null;
  const out: Partial<Record<StudentPageKey, boolean>> = {};
  for (const row of rows) {
    if (!STUDENT_PAGE_KEYS.includes(row?.page_key) || typeof row.login_required !== "boolean" || out[row.page_key as StudentPageKey] !== undefined) return null;
    out[row.page_key as StudentPageKey] = row.login_required;
  }
  if (STUDENT_PAGE_KEYS.some((key) => out[key] === undefined)) return null;
  return out as Record<StudentPageKey, boolean>;
}

async function ensurePageAccess(
  db: any,
  pageKeys: string[],
  token: string | null,
  authenticate: ((token: string) => Promise<{ id: string } | null>) | undefined,
): Promise<{ ok: true; user: { id: string } | null; access: Record<StudentPageKey, boolean> } | { ok: false; result: StudentPageDataResult }> {
  const access = await loadAccess(db);
  if (!access) return { ok: false, result: errorResult(503) };
  const validKeys = pageKeys.filter((key): key is StudentPageKey => STUDENT_PAGE_KEYS.includes(key as StudentPageKey));
  if (validKeys.length === 0) return { ok: false, result: errorResult(503) };
  const hasPublicPage = validKeys.some((key) => !access[key]);
  const pageRequiresLogin = validKeys.length === 1 ? access[validKeys[0]] : !hasPublicPage;
  let user: { id: string } | null = null;
  if (token && authenticate) user = await authenticate(token).catch(() => null);
  if (pageRequiresLogin && !user) return { ok: false, result: errorResult(401, "Sign in required.") };
  return { ok: true, user, access };
}

async function assertVtuSubject(db: any, subjectId: string): Promise<RecordValue> {
  const subject = await one(db, "subject", "id, university_id, program_id, branch_id, full_name, is_active", [["eq", "id", subjectId]]);
  if (!subject || subject.is_active !== true || subject.university_id !== VTU_UNIVERSITY_ID || subject.program_id !== VTU_BE_PROGRAM_ID) {
    throw new Error("Invalid VTU subject scope");
  }
  return subject;
}

async function assertVtuSchemes(db: any, schemeIds: string[]): Promise<void> {
  if (schemeIds.length === 0) return;
  // Historical curricula can be inactive for enrollment yet still own valid
  // completed papers. Scope, not current-enrollment status, governs archives.
  const rows = await many(db, "scheme", "id, university_id, program_id, is_active", (query) => query.in("id", schemeIds).limit(MAX_SCHEME_IDS));
  if (rows.length !== schemeIds.length || rows.some((row) => row.university_id !== VTU_UNIVERSITY_ID || row.program_id !== VTU_BE_PROGRAM_ID)) {
    throw new Error("Invalid VTU scheme scope");
  }
}

async function loadPaywall(db: any): Promise<Record<string, number | boolean>> {
  const row = await one(db, "paywall_settings", "payments_enabled, free_question_limit, free_topics_count, free_keywords_count, free_questions_per_section, free_papers_count, donation_button_enabled", [["eq", "id", 1]]);
  return {
    ...PAYWALL_DEFAULTS,
    ...(row ?? {}),
    free_question_limit: Math.max(0, Math.min(1000, Number(row?.free_question_limit ?? PAYWALL_DEFAULTS.free_question_limit))),
    free_questions_per_section: Math.max(0, Math.min(1000, Number(row?.free_questions_per_section ?? PAYWALL_DEFAULTS.free_questions_per_section))),
    free_papers_count: Math.max(0, Math.min(1000, Number(row?.free_papers_count ?? PAYWALL_DEFAULTS.free_papers_count))),
  };
}

type SyllabusReportAccess = { signinRequired: boolean; updatedAt: string | null };

async function loadSyllabusReportAccess(db: any): Promise<SyllabusReportAccess | null> {
  const row = await one(db, "syllabus_report_access", "id, signin_required, updated_at", [["eq", "id", 1]]);
  if (!row || Number(row.id) !== 1 || typeof row.signin_required !== "boolean") return null;
  if (row.updated_at !== null && typeof row.updated_at !== "string") return null;
  if (typeof row.updated_at === "string" && !Number.isFinite(Date.parse(row.updated_at))) return null;
  return { signinRequired: row.signin_required, updatedAt: row.updated_at ?? null };
}

async function loadSyllabusReportBank(db: any, subjectId: string): Promise<{ rows: RecordValue[]; sufficientPapers: boolean }> {
  const aliases = await many(db, "subject_alias", "id, subject_id, scheme_id", (query) =>
    query.eq("subject_id", subjectId).limit(100),
  );
  const schemeIds = aliases.map((row) => row.scheme_id).filter(validUuid);
  if (schemeIds.length === 0) return { rows: [], sufficientPapers: false };

  const schemes = await many(db, "scheme", "id, university_id, program_id", (query) =>
    query.in("id", schemeIds).limit(MAX_SCHEME_IDS),
  );
  const validSchemeIds = new Set(schemes
    .filter((row) => row.university_id === VTU_UNIVERSITY_ID && row.program_id === VTU_BE_PROGRAM_ID)
    .map((row) => row.id)
    .filter(validUuid));
  const aliasIds = aliases
    .filter((row) => validUuid(row.id) && validSchemeIds.has(row.scheme_id))
    .map((row) => row.id)
    .filter(validUuid);
  if (aliasIds.length === 0) return { rows: [], sufficientPapers: false };

  const papers = await many(db, "question_paper", "id, subject_alias_id, processing_status", (query) =>
    query.in("subject_alias_id", aliasIds).eq("processing_status", "completed").limit(200),
  );
  const paperIds = [...new Set(papers
    .filter((row) => validUuid(row.id) && aliasIds.includes(row.subject_alias_id))
    .map((row) => row.id))];
  if (paperIds.length < 4) return { rows: [], sufficientPapers: false };

  const topics = await loadTopics(db, subjectId);
  const topicIds = topics.map((row) => row.id).filter(validUuid);
  if (topicIds.length === 0) return { rows: [], sufficientPapers: true };

  // Only canonical questions that actually occur in this subject's completed
  // paper set enter the public report. There is no unrelated-bank top-up.
  const appearances = await many(db, "question_appearance", "question_id, question_paper_id", (query) =>
    query.in("question_paper_id", paperIds).limit(20000),
  );
  const questionIds = [...new Set(appearances
    .filter((row) => validUuid(row.question_id) && paperIds.includes(row.question_paper_id))
    .map((row) => row.question_id))];
  if (questionIds.length === 0) return { rows: [], sufficientPapers: true };

  const topicById = new Map(topics.map((topic) => [topic.id, topic]));
  const questionRows = await many(db, "question", `${questionColumns()}, university_id`, (query) =>
    query.in("id", questionIds).in("topic_id", topicIds).eq("is_active", true).limit(5000),
  );
  const rows = questionRows.flatMap((row) => {
    const topic = topicById.get(row.topic_id);
    if (!topic || (row.university_id !== undefined && row.university_id !== VTU_UNIVERSITY_ID)) return [];
    return [{ ...row, topic_name: topic.name, unit_number: topic.unit_number }];
  });
  return { rows, sufficientPapers: true };
}

async function resolveEntitlement(db: any, subjectId: string, user: { id: string } | null, now: Date): Promise<{ entitled: boolean; paywall: Record<string, number | boolean> }> {
  const paywall = await loadPaywall(db);
  const pricing = await one(db, "subject_pricing", "subject_id, is_active", [["eq", "subject_id", subjectId], ["eq", "is_active", true]]);
  if (!paywall.payments_enabled || !pricing) return { entitled: true, paywall };
  if (!user) return { entitled: false, paywall };
  const profile = await one(db, "app_user", "id, is_admin", [["eq", "id", user.id]]);
  if (profile?.is_admin === true) return { entitled: true, paywall };
  const subscription = await one(db, "subscription", "status, expires_at", [["eq", "user_id", user.id], ["eq", "subject_id", subjectId], ["eq", "status", "active"]]);
  return { entitled: Boolean(subscription?.expires_at) && new Date(subscription.expires_at).getTime() > now.getTime(), paywall };
}

function questionColumns(): string {
  return "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id";
}

async function fetchQuestions(db: any, topicIds: string[], search: string): Promise<RecordValue[]> {
  const rows: RecordValue[] = [];
  for (let from = 0; from <= 50000; from += 1000) {
    let query = db.from("question").select(questionColumns()).in("topic_id", topicIds).eq("is_active", true).order("occurrence_count", { ascending: false }).range(from, from + 999);
    if (search) query = query.ilike("question_text", `%${search.replace(/[%_,]/g, "\\$&")}%`);
    const { data, error } = await query;
    if (error) throw error;
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  return rows;
}

async function schemeCounts(db: any, subjectId: string, schemeIds: string[]): Promise<Map<string, number> | null> {
  if (schemeIds.length === 0) return null;
  const { data, error } = await db.rpc("get_question_appearance_counts_by_scheme", { p_subject_id: subjectId, p_scheme_ids: schemeIds });
  if (error) throw error;
  return new Map((data ?? []).flatMap((row: RecordValue) => validUuid(row.question_id) ? [[row.question_id, Number(row.appearance_count) || 0] as [string, number]] : []));
}

async function loadTopics(db: any, subjectId: string): Promise<RecordValue[]> {
  return many(db, "topic", "id, subject_id, name, unit_number, is_active", (query) => query.eq("subject_id", subjectId).eq("is_active", true).order("name", { ascending: true }).limit(5000));
}

function sortQuestionRows(rows: RecordValue[], counts: Map<string, number> | null, topicById: Map<string, RecordValue>): RecordValue[] {
  const normalized: RecordValue[] = rows.map((row) => {
    const topicId = typeof row.topic_id === "string" ? row.topic_id : "";
    const topic = topicById.get(topicId);
    return {
      ...row,
      occurrence_count: counts ? counts.get(typeof row.id === "string" ? row.id : "") ?? 0 : row.occurrence_count,
      unit_number: topic?.unit_number ?? null,
      topic_name: topic?.name ?? "",
    };
  });
  return normalized.filter((row) => !counts || Number(row.occurrence_count) > 0)
    .sort((a, b) => (Number(b.occurrence_count) - Number(a.occurrence_count)) || (Number(b.marks) - Number(a.marks)) || String(a.id).localeCompare(String(b.id)));
}

function safeOriginUrl(value: unknown, supabaseUrl: string | undefined): string | null {
  if (typeof value !== "string" || !value || !supabaseUrl) return null;
  try {
    const candidate = new URL(value);
    const origin = new URL(supabaseUrl).origin;
    return candidate.protocol === "https:" && candidate.origin === origin ? candidate.toString() : null;
  } catch {
    return null;
  }
}

function sanitizePaper(row: RecordValue, entitled: boolean, supabaseUrl: string | undefined): RecordValue {
  const out: RecordValue = {
    id: validUuid(row.id) ? row.id : null,
    year: boundedNumber(row.year, 1900, 2200),
    session: boundedString(row.session, 32),
    exam_variant: boundedString(row.exam_variant, 40),
    total_questions: boundedNumber(row.total_questions, 0, 10000),
    processing_status: "completed",
  };
  if (entitled) {
    out.pdf_url = safeOriginUrl(row.pdf_url, supabaseUrl);
    out.storage_path = boundedString(row.storage_path, 500);
  }
  return out;
}

async function paperScope(db: any, paperId: string): Promise<RecordValue> {
  const paper = await one(db, "question_paper", "id, subject_alias_id, year, session, exam_variant, pdf_url, storage_path, total_questions, processing_status, subject_alias:subject_alias_id ( id, subject_id, scheme_id, subject:subject_id ( id, university_id, program_id, is_active ), scheme:scheme_id ( id, university_id, program_id, is_active ) )", [["eq", "id", paperId]]);
  const alias = paper?.subject_alias as RecordValue | null | undefined;
  const subject = alias?.subject as RecordValue | null | undefined;
  const scheme = alias?.scheme as RecordValue | null | undefined;
  if (!paper || paper.processing_status !== "completed" || !subject || subject.is_active !== true || subject.university_id !== VTU_UNIVERSITY_ID || subject.program_id !== VTU_BE_PROGRAM_ID || !scheme || scheme.university_id !== VTU_UNIVERSITY_ID || scheme.program_id !== VTU_BE_PROGRAM_ID) {
    throw new Error("Invalid completed paper scope");
  }
  return paper;
}

async function handleAction(request: StudentPageDataRequest, deps: HandlerDeps, user: { id: string } | null, token: string | null, supabaseUrl?: string): Promise<StudentPageDataResult> {
  const { db } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const policyPage = (request as { pageKey?: string }).pageKey;

  if (request.action === "access") {
    const access = await loadAccess(db);
    if (!access) return errorResult(503);
    const rows = await many(db, "student_page_access", "page_key, login_required, updated_at", (query) => query.order("page_key", { ascending: true }).limit(STUDENT_PAGE_KEYS.length + 1));
    if (rows.length !== STUDENT_PAGE_KEYS.length || rows.some((row) => !STUDENT_PAGE_KEYS.includes(row.page_key) || typeof row.login_required !== "boolean")) return errorResult(503);
    const data = STUDENT_PAGE_KEYS.map((page_key) => {
      const row = rows.find((item) => item.page_key === page_key)!;
      return { page_key, login_required: row.login_required, updated_at: typeof row.updated_at === "string" ? row.updated_at : null };
    });
    return { status: 200, body: { data } };
  }

  if (request.action === "publicSettings") {
    const paywall = await loadPaywall(db);
    return { status: 200, body: { data: paywall } };
  }

  if (request.action === "syllabusReportSettings") {
    const reportAccess = await loadSyllabusReportAccess(db);
    if (!reportAccess) return errorResult(503);
    return {
      status: 200,
      body: {
        data: {
          signinRequired: reportAccess.signinRequired,
          previewLimit: SYLLABUS_REPORT_PREVIEW_LIMIT,
          maxQuestions: SYLLABUS_REPORT_MAX_QUESTIONS,
          updatedAt: reportAccess.updatedAt,
        },
      },
    };
  }

  const pageKeys = policyPage ? [policyPage] : request.action === "syllabusSearch" ? ["syllabusSearch"] : request.action === "topicUnits" || request.action === "schemes" ? [...ACADEMIC_PAGE_KEYS] : request.action === "topics" ? ["mostTopics", "mostKeywords", "mostAppeared", "predicted"] : request.action === "subjectPricing" ? [] : [
    request.action === "predictionStats" ? "predictionAnalysis" :
      request.action === "syllabusList" || request.action === "syllabusContent" ? "syllabusSearch" :
        request.action === "paperQuestions" ? "browsePaper" :
          request.action === "appearances" ? "mostAppeared" :
            request.action === "papers" ? "browsePaper" : "mostAppeared",
  ];
  if (pageKeys.length) {
    const gate = await ensurePageAccess(db, pageKeys, token, deps.authenticate);
    if (!gate.ok) return gate.result;
    // Caller authentication is resolved once more with the actual token by the outer handler.
    user = user ?? gate.user;
  }

  if (request.action === "subjectPricing") {
    await assertVtuSubject(db, request.subjectId);
    const row = await one(db, "subject_pricing", "base_amount, currency, validity_days", [["eq", "subject_id", request.subjectId], ["eq", "is_active", true]]);
    return { status: 200, body: { data: row ? { baseAmount: Number(row.base_amount), currency: boundedString(row.currency, 8), validityDays: Number(row.validity_days) } : null } };
  }

  if (request.action === "topics") {
    await assertVtuSubject(db, request.subjectId);
    const rows = await loadTopics(db, request.subjectId);
    return { status: 200, body: { data: rows.map((row) => ({ id: row.id, name: boundedString(row.name, 240) ?? "", unit_number: boundedNumber(row.unit_number, 0, 100) })) } };
  }

  if (request.action === "topicUnits") {
    if (request.topicIds.length === 0) return { status: 200, body: { data: [] } };
    const rows = await many(db, "topic", "id, subject_id, unit_number", (query) => query.in("id", request.topicIds).eq("is_active", true).limit(MAX_TOPIC_IDS));
    const subjectIds = [...new Set(rows.map((row) => row.subject_id).filter(validUuid))];
    for (const subjectId of subjectIds) await assertVtuSubject(db, subjectId);
    if (rows.length !== request.topicIds.length) return errorResult(404);
    return { status: 200, body: { data: rows.map((row) => ({ id: row.id, unit_number: boundedNumber(row.unit_number, 0, 100) })) } };
  }

  if (request.action === "syllabusSearch") {
    const subject = await assertVtuSubject(db, request.subjectId);
    const reportAccess = await loadSyllabusReportAccess(db);
    if (!reportAccess) return errorResult(503);

    const bank = await loadSyllabusReportBank(db, request.subjectId);
    const selected = bank.sufficientPapers
      ? selectSyllabusReportQuestions(bank.rows as Array<{ id: string; [key: string]: unknown }>, request.text, String(subject.full_name ?? ""))
      : [];
    const entitlement = await resolveEntitlement(db, request.subjectId, user, now);
    const entitlementCap = entitlement.entitled
      ? SYLLABUS_REPORT_MAX_QUESTIONS
      : Math.min(SYLLABUS_REPORT_MAX_QUESTIONS, Math.max(0, Number(entitlement.paywall.free_question_limit) || 0));
    const entitlementRows = selected.slice(0, entitlementCap);
    const previewLocked = !user && reportAccess.signinRequired && entitlementRows.length > SYLLABUS_REPORT_PREVIEW_LIMIT;
    const authorizedRows = previewLocked ? entitlementRows.slice(0, SYLLABUS_REPORT_PREVIEW_LIMIT) : entitlementRows;
    const subscriptionRequired = !entitlement.entitled;
    let message: string | null = null;
    if (!bank.sufficientPapers) {
      message = "At least four completed papers are required before a syllabus report can be previewed.";
    } else if (selected.length === 0) {
      message = "No keyword matches were found in the completed-paper question bank for this subject.";
    } else if (subscriptionRequired) {
      message = "A subject subscription is required to view the full available syllabus report.";
    } else if (previewLocked) {
      message = "Sign in to view all matching questions in this read-only syllabus report.";
    }
    return {
      status: 200,
      body: {
        data: {
          questions: authorizedRows.map((row) => sanitizeQuestionRow(row, typeof row.topic_name === "string" ? row.topic_name : undefined, supabaseUrl)),
          totalQuestions: selected.length,
          returnedQuestions: authorizedRows.length,
          previewLimit: SYLLABUS_REPORT_PREVIEW_LIMIT,
          maxQuestions: SYLLABUS_REPORT_MAX_QUESTIONS,
          signinRequired: reportAccess.signinRequired,
          previewLocked,
          subscriptionRequired,
          retrieval: { mode: "keyword" },
          message,
        },
      },
    };
  }

  if (request.action === "schemes") {
    await assertVtuSubject(db, request.subjectId);
    const aliases = await many(db, "subject_alias", "id, scheme_id, scheme:scheme_id ( id, name, year_start, year_end, university_id, program_id, is_active )", (query) => query.eq("subject_id", request.subjectId).limit(100));
    const aliasIds = aliases.map((row) => row.id).filter(validUuid);
    if (aliasIds.length === 0) return { status: 200, body: { data: [] } };
    const papers = await many(db, "question_paper", "subject_alias_id", (query) => query.in("subject_alias_id", aliasIds).eq("processing_status", "completed").limit(1000));
    const completeAliases = new Set(papers.map((row) => row.subject_alias_id));
    const seen = new Map<string, RecordValue>();
    for (const alias of aliases) {
      const scheme = alias.scheme;
      if (completeAliases.has(alias.id) && scheme && scheme.university_id === VTU_UNIVERSITY_ID && scheme.program_id === VTU_BE_PROGRAM_ID && validUuid(scheme.id)) {
        seen.set(scheme.id, { id: scheme.id, name: boundedString(scheme.name, 120), year_start: boundedNumber(scheme.year_start, 1900, 2200), year_end: boundedNumber(scheme.year_end, 1900, 2200) });
      }
    }
    return { status: 200, body: { data: [...seen.values()].sort((a, b) => Number(b.year_start) - Number(a.year_start)) } };
  }

  if (request.action === "questions") {
    await assertVtuSubject(db, request.subjectId);
    await assertVtuSchemes(db, request.schemeIds);
    const topics = await loadTopics(db, request.subjectId);
    const topicIds = topics.map((row) => row.id).filter(validUuid);
    if (topicIds.length === 0) return { status: 200, body: { data: [], meta: { total: 0, returned: 0, truncated: false, preview: false } } };
    const counts = await schemeCounts(db, request.subjectId, request.schemeIds);
    const raw = await fetchQuestions(db, topicIds, "");
    const ranked = sortQuestionRows(raw, counts, new Map<string, RecordValue>(topics.flatMap((row) => typeof row.id === "string" ? [[row.id, row] as [string, RecordValue]] : [])));
    const entitlement = await resolveEntitlement(db, request.subjectId, user, now);
    const preview = !entitlement.entitled;
    const cap = preview ? Math.min(MAX_QUESTION_ROWS, Number(entitlement.paywall.free_question_limit) || 0) : MAX_QUESTION_ROWS;
    const matchesSearch = (row: RecordValue) => !request.search || String(row.question_text ?? "").toLowerCase().includes(request.search.toLowerCase());
    const matching = ranked.filter(matchesSearch);
    const authorized = preview ? ranked.slice(0, cap).filter(matchesSearch) : matching.slice(0, cap);
    const data = authorized.map((row) => sanitizeQuestionRow(row, typeof row.topic_name === "string" ? row.topic_name : undefined, supabaseUrl));
    return { status: 200, body: { data, meta: { total: matching.length, returned: data.length, truncated: matching.length > data.length, preview } } };
  }

  if (request.action === "papers") {
    await assertVtuSubject(db, request.subjectId);
    const aliases = await many(db, "subject_alias", "id, scheme_id, scheme:scheme_id ( id, university_id, program_id, is_active )", (query) => query.eq("subject_id", request.subjectId).limit(100));
    const scopedAliases = aliases.filter((row) => {
      const scheme = row.scheme as RecordValue | null | undefined;
      return scheme?.university_id === VTU_UNIVERSITY_ID && scheme?.program_id === VTU_BE_PROGRAM_ID;
    });
    const aliasIds = scopedAliases.map((row) => row.id).filter(validUuid);
    if (aliasIds.length === 0) return { status: 200, body: { data: [] } };
    const entitlement = await resolveEntitlement(db, request.subjectId, user, now);
    const rows = await many(db, "question_paper", "id, subject_alias_id, year, session, exam_variant, pdf_url, storage_path, total_questions, processing_status", (query) => query.in("subject_alias_id", aliasIds).eq("processing_status", "completed").order("year", { ascending: false }).order("session", { ascending: true }).limit(MAX_PAPER_ROWS));
    return { status: 200, body: { data: rows.map((row) => sanitizePaper(row, entitlement.entitled, supabaseUrl)) } };
  }

  if (request.action === "paperQuestions") {
    const paper = await paperScope(db, request.paperId);
    const alias = paper.subject_alias as RecordValue;
    const subjectId = typeof alias.subject_id === "string" ? alias.subject_id : "";
    if (!validUuid(subjectId)) return errorResult(404);
    const entitlement = await resolveEntitlement(db, subjectId, user, now);
    const rows = await many(db, "question_appearance", "id, question_number, question_text, content, marks, similarity_score, question:question_id ( id, is_active, content, marks, question_type, difficulty, question_text, topic:topic_id ( id, subject_id, is_active, name ) )", (query) => query.eq("question_paper_id", request.paperId).order("question_number", { ascending: true }).limit(1000));
    const cap = entitlement.entitled ? 1000 : Math.min(1000, Number(entitlement.paywall.free_questions_per_section) || 0);
    const scopedRows = rows.filter((row) => {
      const child = row.question as RecordValue | null | undefined;
      const topic = child?.topic as RecordValue | null | undefined;
      return child?.is_active === true && validUuid(child.id) && topic?.is_active === true && validUuid(topic.id) && topic.subject_id === subjectId;
    });
    const data = scopedRows.slice(0, cap).map((row) => {
      const child = row.question as RecordValue | null | undefined;
      const topic = child?.topic as RecordValue | null | undefined;
      const validChild = child?.is_active === true && topic?.is_active === true && topic.subject_id === subjectId;
      const paperMarks = boundedNumber(row.marks ?? child?.marks, 0, 1000);
      return {
        id: row.id,
        question_number: boundedString(row.question_number, 32),
        question_text: boundedString(row.question_text ?? child?.question_text, 16000),
        content: sanitizeAcademicContent(row.content, supabaseUrl),
        marks: paperMarks,
        similarity_score: boundedSimilarityScore(row.similarity_score),
        question: validChild ? {
          id: validUuid(child.id) ? child.id : null,
          content: sanitizeAcademicContent(child.content, supabaseUrl),
          marks: paperMarks,
          question_type: boundedString(child.question_type, 32),
          difficulty: boundedString(child.difficulty, 32),
          topic: { id: validUuid(topic.id) ? topic.id : null, name: boundedString(topic.name, 240) },
        } : null,
      };
    });
    return { status: 200, body: { data, meta: { total: scopedRows.length, returned: data.length, truncated: scopedRows.length > cap, preview: !entitlement.entitled } } };
  }

  if (request.action === "appearances") {
    const question = await one(db, "question", "id, topic_id, is_active, topic:topic_id ( id, subject_id, is_active )", [["eq", "id", request.questionId]]);
    if (!question?.is_active || !question.topic?.is_active || !validUuid(question.topic.subject_id)) return errorResult(404);
    await assertVtuSubject(db, question.topic.subject_id);
    await assertVtuSchemes(db, request.schemeIds);
    const entitlement = await resolveEntitlement(db, question.topic.subject_id, user, now);
    const rows = await many(db, "question_appearance", "id, question_number, question_text, content, similarity_score, scheme_year, scheme_id, question_paper:question_paper_id ( id, year, session, exam_variant, pdf_url, storage_path, processing_status, subject_alias:subject_alias_id ( subject_id, scheme_id, scheme:scheme_id ( university_id, program_id, is_active ) ) )", (query) => {
      let next = query.eq("question_id", request.questionId).limit(1000);
      if (request.schemeIds.length) next = next.in("scheme_id", request.schemeIds);
      return next.order("created_at", { ascending: true });
    });
    const data = rows.flatMap((row) => {
      const paper = row.question_paper as RecordValue | null | undefined;
      const alias = paper?.subject_alias as RecordValue | null | undefined;
      const scheme = alias?.scheme as RecordValue | null | undefined;
      if (!paper || paper.processing_status !== "completed" || alias?.subject_id !== question.topic.subject_id || scheme?.university_id !== VTU_UNIVERSITY_ID || scheme?.program_id !== VTU_BE_PROGRAM_ID) return [];
      return [{
        id: row.id,
        question_number: boundedString(row.question_number, 32),
        question_text: boundedString(row.question_text, 16000),
        content: sanitizeAcademicContent(row.content, supabaseUrl),
        similarity_score: boundedSimilarityScore(row.similarity_score),
        scheme_year: boundedNumber(row.scheme_year, 1900, 2200),
        question_paper: sanitizePaper(paper, entitlement.entitled, supabaseUrl),
      }];
    });
    const cap = entitlement.entitled ? 1000 : Math.min(1000, Number(entitlement.paywall.free_questions_per_section) || 0);
    return { status: 200, body: { data: data.slice(0, cap), meta: { total: data.length, returned: Math.min(data.length, cap), truncated: data.length > cap, preview: !entitlement.entitled } } };
  }

  if (request.action === "predictionStats") {
    await assertVtuSubject(db, request.subjectId);
    await assertVtuSchemes(db, request.schemeIds);
    const entitlement = await resolveEntitlement(db, request.subjectId, user, now);
    const { data, error } = await db.rpc("get_prediction_retrospective_analysis", { p_subject_id: request.subjectId, p_scheme_ids: request.schemeIds.length ? request.schemeIds : null });
    if (error) throw error;
    const stats = sanitizePredictionStats(data, { questionLimit: entitlement.entitled ? 40 : Number(entitlement.paywall.free_question_limit) || 0, supabaseUrl });
    const safeStats = isRecord(stats) ? { ...stats, preview: !entitlement.entitled } : { preview: !entitlement.entitled };
    return { status: 200, body: { data: safeStats, meta: { preview: !entitlement.entitled, questionLimit: Number(entitlement.paywall.free_question_limit) || 0 } } };
  }

  if (request.action === "syllabusList") {
    const rows = await many(db, "vtu_syllabus", "id, scheme, code, title, semester, branches", (query) => query.eq("scheme", request.scheme).order("semester", { ascending: true }).order("code", { ascending: true }).range(0, 2999));
    return { status: 200, body: { data: rows.map((row) => ({ id: validUuid(row.id) ? row.id : null, scheme: boundedNumber(row.scheme, 1900, 2100), code: boundedString(row.code, 80), title: boundedString(row.title, 300), semester: boundedNumber(row.semester, 1, 10), branches: boundedStrings(row.branches, 64, 100) })).filter((row) => row.id && row.code && row.title) } };
  }

  if (request.action === "syllabusContent") {
    const row = await one(db, "vtu_syllabus", "id, code, title, content", [["eq", "id", request.id]]);
    if (!row) return errorResult(404);
    return { status: 200, body: { data: { id: row.id, code: boundedString(row.code, 80), title: boundedString(row.title, 300), content: boundedString(row.content, 500000) ?? "" } } };
  }

  return errorResult(400);
}

export async function handleStudentPageDataRequest(request: Request, deps: HandlerDeps, supabaseUrl?: string): Promise<Response> {
  const cors = deps.corsHeaders ?? {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405, cors);

  let bodyText: string;
  try {
    bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BYTES) return jsonResponse({ error: "Request is too large." }, 413, cors);
  } catch {
    return jsonResponse({ error: "Invalid page-data request." }, 400, cors);
  }
  let body: unknown;
  try { body = JSON.parse(bodyText); } catch { return jsonResponse({ error: "Invalid page-data request." }, 400, cors); }
  const parsed = parseStudentPageDataRequest(body);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400, cors);

  const token = parseBearerToken(request.headers.get("Authorization"));
  let user: { id: string } | null = null;
  try {
    // access/publicSettings deliberately need no token. All other actions gate
    // on the selected page policy. A bad optional token is a guest preview.
    if (parsed.request.action !== "access" && parsed.request.action !== "publicSettings" && deps.authenticate && token) {
      user = await deps.authenticate(token).catch(() => null);
    }
    const result = await handleAction(parsed.request, deps, user, token, supabaseUrl);
    return jsonResponse(result.body, result.status, cors);
  } catch (error) {
    console.error("student-page-data failed", error);
    return jsonResponse({ error: "The requested data is unavailable." }, 503, cors);
  }
}
