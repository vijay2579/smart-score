export const SYLLABUS_REPORT_PREVIEW_LIMIT = 6;
export const SYLLABUS_REPORT_MAX_QUESTIONS = 40;
export const SYLLABUS_REPORT_MAX_PER_MODULE = 8;

const STOP_WORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "also", "am", "an", "and", "any", "are", "as", "at",
  "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "could", "did", "do",
  "does", "doing", "down", "during", "each", "few", "for", "from", "further", "had", "has", "have", "having", "he",
  "her", "here", "hers", "herself", "him", "himself", "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself",
  "just", "me", "more", "most", "my", "myself", "no", "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other",
  "our", "ours", "ourselves", "out", "over", "own", "same", "she", "should", "so", "some", "such", "than", "that", "the",
  "their", "theirs", "them", "themselves", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under",
  "until", "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom", "why", "will", "with",
  "would", "you", "your", "yours", "yourself", "yourselves", "module", "unit", "explain", "describe", "discuss", "write", "define",
  "using", "used", "use", "following", "following", "question", "questions",
]);

const TOKEN_PATTERN = /[a-z0-9]+/g;

function networkingSubject(subjectName: string): boolean {
  return /network|communication|internet/i.test(subjectName);
}

/** DLL is expanded only for networking subjects; in other subjects it stays literal. */
export function expandNetworkingTerms(text: string, subjectName: string): string {
  if (!networkingSubject(subjectName)) return text;
  return text.replace(/\bData\s+Link\s+Layer\b(?:\s*\(\s*DLL\s*\))?|\bDLL\b/gi, "Data Link Layer DLL");
}

export function tokenizeReportText(text: string): string[] {
  return [...new Set((text.toLowerCase().match(TOKEN_PATTERN) ?? [])
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token)))];
}

export function reportSearchTerms(text: string, subjectName: string): string[] {
  return tokenizeReportText(expandNetworkingTerms(text, subjectName).slice(0, 8000));
}

type ReportQuestion = {
  id: string;
  question_text?: string | null;
  content?: unknown;
  concept?: string | null;
  keywords?: unknown;
  occurrence_count?: number | null;
  marks?: number | null;
  topic_id?: string | null;
  topic_name?: string | null;
  unit_number?: number | null;
  [key: string]: unknown;
};

type RankedQuestion = { row: ReportQuestion; score: number; normalizedText: string };

function textValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.filter((item) => typeof item === "string").join(" ");
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return [record.stem, record.context, record.instruction]
      .filter((item): item is string => typeof item === "string")
      .join(" ");
  }
  return "";
}

function fieldTokens(value: unknown): Set<string> {
  return new Set(tokenizeReportText(textValue(value)));
}

function scoreField(terms: string[], value: unknown, weight: number): number {
  const tokens = fieldTokens(value);
  return terms.reduce((score, term) => score + (tokens.has(term) ? weight : 0), 0);
}

function normalizedQuestionText(row: ReportQuestion): string {
  return tokenizeReportText(`${textValue(row.question_text)} ${textValue(row.content)}`).join(" ");
}

function rankQuestion(row: ReportQuestion, terms: string[]): RankedQuestion | null {
  if (!row || typeof row.id !== "string" || !row.id) return null;
  const topicScore = scoreField(terms, row.topic_name, 6);
  const conceptScore = scoreField(terms, row.concept, 4);
  const keywordScore = scoreField(terms, row.keywords, 4);
  const wordingScore = scoreField(terms, `${textValue(row.question_text)} ${textValue(row.content)}`, 1);
  const score = topicScore + conceptScore + keywordScore + wordingScore;
  if (score <= 0) return null;
  const normalizedText = normalizedQuestionText(row);
  return { row, score, normalizedText };
}

function compareRanked(left: RankedQuestion, right: RankedQuestion): number {
  return right.score - left.score ||
    (Number(right.row.occurrence_count) || 0) - (Number(left.row.occurrence_count) || 0) ||
    (Number(right.row.marks) || 0) - (Number(left.row.marks) || 0) ||
    String(left.row.id).localeCompare(String(right.row.id));
}

/**
 * Select only real lexical matches. There is deliberately no module top-up: a
 * module cap can reduce the result, but this helper never invents matches.
 */
export function selectSyllabusReportQuestions(rows: ReportQuestion[], text: string, subjectName: string): ReportQuestion[] {
  const terms = reportSearchTerms(text, subjectName);
  if (terms.length === 0) return [];

  const bestById = new Map<string, RankedQuestion>();
  for (const row of rows) {
    const ranked = rankQuestion(row, terms);
    if (!ranked) continue;
    const existing = bestById.get(row.id);
    if (!existing || compareRanked(ranked, existing) < 0) bestById.set(row.id, ranked);
  }

  // Canonical question IDs are the primary identity; exact normalized wording
  // is also grouped so a malformed duplicate bank row cannot inflate the set.
  const bestByText = new Map<string, RankedQuestion>();
  for (const ranked of bestById.values()) {
    const key = ranked.normalizedText || `id:${ranked.row.id}`;
    const existing = bestByText.get(key);
    if (!existing || compareRanked(ranked, existing) < 0) bestByText.set(key, ranked);
  }

  const moduleCounts = new Map<number, number>();
  const selected: RankedQuestion[] = [];
  for (const ranked of [...bestByText.values()].sort(compareRanked)) {
    if (selected.length >= SYLLABUS_REPORT_MAX_QUESTIONS) break;
    const module = Number.isFinite(Number(ranked.row.unit_number)) && Number(ranked.row.unit_number) >= 0
      ? Number(ranked.row.unit_number)
      : 0;
    const count = moduleCounts.get(module) ?? 0;
    if (count >= SYLLABUS_REPORT_MAX_PER_MODULE) continue;
    moduleCounts.set(module, count + 1);
    selected.push(ranked);
  }
  return selected.map((entry) => entry.row);
}
