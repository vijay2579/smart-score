// deno-lint-ignore-file no-explicit-any
import {
  expandSyllabusEquivalents,
  hybridSyllabusRelevance,
  mergeSyllabusCandidates,
  retrieveSemanticSyllabusQuestions,
  type RetrievalInfo,
} from "./semantic-syllabus.ts";
import { thinkingConfigFor } from "./ai-settings.ts";

export const MIN_COMPLETED_PAPERS = 4;
export const MAX_QUESTIONS = 40;
export const MAX_QUESTIONS_PER_MODULE = 8;
export const MAX_DEDUP_CANDIDATES = 200;
export const MAX_EXTRACTED_TERMS = 40;
export const MAX_SYLLABUS_TEXT_CHARS = 8_000;
const MIN_TERM_LEN = 3;

const FOOTER_RE = /^\s*(annexure\b.*|\(\d{2}[./]\d{2}[./]\d{4}\)|\d{1,3})\s*$/i;
const MODULE_LINE_RE = /^\s*(?:module|unit)\s*[-–:.]?\s*(\d{1,2})\s*[:\-–]?\s*(.*)$/i;
const HOURS_ONLY_RE = /^[\s(]*\d+\s*h(?:r|rs|ours?)?\b[\s\w+()&,.–-]*$/i;
const COURSE_TITLE_LINE_RE = /^\s*course title\s*:/i;
const NOISE_LINE_RE =
  /^\s*(@#.*|\d{2}[./]\d{2}[./]\d{4}\s*\d*|mkv-template.*|annexure.*|ipcc\s*\(\d{2}\.\d{2}\.\d{4}\))$/i;
const END_OF_MODULES_RE =
  /^\s*(course\s+outcomes?|assessment\s+details?|text\s*-?\s*books?\s*:?\s*$|reference\s+books?|books?\s+(and|&)\s+references?|question\s+paper\s+pattern|course\s+objectives?|practical\s+component|cie\s+(for|marks|assessments?)|see\s+(for|marks|assessments?)|sl\.?\s*no\.?\s*experiments?|semester\s+end\s+examination\s+pattern|suggested\s+(reading|learning\s+resources)|web\s+resources?)/i;
const HOURS_TITLE_RE = /^(no\.?\s*of\s*hours|total\s*hours|teaching\s*hours|hours|credits?)\b/i;
const COURSE_CODE_RE = /^(?:[12]B)?[A-Z]{1,8}\d{3}[A-Z]?$/i;

export type SyllabusSchemeMatch = {
  scheme: number;
  syllabusId: string;
  code: string;
  title: string;
  semester: number | null;
  content: string;
};

export type MatchedQuestion = {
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

export const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    topics: {
      type: "array",
      items: { type: "string" },
      description: "Study topics / units / chapters found in the official syllabus",
    },
    keywords: {
      type: "array",
      items: { type: "string" },
      description: "Important concepts, terms, or techniques found in the official syllabus",
    },
  },
  required: ["topics", "keywords"],
};

export function normalizeText(value: string): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeTitleKey(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bcourse\s+title\b/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w))
    .join(" ")
    .trim();
}

export function normalizeCourseCode(value: string): string | null {
  const token = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return COURSE_CODE_RE.test(token) ? token : null;
}

