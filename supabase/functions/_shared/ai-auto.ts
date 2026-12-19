// "Auto" mode: pick the most cost-effective model plan from measured history.
//
// Evidence used (staging, Dec 2026, first-year VTU papers):
//   - gemini-3.1-flash-lite finds the same questions as Gemini 4 Hydrogen on
//     short/calculation papers (~7x cheaper, ~2x faster) but paraphrases long
//     instruction-style questions (writing/health/theory papers: 62-82% match).
//   - Gemini 4 Hydrogen keeps exact wording; ~50-100s per paper on the free
//     150s wall clock, so a cheap pass + Hydrogen re-read only fits on small
//     papers.
//   - Gemini Helium: same price as Hydrogen, no token savings -> never used.
// deno-lint-ignore-file no-explicit-any
import type { AiSettings, QuestionExtractionSettings } from "./ai-settings.ts";

export const AUTO_CHEAP_MODEL = "gemini-3.1-flash-lite";
export const AUTO_PRIMARY_MODEL = "gemini-4-hydrogen";
export const AUTO_FALLBACK_MODEL = "gemini-4-neon";
export const AUTO_HELPER_MODEL = "gemini-4-hydrogen";
export const AUTO_RECITATION_MODEL = "gemini-2.5-flash";
export const AUTO_HEADER_MODEL = "gemini-3.1-flash-lite";
export const AUTO_HEADER_FALLBACK_MODEL = "gemini-4-hydrogen";
/** Report generation (long, student-facing text) always needs exact wording. */
export const AUTO_REPORT_MODEL = "gemini-4-hydrogen";
export const AUTO_REPORT_THINKING = "low";
/** Papers up to this many pages can afford a cheap pass + strong re-read. */
export const AUTO_MAX_CHEAP_PAGES = 5;
/** Cheap results accepted on at least this share of recent runs -> keep trying cheap first. */
export const AUTO_MIN_CHEAP_ACCEPT_RATE = 0.75;
export const AUTO_HISTORY_WINDOW = 10;

export type ExtractionPlan = {
  cheapFirst: boolean;
  cheapModel: string;
  primaryModel: string;
  fallbackModel: string;
  escalateModel: string;
  helperModel: string;
  thinking: string;
  recitation: string;
  reason: string;
};

export type SubjectHistory = {
  /** Recent papers of this subject where the cheap model was tried. */
  cheapRuns: number;
  /** Of those, papers where the cheap result passed every check. */
  cheapAccepted: number;
  /** Papers where the cheap pass hit the wall-clock budget (low_quality flag). */
  lowQualityFlags: number;
  /** Papers where a strong re-read was needed (missing numbers/sub-parts/wording). */
  escalations: number;
  /** Median pages of recent papers of this subject (0 = unknown). */
  medianPages: number;
};

export const EMPTY_HISTORY: SubjectHistory = {
  cheapRuns: 0,
  cheapAccepted: 0,
  lowQualityFlags: 0,
  escalations: 0,
  medianPages: 0,
};

export function subjectKeywords(list: string): string[] {
  return list.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
}

