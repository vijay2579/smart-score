// Pure, deterministic rules shared by parse-question-paper and
// handle-paper-upload (and tested directly under Node).

export const DEFAULT_MAX_QUESTION_MARKS = 200;
export const DEFAULT_MAX_QUESTION_NUMBER = 1_000;

export class NonRetryableProcessingError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly retryable = false;

  constructor(code: string, message: string, httpStatus = 422) {
    super(message);
    this.name = "NonRetryableProcessingError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type QuestionNumberParts = {
  main: number;
  subPart: string | null;
};

/** undefined means invalid; null is the explicitly supported unscored value. */
export function normalizeMarks(
  raw: unknown,
  maxQuestionMarks: number = DEFAULT_MAX_QUESTION_MARKS,
): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== "number" && !(typeof raw === "string" && raw.trim())) return undefined;
  const marks = Number(raw);
  return Number.isFinite(marks) && Number.isInteger(marks) && marks > 0 && marks <= maxQuestionMarks
    ? marks
    : undefined;
}

/**
 * Parse and canonicalize a printed question number into a single consistent
 * form without "Q." / "Question" prefixes or punctuation:
 *   "Q.4a" -> "4a", "Q. 5 (b)." -> "5b", "Question 10 c" -> "10c", "7" -> "7"
 */
export function normalizeQuestionNumber(
  raw: unknown,
  maxQuestionNumber: number = DEFAULT_MAX_QUESTION_NUMBER,
): string | null {
  if (typeof raw === "number" && (!Number.isFinite(raw) || !Number.isInteger(raw))) return null;
  const value = String(raw ?? "").trim();
  const match = value.match(/^(?:Q(?:uestion)?[.\s:]*)?(\d{1,4})(?:\s*[.(\-]?\s*([a-z]{1,8})[).]?)?\.?$/i);
  if (!match || !match[1]) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number <= 0 || number > maxQuestionNumber) {
    return null;
  }
  const subPart = match[2] ? match[2].toLowerCase() : "";
  return `${number}${subPart}`;
}

export function canonicalQuestionNumberKey(
  raw: unknown,
  maxQuestionNumber: number = DEFAULT_MAX_QUESTION_NUMBER,
): string {
  const canonical = normalizeQuestionNumber(raw, maxQuestionNumber);
  if (canonical) return canonical;
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^q(?:uestion)?[.\s:]*/, "")
    .replace(/[\s.()\-]/g, "");
}

export function extractQuestionNumberParts(
  raw: unknown,
  maxQuestionNumber: number = DEFAULT_MAX_QUESTION_NUMBER,
): QuestionNumberParts | null {
  const canonical = normalizeQuestionNumber(raw, maxQuestionNumber);
  if (!canonical) return null;
  const match = canonical.match(/^(\d+)([a-z]*)$/);
  if (!match) return null;
  return {
    main: parseInt(match[1], 10),
    subPart: match[2] ? match[2] : null,
  };
}

export function extractMainQuestionNumber(
  raw: unknown,
  maxQuestionNumber: number = DEFAULT_MAX_QUESTION_NUMBER,
): number | null {
  return extractQuestionNumberParts(raw, maxQuestionNumber)?.main ?? null;
}

export function findMissingWholeNumbers(questions: any[]): number[] {
  const present = new Set<number>();
  for (const q of questions) {
    const main = extractMainQuestionNumber(q?.question_number);
    if (main !== null) present.add(main);
  }
  if (present.size === 0) return [];

  const maxN = Math.max(...present);
  const missing: number[] = [];
  for (let n = 1; n <= maxN; n++) {
    if (!present.has(n)) missing.push(n);
  }
  return missing;
}

export function findMissingSubParts(questions: any[]): string[] {
  const lettersByMain = new Map<number, Set<string>>();
  for (const q of questions) {
    const parts = extractQuestionNumberParts(q?.question_number);
    if (!parts || !parts.subPart || parts.subPart.length !== 1) continue;
    const set = lettersByMain.get(parts.main) ?? new Set<string>();
    set.add(parts.subPart);
    lettersByMain.set(parts.main, set);
  }
  const missing: string[] = [];
  const mains = Array.from(lettersByMain.keys()).sort((a, b) => a - b);
  for (const main of mains) {
    const letters = Array.from(lettersByMain.get(main)!).sort();
    const maxCode = letters[letters.length - 1].charCodeAt(0);
    for (let code = 97; code <= maxCode; code++) {
      const l = String.fromCharCode(code);
      if (!letters.includes(l)) missing.push(`${main}${l}`);
    }
    const other = lettersByMain.get(main + 1);
    if (main % 2 === 1 && other) {
      const otherLetters = Array.from(other);
      for (const l of letters) if (!otherLetters.includes(l)) missing.push(`${main + 1}${l}`);
      for (const l of otherLetters) if (!letters.includes(l)) missing.push(`${main}${l}`);
    }
  }
  return Array.from(new Set(missing));
}