export function extractCourseCodesFromString(value: string): string[] {
  const tokens = String(value ?? "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  return tokens.filter((token) => COURSE_CODE_RE.test(token));
}

export function guessSchemeFromCode(code: string | null): 2022 | 2025 | null {
  const normalized = normalizeCourseCode(code ?? "");
  if (!normalized) return null;
  if (/^[12]B/.test(normalized)) return 2025;
  if (normalized.startsWith("B")) return 2022;
  const m = normalized.match(/^(\d{2})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  if (y >= 24 && y <= 26) return 2025;
  if (y >= 21 && y <= 23) return 2022;
  return null;
}

export function cleanSyllabusFullText(content: string): string {
  const cleaned = String(content ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => !FOOTER_RE.test(line) && !COURSE_TITLE_LINE_RE.test(line) && !NOISE_LINE_RE.test(line))
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const lines = cleaned.split("\n");
  const marks: { i: number; n: number; rest: string }[] = [];
  lines.forEach((line, i) => {
    const m = line.match(MODULE_LINE_RE);
    if (m) marks.push({ i, n: Number(m[1]), rest: m[2].trim() });
  });

  let full = cleaned;
  if (marks.length > 0) {
    const firstByN = new Map<number, { i: number; n: number; rest: string }>();
    const kept: { i: number; n: number; rest: string }[] = [];
    for (const mk of marks) {
      if (!firstByN.has(mk.n)) {
        firstByN.set(mk.n, mk);
        kept.push(mk);
      }
    }
    const moduleTexts = kept.map((mk, k) => {
      const end = k + 1 < kept.length ? kept[k + 1].i : lines.length;
      let title = mk.rest;
      let bodyLines = lines.slice(mk.i + 1, end);
      const stopAt = bodyLines.findIndex((l) => END_OF_MODULES_RE.test(l));
      if (stopAt >= 0) bodyLines = bodyLines.slice(0, stopAt);
      title = title.replace(/\s*\(\s*\d+\s*h(?:rs?|ours?)?.*$/i, "").trim();
      if (!title || HOURS_ONLY_RE.test(title) || HOURS_TITLE_RE.test(title)) {
        const firstContent = bodyLines.find((l) => l.trim() && !HOURS_ONLY_RE.test(l));
        title = firstContent ? firstContent.trim() : "";
      }
      const body = bodyLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
      return `Module-${mk.n}${title ? `: ${title}` : ""}\n${body}`.trim();
    });
    full = moduleTexts.join("\n\n");
  }

  if (full.length <= MAX_SYLLABUS_TEXT_CHARS) return full;
  const nl = full.lastIndexOf("\n", MAX_SYLLABUS_TEXT_CHARS);
  if (nl > MAX_SYLLABUS_TEXT_CHARS * 0.7) return full.slice(0, nl).trimEnd();
  const sp = full.lastIndexOf(" ", MAX_SYLLABUS_TEXT_CHARS);
  return full.slice(0, sp > 0 ? sp : MAX_SYLLABUS_TEXT_CHARS).trimEnd();
}

const BRANCH_CODE_PREFIXES: Record<string, string[]> = {
  CSE: ["BCS", "1BCS", "2BCS"],
  ISE: ["BIS", "BCS", "1BIS", "1BCS"],
  ECE: ["BEC", "1BEC", "2BEC"],
  EEE: ["BEE", "1BEE", "2BEE"],
  ME: ["BME", "1BME", "2BME"],
  MECH: ["BME", "1BME", "2BME"],
  CV: ["BCV", "1BCV", "2BCV"],
  CIVIL: ["BCV", "1BCV", "2BCV"],
  AIML: ["BAI", "BCS", "1BAI", "1BCS"],
  AIDS: ["BAD", "BAI", "1BAD", "1BAI"],
};

function scoreSyllabusCandidate(
  row: { scheme: number; code: string; title: string; semester: number | null; branches: string[] | null },
  subjectCodes: Set<string>,
  subjectTitleKey: string,
  subjectSemesters: Set<number>,
  branchCode: string,
  branchName: string,
): number {
  const rowCode = normalizeCourseCode(row.code ?? "");
  let score = 0;

  if (rowCode && subjectCodes.has(rowCode)) {
    score += 100;
  } else if (rowCode && rowCode.length >= 6) {
    for (const sc of subjectCodes) {
      if (sc.startsWith(rowCode) || rowCode.startsWith(sc)) {
        score += 75;
        break;
      }
    }
  }

  const rowTitleKey = normalizeTitleKey(row.title ?? "");
  if (subjectTitleKey && rowTitleKey) {
    if (rowTitleKey === subjectTitleKey) {
      score += 55;
    } else if (
      subjectTitleKey.length >= 8 &&
      rowTitleKey.length >= 8 &&
      (rowTitleKey.includes(subjectTitleKey) || subjectTitleKey.includes(rowTitleKey))
    ) {
      score += 32;
    }
  }

  if (score === 0) return 0;

  // Exclude pure lab courses unless the subject itself is a lab
  const isSubjectLab = /\blab\b|\blaboratory\b/i.test(subjectTitleKey);
  const isRowLab = /\blab\b|\blaboratory\b/i.test(row.title ?? "") || /L\d{3}|L$/i.test(rowCode ?? "");
  if (!isSubjectLab && isRowLab) score -= 45;

  if (row.semester != null && subjectSemesters.has(Number(row.semester))) {
    score += 12;
  }

  const prefixes = BRANCH_CODE_PREFIXES[branchCode.toUpperCase()] ?? [];
  if (rowCode && prefixes.some((p) => rowCode.startsWith(p))) {
    score += 14;
  }

  const rowBranches = Array.isArray(row.branches) ? row.branches : [];
  const normBranchCode = normalizeText(branchCode);
  const normBranchName = normalizeText(branchName);
  if (
    rowBranches.some((b) => {
      const nb = normalizeText(b);
      return (normBranchName && nb.includes(normBranchName)) || (normBranchCode && (nb === normBranchCode || nb.includes(normBranchCode)));
    })
  ) {
    score += 10;
  }

  return score;
}

async function fetchAllSyllabusRowsForScheme(db: any, scheme: number): Promise<any[]> {
  const rows: any[] = [];
  const PAGE = 1000;
  for (let offset = 0; offset < 5000; offset += PAGE) {
    const { data, error } = await db
      .from("vtu_syllabus")
      .select("id, scheme, code, title, semester, branches")
      .eq("scheme", scheme)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error || !Array.isArray(data) || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

/**
 * Finds the best official 2022 and/or 2025 VTU syllabus entries for a subject.
 * Returns one entry per scheme where an official match exists.
 */
export async function resolveSubjectSyllabiByScheme(
  db: any,
  subject: { id: string; canonical_name: string; full_name: string; branch_id?: string | null },
): Promise<SyllabusSchemeMatch[]> {
  const [{ data: aliases }, { data: branchRow }, rows2022, rows2025] = await Promise.all([
    db.from("subject_alias").select("code, full_name, semester").eq("subject_id", subject.id),
    subject.branch_id
      ? db.from("branch").select("code, name").eq("id", subject.branch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    fetchAllSyllabusRowsForScheme(db, 2022),
    fetchAllSyllabusRowsForScheme(db, 2025),
  ]);

  const syllabusRows = [...rows2022, ...rows2025];
  if (syllabusRows.length === 0) return [];

  const subjectCodes = new Set<string>();
  const subjectSemesters = new Set<number>();
  for (const token of extractCourseCodesFromString(subject.canonical_name)) subjectCodes.add(token);
  for (const token of extractCourseCodesFromString(subject.full_name)) subjectCodes.add(token);
  for (const alias of aliases ?? []) {
    const code = normalizeCourseCode(alias.code ?? "");
    if (code) subjectCodes.add(code);
    if (alias.semester != null) subjectSemesters.add(Number(alias.semester));
  }

  const titleCandidates = [
    subject.full_name,
    ...((aliases ?? []).map((a: any) => a.full_name).filter(Boolean)),
  ];
  const primaryTitleKey = normalizeTitleKey(titleCandidates[0] ?? subject.canonical_name);
  const branchCode = String(branchRow?.code ?? "");
  const branchName = String(branchRow?.name ?? "");

  const bestByScheme = new Map<number, { row: any; score: number }>();
  for (const row of syllabusRows) {
    const scheme = Number(row.scheme);
    if (scheme !== 2022 && scheme !== 2025) continue;
    const score = scoreSyllabusCandidate(row, subjectCodes, primaryTitleKey, subjectSemesters, branchCode, branchName);
    if (score < 45) continue;
    const current = bestByScheme.get(scheme);
    if (!current || score > current.score) {
      bestByScheme.set(scheme, { row, score });
    }
  }

  const chosenIds = [...bestByScheme.values()].map((entry) => entry.row.id);
  if (chosenIds.length === 0) return [];

  const { data: fullRows } = await db
    .from("vtu_syllabus")
    .select("id, scheme, code, title, semester, content")
    .in("id", chosenIds);

  const byId = new Map((fullRows ?? []).map((r: any) => [String(r.id), r]));
  const result: SyllabusSchemeMatch[] = [];
  for (const scheme of [2022, 2025]) {
    const picked = bestByScheme.get(scheme);
    if (!picked) continue;
    const full = byId.get(String(picked.row.id));
    if (!full || !full.content) continue;
    result.push({
      scheme,
      syllabusId: String(full.id),
      code: String(full.code ?? ""),
      title: String(full.title ?? ""),
      semester: full.semester != null ? Number(full.semester) : null,
      content: String(full.content),
    });
  }

  return result;
}

// ── Exact syllabus-search matching, deduplication & 40-question selection logic ──

function cleanTerms(candidates: unknown): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of Array.isArray(candidates) ? candidates : []) {
    if (typeof raw !== "string") continue;
    const term = raw.trim().replace(/\s+/g, " ");
    if (term.length < MIN_TERM_LEN) continue;
    const key = normalizeText(term);
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= MAX_EXTRACTED_TERMS) break;
  }
  return terms;
}

function termsOverlap(a: string, b: string): boolean {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length < MIN_TERM_LEN || right.length < MIN_TERM_LEN) return false;
  return left.includes(right) || right.includes(left);
}

function anyTermOverlaps(needle: string, haystack: string[]): boolean {
  return haystack.some((term) => termsOverlap(needle, term));
}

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

function getCoreQuestionTerms(value: string): Set<string> {
  const canonicalText = value.toLowerCase().replace(/internet\s+of\s+things/g, " iot ");
  return new Set(
    canonicalText
      .match(/[a-z0-9]+/g)
      ?.map((term) => (term.length > 4 && term.endsWith("s") ? term.slice(0, -1) : term))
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

function getImplementationFamily(questionText: string): string | null {
  const text = questionText.toLowerCase();
  const hasImplementationIntent = /\b(implement(?:ation)?|program|functions?|write|develop|operations?)\b/.test(text);
  if (
    /\bstacks?\b/.test(text) &&
    (/\barrays?\b/.test(text) || /\bfull\b/.test(text)) &&
    hasImplementationIntent &&
    /\b(push|pop|display|operations?)\b/.test(text)
  ) {
    return "stack-array-operations";
  }
  if (
    /\btrees?\b/.test(text) &&
    /\b(terminolog(?:y|ies)|terms?|degree|ancestor|sibling|height|level|non[ -]?terminal|leaf|node)\b/.test(text) &&
    /\b(define|explain|describe|write|terminolog(?:y|ies)|terms?)\b/.test(text)
  ) {
    return "tree-terminology";
  }
  if (/\bpolynomials?\b/.test(text) && /\b(add|addition|sum|summing|additive)\b/.test(text)) {
    return "polynomial-addition";
  }
  if (
    /\bcircular\s+queues?\b/.test(text) &&
    /\b(queues?|linear|ordinary|disadvantage|insert|delete|enqueue|dequeue|implement(?:ation)?|algorithm)\b/.test(text)
  ) {
    return "circular-queue-implementation";
  }
  if (
    (/\bsingly\s+linked\s+lists?\b/.test(text) || /\bsll\b/.test(text)) &&
    hasImplementationIntent &&
    /\b(insert|delete|remove|concatenate|display|traverse|operations?|different\s+types)\b/.test(text)
  ) {
    return "singly-linked-list-operations";
  }
  return null;
}

function shareTerms(left: Set<string>, right: Set<string>): boolean {
  for (const term of left) {
    if (right.has(term)) return true;
  }
  return false;
}

function scoreQuestionRelevance(
  question: MatchedQuestion,
  searchTerms: string[],
  matchedTopicIds: Set<string>,
): number {
  const topic = question.topic_name || "";
  const concept = question.concept || "";
  const keywords = Array.isArray(question.keywords) ? question.keywords : [];
  const text = String(question.question_text ?? question.content ?? "");
  let score = question.topic_id && matchedTopicIds.has(question.topic_id) ? 1 : 0;

  for (const term of searchTerms) {
    if (topic && termsOverlap(term, topic)) score += 4;
    if (concept && termsOverlap(term, concept)) score += 3;
    if (anyTermOverlaps(term, keywords)) score += 2;
    if (normalizeText(text).includes(normalizeText(term))) score += 1;
  }

  return hybridSyllabusRelevance(score, question.semantic_similarity);
}

export function selectDistinctMatchedQuestions(
  candidates: MatchedQuestion[],
  searchTerms: string[],
  matchedTopicIds: Set<string>,
  topicModuleById: Map<string, number> = new Map(),
  questionsByModule: Map<number, MatchedQuestion[]> = new Map(),
): MatchedQuestion[] {
  if (candidates.length === 0 && questionsByModule.size === 0) return [];

  const signatures = candidates.map((question) => {
    const questionText = String(question.question_text ?? "");
    const comparisonSignature = getComparisonQuestionSignature(question);
    return {
      normalizedQuestion: normalizeText(questionText),
      topicId: question.topic_id,
      comparisonTerms: comparisonSignature?.terms ?? new Set<string>(),
      coreTerms: getCoreQuestionTerms(questionText),
      topicTerms: getCoreQuestionTerms(question.topic_name ?? ""),
      implementationFamily: getImplementationFamily(questionText),
    };
  });

  const relevanceById = new Map(
    candidates.map((q) => [q.id, scoreQuestionRelevance(q, searchTerms, matchedTopicIds)]),
  );
  const parentById = new Map(candidates.map((q) => [q.id, q.id]));

  function findRoot(questionId: string): string {
    const parent = parentById.get(questionId);
    if (!parent || parent === questionId) return questionId;
    const root = findRoot(parent);
    parentById.set(questionId, root);
    return root;
  }

  function mergePair(leftId: string, rightId: string) {
    if (!parentById.has(leftId) || !parentById.has(rightId)) return;
    const l = findRoot(leftId);
    const r = findRoot(rightId);
    if (l !== r) parentById.set(r, l);
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const sig = signatures[i];
    for (let j = 0; j < i; j += 1) {
      const prev = signatures[j];
      const sameExact = prev.normalizedQuestion === sig.normalizedQuestion;
      const sameImpl =
        prev.implementationFamily !== null &&
        prev.implementationFamily === sig.implementationFamily &&
        (prev.topicId === sig.topicId || shareTerms(prev.topicTerms, sig.topicTerms));

      let sameComparison = false;
      if (prev.comparisonTerms.size >= 2 && sig.comparisonTerms.size >= 2 && prev.topicId === sig.topicId) {
        let shared = 0;
        for (const t of prev.comparisonTerms) if (sig.comparisonTerms.has(t)) shared += 1;
        sameComparison = shared >= 2 && shared / Math.max(prev.comparisonTerms.size, sig.comparisonTerms.size) >= 0.8;
      }

      let sameCore = false;
      if (prev.coreTerms.size >= 2 && sig.coreTerms.size >= 2) {
        let shared = 0;
        for (const t of prev.coreTerms) if (sig.coreTerms.has(t)) shared += 1;
        sameCore =
          shared / Math.max(prev.coreTerms.size, sig.coreTerms.size) >= 0.9 &&
          (prev.topicId === sig.topicId || shareTerms(prev.topicTerms, sig.topicTerms));
      }

      if (sameExact || sameImpl || sameComparison || sameCore) {
        mergePair(candidates[j].id, candidates[i].id);
      }
    }
  }

  const groups = new Map<string, MatchedQuestion[]>();
  for (const q of candidates) {
    const root = findRoot(q.id);
    const list = groups.get(root) ?? [];
    list.push(q);
    groups.set(root, list);
  }

  const rankedEntries = [...groups.values()]
    .map((group) => {
      const representative = [...group].sort(
        (a, b) =>
          (Number(b.marks) || 0) - (Number(a.marks) || 0) ||
          (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
          (relevanceById.get(b.id) ?? 0) - (relevanceById.get(a.id) ?? 0) ||
          (Number(b.ai_importance_score) || 0) - (Number(a.ai_importance_score) || 0),
      )[0];
      const bestRelevance = Math.max(...group.map((q) => relevanceById.get(q.id) ?? 0));
      const maxOccurrences = Math.max(...group.map((q) => Number(q.occurrence_count) || 0));
      const maxImportance = Math.max(...group.map((q) => Number(q.ai_importance_score) || 0));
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
    .sort(
      (a, b) =>
        b.relevance - a.relevance ||
        (Number(b.question.marks) || 0) - (Number(a.question.marks) || 0) ||
        (Number(b.question.occurrence_count) || 0) - (Number(a.question.occurrence_count) || 0) ||
        (Number(b.question.ai_importance_score) || 0) - (Number(a.question.ai_importance_score) || 0),
    );

  const picked: { question: MatchedQuestion; module: number; relevance: number }[] = [];
  const perModule = new Map<number, number>();
  for (const entry of rankedEntries) {
    if (picked.length >= MAX_QUESTIONS) break;
    const mod = (entry.question.topic_id && topicModuleById.get(entry.question.topic_id)) || 0;
    const used = perModule.get(mod) ?? 0;
    if (used >= MAX_QUESTIONS_PER_MODULE) continue;
    perModule.set(mod, used + 1);
    picked.push({ question: { ...entry.question, unit_number: mod || null }, module: mod, relevance: entry.relevance });
  }

  const pickedIds = new Set(picked.map((entry) => entry.question.id));
  const normalizedPicked = new Set(
    picked.map((entry) => normalizeText(String(entry.question.question_text ?? entry.question.content ?? ""))),
  );
  const sortedModuleEntries = [...questionsByModule.entries()].sort(
    (a, b) => (a[0] === 0 ? 1 : 0) - (b[0] === 0 ? 1 : 0) || a[0] - b[0],
  );
  for (const [mod, moduleQuestions] of sortedModuleEntries) {
    let used = perModule.get(mod) ?? 0;
    if (used >= MAX_QUESTIONS_PER_MODULE) continue;
    for (const q of moduleQuestions) {
      if (used >= MAX_QUESTIONS_PER_MODULE || picked.length >= MAX_QUESTIONS) break;
      if (pickedIds.has(q.id)) continue;
      const key = normalizeText(String(q.question_text ?? q.content ?? ""));
      if (key && normalizedPicked.has(key)) continue;
      pickedIds.add(q.id);
      if (key) normalizedPicked.add(key);
      perModule.set(mod, (used += 1));
      picked.push({ question: { ...q, unit_number: mod || null }, module: mod, relevance: 0 });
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

async function extractSyllabusTermsWithGemini(
  apiKey: string,
  model: string,
  thinkingLevel: string,
  subjectName: string,
  syllabusText: string,
): Promise<{ topics: string[]; keywords: string[] }> {
  const prompt = `You extract study topics and keywords from the official VTU syllabus for ONE subject only.

Subject: ${subjectName}

Official syllabus text:
"""
${syllabusText}
"""

Rules:
1. Extract concrete topics, subtopics, chapters, and module names into "topics".
2. Extract important concepts, techniques, algorithms, and terms into "keywords".
3. Prefer short, searchable phrases (2-6 words). Do not invent content that is not in the syllabus.
4. Stay relevant to "${subjectName}" only.
5. Deduplicate near-identical phrases.
6. Return only the JSON fields.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        ...thinkingConfigFor(model, thinkingLevel),
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: EXTRACT_SCHEMA,
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini extraction failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  const payload = await res.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned no content");
  const parsed = JSON.parse(text);
  return {
    topics: cleanTerms(parsed?.topics),
    keywords: cleanTerms(parsed?.keywords),
  };
}

/**
 * Generates the 40 predicted questions for a subject + syllabus using the exact same
 * syllabus-search algorithm (Gemini term extraction + lexical & semantic retrieval +
 * union-find deduplication + fair 8-per-module / 40-total selection).
 */
export async function generateSyllabusPredicted40Questions(params: {
  db: any;
  geminiKey: string;
  model: string;
  thinkingLevel: string;
  subject: { id: string; university_id: string; canonical_name: string; full_name: string };
  syllabus: SyllabusSchemeMatch | null;
}): Promise<{
  questions: any[];
  extractedTopics: string[];
  extractedKeywords: string[];
  retrievalInfo: RetrievalInfo | null;
}> {
  const { db, geminiKey, model, thinkingLevel, subject, syllabus } = params;
  const subjectName = subject.full_name || subject.canonical_name;

  const { data: topics, error: topicError } = await db
    .from("topic")
    .select("id, name, subject_id, unit_number")
    .eq("subject_id", subject.id)
    .eq("is_active", true);
  if (topicError) throw new Error(topicError.message);

  const topicRows = (topics ?? []) as { id: string; name: string; unit_number?: number | null }[];
  if (topicRows.length === 0) {
    return { questions: [], extractedTopics: [], extractedKeywords: [], retrievalInfo: null };
  }

  const topicIds = topicRows.map((t) => t.id);
  const topicNameById = new Map(topicRows.map((t) => [t.id, t.name]));
  const topicModuleById = new Map(topicRows.map((t) => [t.id, Number(t.unit_number) || 0]));

  const { data: questions, error: questionError } = await db
    .from("question")
    .select(
      "id, question_text, content, marks, question_type, difficulty, concept, keywords, occurrence_count, ai_importance_score, topic_id, university_id",
    )
    .in("topic_id", topicIds)
    .eq("university_id", subject.university_id)
    .eq("is_active", true)
    .order("occurrence_count", { ascending: false })
    .limit(800);
  if (questionError) throw new Error(questionError.message);

  const allQuestions: MatchedQuestion[] = (questions ?? []).map((q: any) => ({
    ...q,
    topic_name: topicNameById.get(q.topic_id) ?? "",
    unit_number: topicModuleById.get(q.topic_id) || null,
  }));

  const questionsByModule = new Map<number, MatchedQuestion[]>();
  for (const q of allQuestions) {
    const mod = (q.topic_id && topicModuleById.get(q.topic_id)) || 0;
    const list = questionsByModule.get(mod) ?? [];
    list.push(q);
    questionsByModule.set(mod, list);
  }
  for (const list of questionsByModule.values()) {
    list.sort(
      (a, b) =>
        (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
        (Number(b.marks) || 0) - (Number(a.marks) || 0),
    );
  }

  let extractedTopics: string[] = [];
  let extractedKeywords: string[] = [];
  let searchTerms: string[] = [];
  let retrievalInfo: RetrievalInfo | null = null;
  let rankedMatchedQuestions: MatchedQuestion[] = allQuestions.slice(0, MAX_DEDUP_CANDIDATES);
  let matchedTopicIdSet = new Set<string>();

  if (syllabus?.content) {
    const syllabusText = cleanSyllabusFullText(syllabus.content);
    if (syllabusText) {
      try {
        const extracted = await extractSyllabusTermsWithGemini(
          geminiKey,
          model,
          thinkingLevel,
          subjectName,
          syllabusText,
        );
        extractedTopics = extracted.topics;
        extractedKeywords = extracted.keywords;
        searchTerms = cleanTerms([
          ...extractedTopics,
          ...extractedKeywords,
          ...[...extractedTopics, ...extractedKeywords].map((term) => expandSyllabusEquivalents(term, subjectName)),
        ]);
      } catch (err) {
        console.warn("[predicted-questions] Gemini syllabus extraction fallback:", (err as Error).message);
      }

      const matchedTopicRows = topicRows.filter((t) => anyTermOverlaps(t.name, searchTerms));
      matchedTopicIdSet = new Set(matchedTopicRows.map((t) => t.id));

      const lexicalMatched = searchTerms.length > 0
        ? allQuestions.filter((q) => {
            if (q.topic_id && matchedTopicIdSet.has(q.topic_id)) return true;
            const qKeywords = (q.keywords ?? []).map((k) => String(k));
            if (searchTerms.some((term) => anyTermOverlaps(term, qKeywords))) return true;
            const concept = q.concept ? String(q.concept) : "";
            const qText = String(q.question_text ?? q.content ?? "");
            return searchTerms.some(
              (term) =>
                (concept && termsOverlap(term, concept)) ||
                (qText && normalizeText(qText).includes(normalizeText(term))),
            );
          })
        : allQuestions;

      const semantic = await retrieveSemanticSyllabusQuestions(
        db,
        geminiKey,
        subject.id,
        subject.university_id,
        syllabusText,
        subjectName,
      );
      retrievalInfo = semantic.info;
      const allowedTopicIds = new Set(topicIds);
      const semanticCandidates = semantic.questions.filter((q) => allowedTopicIds.has(q.topic_id ?? ""));
      const merged = mergeSyllabusCandidates<MatchedQuestion>(lexicalMatched, semanticCandidates);

      rankedMatchedQuestions = merged
        .map((q) => ({
          question: {
            ...q,
            topic_name: topicNameById.get(q.topic_id ?? "") ?? q.topic_name ?? "",
            unit_number: topicModuleById.get(q.topic_id ?? "") || null,
          },
          relevance: scoreQuestionRelevance(
            { ...q, topic_name: topicNameById.get(q.topic_id ?? "") ?? "" },
            searchTerms,
            matchedTopicIdSet,
          ),
        }))
        .sort(
          (a, b) =>
            b.relevance - a.relevance ||
            (Number(b.question.marks) || 0) - (Number(a.question.marks) || 0) ||
            (Number(b.question.occurrence_count) || 0) - (Number(a.question.occurrence_count) || 0) ||
            (Number(b.question.ai_importance_score) || 0) - (Number(a.question.ai_importance_score) || 0),
        )
        .slice(0, MAX_DEDUP_CANDIDATES)
        .map(({ question }) => question);
    }
  }

  const selected = selectDistinctMatchedQuestions(
    rankedMatchedQuestions,
    searchTerms,
    matchedTopicIdSet,
    topicModuleById,
    questionsByModule,
  );

  const serialized = selected.map((q, idx) => ({
    id: q.id,
    rank: idx + 1,
    module_number: Number(q.unit_number ?? (q.topic_id ? topicModuleById.get(q.topic_id) : 0)) || null,
    question_text: q.question_text ?? "",
    content: q.content ?? null,
    marks: q.marks ?? 10,
    occurrence_count: Number(q.occurrence_count) || 0,
    topic_name: q.topic_name ?? "",
    difficulty: q.difficulty ?? null,
    question_type: q.question_type ?? null,
    merged_question_count: Number(q.mergedQuestionCount) || 1,
    merged_question_ids: Array.isArray(q.mergedQuestionIds) && q.mergedQuestionIds.length > 0
      ? q.mergedQuestionIds
      : [q.id],
  }));

  return {
    questions: serialized,
    extractedTopics,
    extractedKeywords,
    retrievalInfo,
  };
}