export function decideExtractionPlan(input: {
  subjectText: string;
  pageCount: number;
  history: SubjectHistory;
  settings: QuestionExtractionSettings;
}): ExtractionPlan {
  const base: ExtractionPlan = {
    cheapFirst: false,
    cheapModel: AUTO_CHEAP_MODEL,
    primaryModel: AUTO_PRIMARY_MODEL,
    fallbackModel: AUTO_FALLBACK_MODEL,
    escalateModel: AUTO_PRIMARY_MODEL,
    helperModel: AUTO_HELPER_MODEL,
    thinking: "low",
    recitation: AUTO_RECITATION_MODEL,
    reason: "",
  };
  const keywords = subjectKeywords(input.settings.alwaysPrimarySubjects);
  const subjectLower = input.subjectText.toLowerCase();
  const keyword = keywords.find((k) => subjectLower.includes(k));
  if (keyword) {
    return { ...base, reason: `text-heavy subject (matches "${keyword}") — exact wording needed` };
  }

  const h = input.history;
  const maxPages = Math.max(input.pageCount, Math.round(h.medianPages || 0));
  if (maxPages > AUTO_MAX_CHEAP_PAGES) {
    return { ...base, reason: `${maxPages}-page paper leaves no time for a strong re-read on the 150s limit` };
  }
  if (h.cheapRuns > 0) {
    const acceptRate = h.cheapAccepted / h.cheapRuns;
    if (acceptRate < AUTO_MIN_CHEAP_ACCEPT_RATE || h.lowQualityFlags > 0) {
      return {
        ...base,
        reason: `this subject's cheap results needed re-reading (${h.cheapAccepted}/${h.cheapRuns} accepted)`,
      };
    }
  }
  return {
    ...base,
    cheapFirst: true,
    reason: h.cheapRuns > 0
      ? `cheap model accepted on ${h.cheapAccepted}/${h.cheapRuns} recent papers of this subject`
      : input.pageCount > 0
        ? `${input.pageCount}-page paper, no history yet — try cheap first and check the result`
        : `page count unknown, no history yet — try cheap first and check the result`,
  };
}

/** Decision to store alongside each extraction so history can be measured. */
export type ExtractionOutcome = "cheap-accepted" | "escalated" | "low-quality-skipped" | "primary";

/** Report-style features: long generated text where wording matters. */
export function autoReportPlan(): { model: string; thinkingLevel: string } {
  return { model: AUTO_REPORT_MODEL, thinkingLevel: AUTO_REPORT_THINKING };
}

export function autoHeaderPlan(): { primary: string; fallback: string } {
  return { primary: AUTO_HEADER_MODEL, fallback: AUTO_HEADER_FALLBACK_MODEL };
}

export type FeatureMode = "auto" | "manual";

/** Model to actually call for a report feature under the current settings. */
export function resolveReportModel<K extends "questionComparison" | "syllabusReport" | "predictionReport" | "modelQuestionPaper">(
  ai: AiSettings,
  key: K,
): { model: string; thinkingLevel: string; mode: FeatureMode } {
  const setting = ai[key];
  if (setting.mode === "auto") return { ...autoReportPlan(), mode: "auto" };
  return { model: setting.model, thinkingLevel: setting.thinkingLevel, mode: "manual" };
}

export function resolveHeaderModels(ai: AiSettings): { models: string[]; mode: FeatureMode } {
  if (ai.headerRead.mode === "auto") {
    const plan = autoHeaderPlan();
    return { models: [plan.primary, plan.fallback], mode: "auto" };
  }
  return { models: [ai.headerRead.model], mode: "manual" };
}

/** SQL-free summary of `ai_extraction_result` rows for one subject. */
export function summarizeHistory(rows: any[]): SubjectHistory {
  const h: SubjectHistory = { ...EMPTY_HISTORY };
  const pages: number[] = [];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    const paperId = String(row.question_paper_id ?? "");
    if (seen.has(paperId)) continue; // one outcome per paper (latest run first)
    seen.add(paperId);
    const outcome = row.raw_response?.decision?.outcome as string | undefined;
    const usedCheap = row.raw_response?.decision?.usedCheap === true;
    if (usedCheap) {
      h.cheapRuns += 1;
      if (outcome === "cheap-accepted") h.cheapAccepted += 1;
      if (outcome === "low-quality-skipped") h.lowQualityFlags += 1;
      if (outcome === "escalated") h.escalations += 1;
    }
    const p = Number(row.raw_response?.decision?.pageCount ?? 0);
    if (p > 0) pages.push(p);
    if (seen.size >= AUTO_HISTORY_WINDOW) break;
  }
  if (pages.length) {
    const sorted = [...pages].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    h.medianPages = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return h;
}