export function mergeQuestionsByNumber<T extends Record<string, any>>(
  allQuestions: T[],
  mergeEntry: (existing: T, incoming: T) => T,
  onWarn?: (message: string) => void,
): T[] {
  const byNumber = new Map<string, T>();

  for (const rawQ of allQuestions) {
    const canonical = normalizeQuestionNumber(rawQ?.question_number);
    const q: T = canonical && rawQ.question_number !== canonical
      ? { ...rawQ, question_number: canonical }
      : rawQ;
    const key = canonicalQuestionNumberKey(q?.question_number);
    if (!key) {
      byNumber.set(`__anon_${byNumber.size}`, q);
      continue;
    }

    const existing = byNumber.get(key);
    if (!existing) {
      byNumber.set(key, q);
      continue;
    }

    const existingMarks = normalizeMarks(existing.marks);
    const incomingMarks = normalizeMarks(q.marks);

    // If one fragment is missing marks (null) and the other has valid printed
    // marks, merge them and preserve the valid mark rather than manufacturing a
    // conflict.
    if (existingMarks === incomingMarks || existingMarks === null || incomingMarks === null) {
      const resolvedMarks = existingMarks ?? incomingMarks ?? null;
      onWarn?.(
        `WARNING: duplicate question number ${q.question_number}; merging page fragments using the richer entry (marks=${resolvedMarks})`,
      );
      const merged = mergeEntry(existing, q);
      byNumber.set(key, {
        ...merged,
        question_number: canonical ?? merged.question_number,
        marks: resolvedMarks,
      });
      continue;
    }

    // Two non-null, disagreeing mark allocations: preserve both so the
    // dedicated conflict reconciliation step can inspect and resolve or fail.
    onWarn?.(
      `WARNING: question ${q.question_number} repeated with different marks (${existing.marks} vs ${q.marks}); keeping both entries for reconciliation`,
    );
    byNumber.set(`${key}__duplicate_${byNumber.size}`, q);
  }

  return Array.from(byNumber.values());
}

export type MarkConflictGroup = {
  key: string;
  indices: number[];
  entries: any[];
  distinctMarks: number[];
  pages: number[];
};

export function findConflictingMarkGroups(questions: any[]): MarkConflictGroup[] {
  const grouped = new Map<string, { indices: number[]; entries: any[] }>();
  questions.forEach((q, idx) => {
    const key = canonicalQuestionNumberKey(q?.question_number);
    if (!key) return;
    const bucket = grouped.get(key) ?? { indices: [], entries: [] };
    bucket.indices.push(idx);
    bucket.entries.push(q);
    grouped.set(key, bucket);
  });

  const conflicts: MarkConflictGroup[] = [];
  for (const [key, bucket] of grouped.entries()) {
    if (bucket.entries.length < 2) continue;
    const marksSet = new Set<number>();
    const pagesSet = new Set<number>();
    for (const entry of bucket.entries) {
      const m = normalizeMarks(entry.marks);
      if (typeof m === "number") marksSet.add(m);
      const p = Number(entry._source_page);
      if (Number.isInteger(p) && p > 0) pagesSet.add(p);
    }
    if (marksSet.size > 1) {
      conflicts.push({
        key,
        indices: bucket.indices,
        entries: bucket.entries,
        distinctMarks: Array.from(marksSet).sort((a, b) => a - b),
        pages: Array.from(pagesSet).sort((a, b) => a - b),
      });
    }
  }
  return conflicts;
}

/**
 * Pick a deterministic fallback mark when a repeated question number carries
 * conflicting marks across pages: returns the modal (most frequent) valid
 * integer mark, breaking ties by first-seen order. Returns null if no entry
 * has a valid integer mark.
 */
export function pickFallbackMark(entries: any[]): number | null {
  const counts = new Map<number, number>();
  let first: number | null = null;
  for (const entry of entries) {
    const m = normalizeMarks(entry?.marks);
    if (typeof m !== "number") continue;
    if (first === null) first = m;
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  if (first === null) return null;
  let best = first;
  let bestCount = 0;
  for (const [mark, count] of counts.entries()) {
    if (count > bestCount) {
      best = mark;
      bestCount = count;
    }
  }
  return best;
}

export type MarkGroupSumAnomaly = {
  mainNumber: number;
  sum: number;
  expectedSum: number;
  questions: { index: number; questionNumber: string; marks: number; sourcePage: number | null }[];
  pages: number[];
};

/**
 * Detect main question groups whose sub-part marks sum to an unexpected total
 * compared to the paper's own modal main-question group total (e.g., 22 vs 20
 * on standard 100-mark VTU papers where Q1..Q10 each total 20 marks).
 */
export function detectMarkGroupSumAnomalies(questions: any[]): {
  expectedSum: number | null;
  anomalies: MarkGroupSumAnomaly[];
} {
  const byMain = new Map<
    number,
    { index: number; questionNumber: string; marks: number | null | undefined; sourcePage: number | null }[]
  >();

  questions.forEach((q, index) => {
    const main = extractMainQuestionNumber(q?.question_number);
    if (main === null) return;
    const list = byMain.get(main) ?? [];
    const p = Number(q?._source_page);
    list.push({
      index,
      questionNumber: canonicalQuestionNumberKey(q?.question_number) || String(q?.question_number ?? ""),
      marks: normalizeMarks(q?.marks),
      sourcePage: Number.isInteger(p) && p > 0 ? p : null,
    });
    byMain.set(main, list);
  });

  const completeGroups: {
    mainNumber: number;
    sum: number;
    questions: { index: number; questionNumber: string; marks: number; sourcePage: number | null }[];
  }[] = [];

  for (const [mainNumber, items] of byMain.entries()) {
    if (items.length === 0) continue;
    if (items.some((item) => typeof item.marks !== "number")) continue;
    const typed = items as { index: number; questionNumber: string; marks: number; sourcePage: number | null }[];
    const sum = typed.reduce((acc, item) => acc + item.marks, 0);
    completeGroups.push({ mainNumber, sum, questions: typed });
  }

  if (completeGroups.length < 4) {
    return { expectedSum: null, anomalies: [] };
  }

  const freq = new Map<number, number>();
  for (const g of completeGroups) {
    freq.set(g.sum, (freq.get(g.sum) ?? 0) + 1);
  }
  let modalSum = 0;
  let modalCount = 0;
  for (const [sum, count] of freq.entries()) {
    if (count > modalCount || (count === modalCount && sum > modalSum)) {
      modalSum = sum;
      modalCount = count;
    }
  }

  if (modalSum < 5 || modalCount < 3 || modalCount < Math.ceil(completeGroups.length * 0.5)) {
    return { expectedSum: null, anomalies: [] };
  }

  const anomalies: MarkGroupSumAnomaly[] = [];
  for (const g of completeGroups.sort((a, b) => a.mainNumber - b.mainNumber)) {
    if (g.sum === modalSum) continue;
    const pages = Array.from(
      new Set(g.questions.map((q) => q.sourcePage).filter((p): p is number => p !== null)),
    ).sort((a, b) => a - b);
    anomalies.push({
      mainNumber: g.mainNumber,
      sum: g.sum,
      expectedSum: modalSum,
      questions: g.questions,
      pages,
    });
  }

  return { expectedSum: modalSum, anomalies };
}

export type KnownTopicSummary = {
  name: string;
  unit_number?: number | null;
  is_active?: boolean | null;
};

/**
 * Guarantee every question has a non-empty topic_name before calling
 * process_question_paper so the DB NOT NULL constraint on question.topic_id
 * can never fail due to an omitted recovery/LLM topic.
 */
export function ensureQuestionTopics(
  questions: any[],
  knownTopics: KnownTopicSummary[] = [],
): { inherited: string[]; fallback: string[] } {
  const activeTopics = knownTopics.filter((t) => t && t.is_active !== false && typeof t.name === "string" && t.name.trim());
  const siblingTopicByMain = new Map<number, { name: string; unit: number | null }>();

  for (const q of questions) {
    const trimmed = typeof q?.topic_name === "string" ? q.topic_name.trim().slice(0, 150) : "";
    if (trimmed) {
      q.topic_name = trimmed;
      const main = extractMainQuestionNumber(q.question_number);
      if (main !== null && !siblingTopicByMain.has(main)) {
        siblingTopicByMain.set(main, {
          name: trimmed,
          unit: typeof q.topic_unit_number === "number" ? q.topic_unit_number : null,
        });
      }
    } else {
      q.topic_name = null;
    }
  }

  const inherited: string[] = [];
  const fallback: string[] = [];

  for (const q of questions) {
    if (q.topic_name) continue;
    const qLabel = canonicalQuestionNumberKey(q.question_number) || String(q.question_number ?? "unknown");
    const main = extractMainQuestionNumber(q.question_number);

    // 1. Prefer a sibling sub-part from the same main question (e.g. 5b -> 5a).
    if (main !== null && siblingTopicByMain.has(main)) {
      const sibling = siblingTopicByMain.get(main)!;
      q.topic_name = sibling.name;
      if (q.topic_unit_number == null && sibling.unit != null) {
        q.topic_unit_number = sibling.unit;
      }
      inherited.push(qLabel);
      continue;
    }

    // 2. Infer VTU module number (Q1-2 -> Module 1, ..., Q9-10 -> Module 5).
    const inferredUnit =
      typeof q.topic_unit_number === "number" && q.topic_unit_number >= 1 && q.topic_unit_number <= 20
        ? q.topic_unit_number
        : main !== null && main >= 1 && main <= 10
          ? Math.ceil(main / 2)
          : null;

    if (inferredUnit !== null && q.topic_unit_number == null) {
      q.topic_unit_number = inferredUnit;
    }

    // 3. Reuse a known topic for that unit when unambiguous, otherwise assign
    //    a deterministic fallback name so persistence never fails on NULL topic_id.
    const unitMatches = inferredUnit !== null
      ? activeTopics.filter((t) => Number(t.unit_number) === inferredUnit)
      : [];
    if (unitMatches.length === 1) {
      q.topic_name = unitMatches[0].name.trim().slice(0, 150);
    } else {
      const namedModuleTopic = inferredUnit !== null
        ? unitMatches.find((t) => new RegExp(`\\bmodule\\s*${inferredUnit}\\b`, "i").test(t.name))
        : undefined;
      if (namedModuleTopic) {
        q.topic_name = namedModuleTopic.name.trim().slice(0, 150);
      } else {
        q.topic_name = inferredUnit !== null ? `Module ${inferredUnit} - General` : "General / Unclassified";
      }
    }
    fallback.push(qLabel);
  }

  return { inherited, fallback };
}

export type ErrorClassification = {
  nonRetryable: boolean;
  code: string;
  httpStatus: number;
};

const DETERMINISTIC_DB_CODES = new Set([
  "22001", "22003", "22007", "22023", "22P02",
  "23502", "23503", "23505", "23514",
]);

const NON_RETRYABLE_MESSAGE_PATTERNS: { code: string; pattern: RegExp }[] = [
  { code: "marks_conflict", pattern: /conflicting marks for repeated question/i },
  { code: "missing_topic", pattern: /missing_topic_for_question|null value in column "topic_id"|violates not-null constraint/i },
  { code: "invalid_question_payload", pattern: /refusing to persist a question with invalid|question has invalid marks/i },
  { code: "invalid_pdf", pattern: /downloaded pdf is empty|pdf exceeds|mime type is missing|not a supported pdf type|neither storage_path nor file_name|paper not found/i },
  { code: "db_constraint_violation", pattern: /violates (?:not-null|check|foreign key|unique) constraint|invalid input syntax for type/i },
];

export function isDeterministicDbError(err: { code?: unknown; message?: unknown } | null | undefined): boolean {
  if (!err) return false;
  if (typeof err.code === "string" && DETERMINISTIC_DB_CODES.has(err.code.toUpperCase())) return true;
  const msg = typeof err.message === "string" ? err.message : "";
  return NON_RETRYABLE_MESSAGE_PATTERNS.some((entry) => entry.pattern.test(msg));
}

export function classifyProcessingError(err: unknown): ErrorClassification {
  if (err instanceof NonRetryableProcessingError) {
    return { nonRetryable: true, code: err.code, httpStatus: err.httpStatus };
  }
  const errObj = err as { name?: string; message?: string; code?: string } | null | undefined;
  const name = errObj?.name ?? "";
  const msg = errObj?.message ?? String(err ?? "");

  if (name === "PaperProcessingTimeout") {
    return { nonRetryable: true, code: "timeout", httpStatus: 504 };
  }
  if (name === "PaperProcessingLimitError") {
    return { nonRetryable: true, code: "limit_exceeded", httpStatus: 422 };
  }
  if (typeof errObj?.code === "string" && DETERMINISTIC_DB_CODES.has(errObj.code.toUpperCase())) {
    return { nonRetryable: true, code: `db_${errObj.code.toLowerCase()}`, httpStatus: 422 };
  }
  for (const entry of NON_RETRYABLE_MESSAGE_PATTERNS) {
    if (entry.pattern.test(msg)) {
      return { nonRetryable: true, code: entry.code, httpStatus: 422 };
    }
  }
  return { nonRetryable: false, code: "transient_error", httpStatus: 500 };
}

/**
 * Caller-side retry policy for handle-paper-upload -> parse-question-paper.
 * Stops immediately on deterministic errors (4xx, 422, retryable:false, or
 * bare 500s that do not explicitly signal retryable:true).
 */
export function shouldRetryParseTriggerResponse(status: number, body: unknown): boolean {
  const rec = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;

  if (rec && rec.retryable === false) return false;
  if (status >= 200 && status < 300) return false;
  if (status >= 400 && status < 500 && status !== 429) return false;
  if (status === 500) return rec?.retryable === true;
  return [429, 502, 503, 504, 546].includes(status);
}
