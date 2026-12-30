// ============================================================
// Supabase Edge Function: parse-question-paper
// Path: supabase/functions/parse-question-paper/index.ts
//
// CURRENT SCOPE: EXTRACTION + SEMANTIC DEDUP. No AI solution
// generation yet (deferred, same as before).
//
// Multi-page PDFs are split with pdf-lib and sent to Gemini one page
// at a time — sending the whole PDF often caused questions on pages 2+
// to be skipped.
//
// On any processing error, the whole pipeline is retried once
// (after a 5s pause). After each paper is handled (success or
// intentional skip), we wait 5s before responding.
// ============================================================

import { GoogleGenerativeAI } from "npm:@google/generative-ai";
import { createClient } from "npm:@supabase/supabase-js";
import { PDFDocument } from "npm:pdf-lib";
import { AI_SETTINGS_DEFAULTS, loadAiSettings, type AiSettings, type QuestionExtractionSettings } from "../_shared/ai-settings.ts";
import { decideExtractionPlan, summarizeHistory, type ExtractionOutcome, type ExtractionPlan, type SubjectHistory } from "../_shared/ai-auto.ts";
import {
  NonRetryableProcessingError,
  canonicalQuestionNumberKey as canonicalQuestionNumberKeyShared,
  classifyProcessingError,
  detectMarkGroupSumAnomalies,
  ensureQuestionTopics,
  extractMainQuestionNumber,
  extractQuestionNumberParts,
  findConflictingMarkGroups,
  findMissingSubParts as findMissingSubPartsShared,
  findMissingWholeNumbers as findMissingWholeNumbersShared,
  isDeterministicDbError,
  mergeQuestionsByNumber as mergeQuestionsByNumberShared,
  normalizeMarks as normalizeMarksShared,
  normalizeQuestionNumber as normalizeQuestionNumberShared,
  pickFallbackMark,
  type MarkGroupSumAnomaly,
} from "../_shared/paper-processing-rules.ts";

// ── Paper issue recording (self-contained for single-file deploy) ──
type PaperIssueStage = "upload" | "extraction";
// "flagged" is NON-blocking — the paper still completes with whatever
// questions WERE extracted; see buildPageExtractionBlockedIssue.
type PaperIssueOutcome = "rejected" | "failed" | "skipped" | "flagged";

type PaperIssueCode =
  | "low_quality_extraction"
  | "subject_mismatch"
  | "header_unreadable"
  | "invalid_storage_path"
  | "duplicate_paper"
  | "subject_not_configured"
  | "upload_failed"
  | "parse_trigger_failed"
  | "duplicate_pdf"
  | "pdf_download_failed"
  | "extraction_failed"
  | "page_extraction_blocked"
  | "question_numbers_missing"
  | "marks_conflict_resolved"
  | "marks_group_sum_anomaly"
  | "topic_fallback_assigned";

interface PaperIssueInput {
  questionPaperId?: string | null;
  storagePath: string;
  fileName?: string | null;
  stage: PaperIssueStage;
  outcome: PaperIssueOutcome;
  issueCode: PaperIssueCode;
  title: string;
  message: string;
  technicalDetail?: string | null;
  extractedMetadata?: Record<string, unknown> | null;
  folderSubjectCode?: string | null;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}

function fileNameFromPath(storagePath: string): string | null {
  const parts = storagePath.split("/");
  return parts[parts.length - 1] || null;
}

function buildExtractionIssueFromError(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  technicalDetail: string;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const detail = params.technicalDetail;
  const lower = detail.toLowerCase();

  if (lower.includes("duplicate pdf detected")) {
    return {
      questionPaperId: params.questionPaperId,
      storagePath: params.storagePath,
      fileName: params.fileName ?? fileNameFromPath(params.storagePath),
      stage: "extraction",
      outcome: "skipped",
      issueCode: "duplicate_pdf",
      title: "Duplicate PDF file",
      message:
        "This PDF has exactly the same content as a paper that was already processed. " +
        "No questions were extracted to avoid duplicates.",
      technicalDetail: detail,
      folderSubjectName: params.folderSubjectName ?? null,
      folderCanonicalName: params.folderCanonicalName ?? null,
      year: params.year ?? null,
      session: params.session ?? null,
    };
  }

  if (lower.includes("download failed") || lower.includes("object not found")) {
    return {
      questionPaperId: params.questionPaperId,
      storagePath: params.storagePath,
      fileName: params.fileName ?? fileNameFromPath(params.storagePath),
      stage: "extraction",
      outcome: "failed",
      issueCode: "pdf_download_failed",
      title: "PDF file could not be opened",
      message:
        "The system could not download this PDF from storage during question extraction. " +
        "Check that the file still exists at the listed storage path.",
      technicalDetail: detail,
      folderSubjectName: params.folderSubjectName ?? null,
      folderCanonicalName: params.folderCanonicalName ?? null,
      year: params.year ?? null,
      session: params.session ?? null,
    };
  }

  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "failed",
    issueCode: "extraction_failed",
    title: "Question extraction failed",
    message:
      "We couldn't extract questions from this PDF. The scan may be unclear, the layout may be " +
      "unsupported, or the AI service may have returned an invalid response. Check the technical " +
      "details and try uploading a clearer copy if needed.",
    technicalDetail: detail,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

// NON-blocking: one or more pages couldn't be extracted (most often
// Gemini's RECITATION block, which is often near-deterministic for a
// given page's content — retrying the whole paper rarely helps), but
// at least one OTHER page succeeded. Rather than losing every question
// on the paper because of one stubborn page, extractQuestionsFromPdfPages
// skips just that page and this records what's missing so an admin can
// try re-uploading a re-scanned version of that page, or transcribe it
// manually, without redoing the whole paper.
function buildPageExtractionBlockedIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  failedPages: { pageNumber: number; reason: string }[];
  totalPages: number;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const pageList = params.failedPages.map((p) => p.pageNumber).join(", ");
  const plural = params.failedPages.length === 1 ? "page" : "pages";
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "page_extraction_blocked",
    title: `Questions missing from ${plural} ${pageList}`,
    message:
      `Extraction succeeded overall, but ${plural} ${pageList} of ${params.totalPages} could not be read — ` +
      "questions from those pages are missing from this paper. This is usually Gemini's copyright-similarity " +
      "block on very widely-circulated past papers. Use \"Retry extraction\" on this row first — a recovery pass " +
      "with an alternate model often succeeds. If it still fails, re-upload a lightly re-scanned copy of that page " +
      "or transcribe it manually.",
    technicalDetail: params.failedPages.map((p) => `Page ${p.pageNumber}: ${p.reason}`).join(" | "),
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

// NON-blocking: extraction "succeeded" (every page returned valid JSON)
// but whole question numbers are absent from the result even after a
// targeted recovery pass — e.g. a paper with questions 1–10 where 4, 5
// and 6 never showed up. This is Gemini silently omitting part of a
// dense page (two big tables + many sub-questions is the classic
// trigger) — the per-page failure handling can't catch it because the
// call itself didn't fail. Flag it so an admin knows coverage is
// incomplete and can retry extraction or transcribe manually.
function buildQuestionNumbersMissingIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  missingNumbers: number[];
  extractedCount: number;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const list = params.missingNumbers.join(", ");
  const plural = params.missingNumbers.length === 1 ? "Question" : "Questions";
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "question_numbers_missing",
    title: `${plural} ${list} missing from extraction`,
    message:
      `Extraction completed with ${params.extractedCount} question(s), but nothing numbered ` +
      `${list} was captured — even after an automatic recovery pass. The AI most likely ` +
      `skipped part of a dense page (big tables/handwriting). Use "Retry extraction" to ` +
      `re-run this paper, or transcribe the missing questions manually.`,
    technicalDetail: `Missing whole question numbers after recovery pass: ${list}`,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

// NON-blocking: the cheap-first pass failed a quality check but there was
// not enough wall-clock budget left to re-extract the paper with the
// stronger model before the 150s edge limit. The cheap text is stored so
// the paper isn't lost; flag it so an admin reprocesses it (ideally after
// the Pro plan raises the limit).
function buildMarksConflictPickedIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  resolutions: MarksConflictResolution[];
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const list = params.resolutions
    .slice(0, 15)
    .map((r) => `${r.key}: ${r.readings.join(" vs ")} -> ${r.picked}`)
    .join("; ");
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "marks_conflict_resolved",
    title: `Marks auto-picked for ${params.resolutions.length} repeated question(s)`,
    message:
      `A repeated question number was read with different marks on different pages ` +
      `(${list}). The paper completed; one reading was kept automatically because ` +
      `question content matters more than marks. Edit the marks in the admin editor if needed.`,
    technicalDetail: `marks_conflict_resolutions:${list}`,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildLowQualityEscalationSkippedIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  reason: string;
  cheapModel: string;
  escalateModel: string;
  extractedCount: number;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "low_quality_extraction",
    title: "Extracted with the cheap model only",
    message:
      `Extraction with ${params.cheapModel} passed a warning check (${params.reason}), but re-reading with ` +
      `${params.escalateModel} would have exceeded the 150s limit. ${params.extractedCount} question(s) were ` +
      "saved with cheaper wording. Use \"Retry extraction\" to re-run this paper.",
    technicalDetail: params.reason,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildMarksGroupSumAnomalyIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  anomalies: MarkGroupSumAnomaly[];
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const summary = params.anomalies
    .map((a) => `Q${a.mainNumber}=${a.sum} (expected ${a.expectedSum})`)
    .join(", ");
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "marks_group_sum_anomaly",
    title: "Question marks group total needs review",
    message:
      `Main question mark sum(s) differed from this paper's modal group total even after verification: ${summary}. ` +
      "Please verify the printed marks column against the PDF.",
    technicalDetail: summary,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildTopicFallbackIssue(params: {
  questionPaperId: string;
  storagePath: string;
  fileName?: string | null;
  questionNumbers: string[];
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
}): PaperIssueInput {
  const list = params.questionNumbers.slice(0, 15).join(", ");
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: params.fileName ?? fileNameFromPath(params.storagePath),
    stage: "extraction",
    outcome: "flagged",
    issueCode: "topic_fallback_assigned",
    title: "Fallback topic assigned to extracted question(s)",
    message:
      `Assigned fallback module/general topic to ${params.questionNumbers.length} question(s) (${list}) because extraction omitted topic_name. ` +
      "Paper completed normally; review topic mapping if needed.",
    technicalDetail: `fallback_topics:${list}`,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

async function recordPaperIssue(supabase: any, issue: PaperIssueInput): Promise<void> {
  const { error } = await supabase.from("paper_processing_issue").insert({
    question_paper_id: issue.questionPaperId ?? null,
    storage_path: issue.storagePath,
    file_name: issue.fileName ?? fileNameFromPath(issue.storagePath),
    stage: issue.stage,
    outcome: issue.outcome,
    issue_code: issue.issueCode,
    title: issue.title,
    message: issue.message,
    technical_detail: issue.technicalDetail ? safeDiagnostic(issue.technicalDetail) : null,
    extracted_metadata: issue.extractedMetadata ?? null,
    folder_subject_code: issue.folderSubjectCode ?? null,
    folder_subject_name: issue.folderSubjectName ?? null,
    folder_canonical_name: issue.folderCanonicalName ?? null,
    year: issue.year ?? null,
    session: issue.session ?? null,
  });

  if (error) {
    console.warn(`[paper-issue] Could not record issue for ${issue.storagePath}: ${error.message}`);
  }
}

// ── model config ─────────────────────────────────────────────
// Paper processing now runs on Gemini 4 (same generation family as the
// compare-question-paper / syllabus-search functions on live, which use
// gemini-4-carbon). gemini-4-hydrogen is the fast "Flash" tier
// ($1.50 / $7.50 per 1M in/out); gemini-4-neon is the stronger Pro tier
// ($3 / $15) used only when the primary model fails or hits RECITATION.
// Both are overridable via env without a redeploy.
const PRIMARY_MODEL = Deno.env.get("GEMINI_PARSE_MODEL") ?? "gemini-4-hydrogen";
const FALLBACK_MODEL = Deno.env.get("GEMINI_PARSE_FALLBACK_MODEL") ?? "gemini-4-neon";
// ── cheap-first tier ─────────────────────────────────────────
// Cost saving: short/calculation-heavy papers come out the same on
// gemini-3.1-flash-lite (~$0.25/$1.50 per 1M, ~7x cheaper). Each paper
// is first extracted with this model, then a free quality gate checks
// the result; any paper that fails (missing question numbers, failed
// pages, mostly empty/short question text) is re-extracted with the
// PRIMARY model. Text-heavy subjects (writing/English/humanities) are
// always extracted with PRIMARY directly, because flash-lite paraphrases
// long instructions. Set GEMINI_CHEAP_FIRST=false to disable.
const CHEAP_MODEL = Deno.env.get("GEMINI_PARSE_CHEAP_MODEL") ?? "gemini-3.1-flash-lite";
const CHEAP_FIRST_ENABLED = (Deno.env.get("GEMINI_CHEAP_FIRST") ?? "true").toLowerCase() !== "false";
const TEXT_HEAVY_SUBJECT_RE = /(writing|english|communicat|kannada|hindi|sanskrit|constitution|environmental|management|entrepreneur|economics|ethics|humanit)/i;
const GATE_SHORT_TEXT_CHARS = 20;
const GATE_MAX_SHORT_TEXT_SHARE = 0.15;
// A cheap extraction whose typical question is far shorter (words) than the
// same subject's already-processed papers has most likely been paraphrased.
const GATE_BASELINE_WORDS_RATIO = 0.75;
// Cheap helper passes (visual-region detection, question-number inventory).
const HELPER_MODEL = Deno.env.get("GEMINI_PARSE_HELPER_MODEL") ?? PRIMARY_MODEL;
// Last-resort model + prompt for pages that hit RECITATION on both models
// above — a different model family with a "structured archival extraction"
// framing often gets past the copyright-similarity block on widely-shared
// VTU past papers. Override via env if Google renames models again.
const RECITATION_RECOVERY_MODEL =
  Deno.env.get("GEMINI_RECITATION_MODEL") ?? "gemini-2.5-flash";

// ── per-paper usage + cost tracking ──────────────────────────
// Gemini 4 defaults to high thinking, which is slow and billed as output.
// "low" keeps a 3-page paper comfortably inside the 150s edge wall clock.
const GEMINI4_THINKING_LEVEL = Deno.env.get("GEMINI4_THINKING_LEVEL") ?? "low";
type ModelUsage = { calls: number; inputTokens: number; outputTokens: number; thoughtTokens: number };
type UsageCollector = Map<string, ModelUsage>;
// USD per 1M tokens (Google API pricing, Dec 2026). Thoughts bill as output.
const MODEL_PRICES_USD_PER_M: Record<string, { input: number; output: number }> = {
  "gemini-4-hydrogen": { input: 1.5, output: 7.5 },
  "gemini-4-neon": { input: 3, output: 15 },
  "gemini-4-carbon": { input: 4, output: 20 },
  "gemini-3.5-flash": { input: 0.75, output: 3.75 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-embedding-001": { input: 0.15, output: 0 },
};
function priceFor(modelName: string) {
  const exact = MODEL_PRICES_USD_PER_M[modelName];
  if (exact) return exact;
  if (/embedding/.test(modelName)) return MODEL_PRICES_USD_PER_M["gemini-embedding-001"];
  if (/lite/.test(modelName)) return MODEL_PRICES_USD_PER_M["gemini-3.1-flash-lite"];
  return MODEL_PRICES_USD_PER_M["gemini-3.5-flash"];
}
// Per-paper usage collectors, so a failed run can still log its spend.
const globalUsageByPaper = new Map<string, UsageCollector>();
function createModel(genAI: GoogleGenerativeAI, modelName: string, thinkingLevel = GEMINI4_THINKING_LEVEL): any {
  if (modelName.startsWith("gemini-4")) {
    return genAI.getGenerativeModel({
      model: modelName,
      generationConfig: { thinkingConfig: { thinkingLevel } } as any,
    } as any);
  }
  return genAI.getGenerativeModel({ model: modelName });
}

// Model choices for one paper run, resolved from Admin > AI models settings.
type ExtractionModels = { primary: string; fallback: string; thinking: string; helper: string; recitation: string };
function extractionModelsFrom(ai: AiSettings): ExtractionModels {
  const q = ai.questionExtraction;
  return { primary: q.primaryModel, fallback: q.fallbackModel, thinking: q.primaryThinkingLevel, helper: q.helperModel, recitation: q.recitationRecoveryModel };
}
function recordUsage(usage: UsageCollector, modelName: string, result: any): void {
  const meta = result?.response?.usageMetadata;
  if (!meta) return;
  const entry = usage.get(modelName) ?? { calls: 0, inputTokens: 0, outputTokens: 0, thoughtTokens: 0 };
  entry.calls += 1;
  entry.inputTokens += Number(meta.promptTokenCount ?? 0);
  entry.outputTokens += Number(meta.candidatesTokenCount ?? 0);
  entry.thoughtTokens += Number(meta.thoughtsTokenCount ?? 0);
  usage.set(modelName, entry);
}
function summarizeUsage(usage: UsageCollector) {
  let inputTokens = 0, outputTokens = 0, estimatedCost = 0;
  const byModel: Record<string, any> = {};
  for (const [name, u] of usage) {
    const price = priceFor(name);
    const cost = (u.inputTokens * price.input + (u.outputTokens + u.thoughtTokens) * price.output) / 1_000_000;
    inputTokens += u.inputTokens;
    outputTokens += u.outputTokens + u.thoughtTokens;
    estimatedCost += cost;
    byModel[name] = { ...u, costUsd: Number(cost.toFixed(6)) };
  }
  return { inputTokens, outputTokens, estimatedCost: Number(estimatedCost.toFixed(6)), byModel };
}
async function recordExtractionUsage(
  supabase: any, paperId: string, usage: UsageCollector, extra: {
    questionCount: number | null;
    processingMs: number;
    modelUsed: string;
    decision?: Record<string, unknown> | null;
  },
): Promise<void> {
  if (usage.size === 0) return;
  const summary = summarizeUsage(usage);
  const { error } = await supabase.from("ai_extraction_result").insert({
    question_paper_id: paperId,
    provider: "google",
    model_name: extra.modelUsed,
    raw_response: { by_model: summary.byModel, ...(extra.decision ? { decision: extra.decision } : {}) },
    extracted_question_count: extra.questionCount,
    processing_time_ms: Math.round(extra.processingMs),
    input_tokens: summary.inputTokens,
    output_tokens: summary.outputTokens,
    estimated_cost: summary.estimatedCost,
  });
  if (error) log(`WARNING: could not record usage for ${paperId}: ${error.message}`);
  else log(`Usage for ${paperId}: in=${summary.inputTokens} out=${summary.outputTokens} cost=$${summary.estimatedCost}`);
}

const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIM = 768; // must match the `vector(768)` column in the DB
const QUESTION_IMAGES_BUCKET = "question-images";

/** Pause between retry attempts and after each paper is handled. */
const PAPER_GAP_MS = 5_000;
const MAX_ATTEMPTS = 2;
// Hard cap for one paper's processing. Papers that need more (very dense
// scans) are marked failed instead of hanging in "processing" forever, so
// they show up on the admin Reprocess page with "Retry extraction".
const MAX_PROCESSING_MS = 5 * 60_000;
class PaperProcessingTimeout extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaperProcessingTimeout";
  }
}
function withPaperDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new PaperProcessingTimeout("Processing exceeded the 5-minute limit and was stopped")),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
const MAX_PDF_BYTES = 50 * 1024 * 1024; // Match handle-paper-upload's intake limit.
const MAX_PDF_PAGES = 200;
const MAX_PAGE_BASE64_CHARS = 72 * 1024 * 1024;
const MAX_QUESTIONS = 5_000;
const MAX_QUESTION_JSON_CHARS = 128 * 1024;
const MAX_EXTRACTED_CONTENT_CHARS = 8 * 1024 * 1024;
const MAX_QUESTION_MARKS = 200;
const MAX_QUESTION_NUMBER = 1_000;
const MAX_TOPICS = 200;
const MAX_TOPIC_CONTEXT_CHARS = 16_000;
const MAX_GENERATION_ATTEMPTS = 3;
const MAX_LLM_REQUEST_MS = 90_000;
// Wall-clock budget for the cheap-first pass + a possible strong re-read.
// Free plan allows 150s per request; leave headroom for saving results.
const ESCALATION_WALL_BUDGET_MS = 135_000;
const PAGE_EXTRACT_CONCURRENCY = 4;
const MAX_LLM_OUTPUT_TOKENS = 32_768;
const MAX_RETRY_BACKOFF_MS = 30_000;
const MAX_MODEL_RESPONSE_CHARS = 512 * 1024;
const MAX_EMBEDDING_BATCH_TEXTS = 32;
const MAX_EMBEDDING_BATCH_CHARS = 24_000;
const MAX_PAGE_BITMAP_BYTES = 32 * 1024 * 1024;
const MAX_CROP_PIXELS = 16_000_000;

// ── helpers ──────────────────────────────────────────────────

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}

function log(msg: string) {
  console.log(`[parse-qp] ${new Date().toISOString()} — ${msg}`);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function safeDiagnostic(message: string): string {
  return String(message ?? "")
    .replace(/\n\s*at\s+[^\n]*/g, "")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/((?:authorization|bearer|password|secret|api[_-]?key|service[_-]?role[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9._-]{20,}\b/g, "[REDACTED]")
    .slice(0, 2_000);
}

function isModelRetiredError(err: any): boolean {
  const msg = err?.message ?? "";
  return (
    msg.includes("404") ||
    msg.toLowerCase().includes("no longer available") ||
    msg.toLowerCase().includes("not found")
  );
}

// RECITATION doesn't throw — Gemini returns a normal-looking
// response, but the candidate's finishReason is "RECITATION" and
// result.response.text() will throw or return empty because no
// usable text was actually generated. This checks for that case
// so generateWithRetry can treat it as retryable, the same way it
// already treats 429s as retryable.
function isRecitationBlock(result: any): boolean {
  const candidate = result?.response?.candidates?.[0];
  return candidate?.finishReason === "RECITATION";
}

function isRecitationError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return msg.includes("RECITATION");
}

async function isServiceAuthorized(req: Request, serviceKey: string): Promise<boolean> {
  if (!serviceKey) return false;
  const match = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  if (!match) return false;
  const encoder = new TextEncoder();
  const [actual, expected] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(match[1])),
    crypto.subtle.digest("SHA-256", encoder.encode(serviceKey)),
  ]);
  const a = new Uint8Array(actual);
  const b = new Uint8Array(expected);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function isRetryableLlmError(err: any): boolean {
  const message = String(err?.message ?? "");
  const status = Number(err?.status ?? err?.response?.status ?? 0);
  return err?.name === "AbortError" || /timed out|timeout|429|quota|resource exhausted|overloaded|fetch failed|network error|ECONNRESET|ETIMEDOUT/i.test(message) ||
    (Number.isFinite(status) && (status === 429 || status >= 500));
}

function retryBackoffMs(attempt: number): number {
  return Math.min(MAX_RETRY_BACKOFF_MS, 1_000 * Math.pow(2, Math.max(0, attempt)));
}

async function withLlmTimeout<T>(request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MAX_LLM_REQUEST_MS);
  try {
    return await request(controller.signal);
  } catch (err) {
    if (controller.signal.aborted) throw new Error("Gemini request timed out; no result was accepted");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function readModelResponse(result: any): string {
  const candidate = result?.response?.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error("Gemini output was truncated at the token limit; no partial JSON was stored");
  }
  let text: string;
  try {
    text = result.response.text();
  } catch {
    throw new Error("Gemini returned no readable JSON response");
  }
  if (typeof text !== "string" || !text.trim()) throw new Error("Gemini returned an empty response");
  if (text.length > MAX_MODEL_RESPONSE_CHARS) throw new Error("Gemini response exceeded the output-size limit");
  return text.replace(/```json|```/g, "").trim();
}

async function generateWithRetry(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  modelName: string,
  content: any[],
  maxRetries = 3,
  generationConfig: Record<string, any> = {},
  thinkingLevel: string = GEMINI4_THINKING_LEVEL,
): Promise<any> {
  const attempts = Math.min(Math.max(1, Math.floor(maxRetries)), MAX_GENERATION_ATTEMPTS);
  const config = {
    maxOutputTokens: MAX_LLM_OUTPUT_TOKENS,
    ...generationConfig,
  };
  config.maxOutputTokens = Math.min(
    MAX_LLM_OUTPUT_TOKENS,
    Math.max(256, Math.floor(Number(config.maxOutputTokens) || MAX_LLM_OUTPUT_TOKENS)),
  );

  const model = createModel(genAI, modelName, thinkingLevel);
  for (let i = 0; i < attempts; i++) {
    try {
      const result = await withLlmTimeout((signal) => model.generateContent({
        contents: [{ role: "user", parts: content }],
        generationConfig: config,
      }, { signal }));

      if (isRecitationBlock(result)) {
        if (i < attempts - 1) {
          // Google's own guidance: raise temperature and vary the
          // prompt slightly to get past RECITATION blocks. Each
          // retry nudges temperature up and appends a small unique
          // instruction so the request isn't byte-identical to the
          // one that got blocked.
          const bumpedTemp = 0.4 + i * 0.3; // 0.4, 0.7, 1.0
          log(`RECITATION block hit. Retrying with temperature=${bumpedTemp} (attempt ${i + 1}/${attempts})...`);
          config.temperature = bumpedTemp;
          content = [
            ...content,
            { text: `\n(Note: retry ${i + 2}. Do NOT change any numbers, mathematical operators (+ − × ÷ =), or fraction structure. Only adjust JSON formatting/spacing if needed.)` },
          ];
          continue;
        }
        throw new Error(
          "RECITATION: Gemini repeatedly blocked output as resembling existing copyrighted material, even after retrying with adjusted temperature. This paper may need manual extraction."
        );
      }
      recordUsage(usage, modelName, result);
      return result;
    } catch (err: any) {
      if (isRetryableLlmError(err) && i < attempts - 1) {
        const wait = retryBackoffMs(i);
        log(`Transient Gemini failure. Retrying in ${wait}ms (attempt ${i + 1}/${attempts})...`);
        await delay(wait);
        continue;
      }
      throw err;
    }
  }
}

type ModelPair = { primary: string; fallback: string; thinking: string };
const DEFAULT_MODELS: ExtractionModels = { primary: PRIMARY_MODEL, fallback: FALLBACK_MODEL, thinking: GEMINI4_THINKING_LEVEL, helper: HELPER_MODEL, recitation: RECITATION_RECOVERY_MODEL };
const strongPair = (m: ExtractionModels): ModelPair => ({ primary: m.primary, fallback: m.fallback, thinking: m.thinking });

async function generateWithModelFallback(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  content: any[],
  generationConfig: Record<string, any> = {},
  models: ModelPair = strongPair(DEFAULT_MODELS),
): Promise<{ result: any; modelUsed: string }> {
  const config = { temperature: 0.3, ...generationConfig };
  try {
    const result = await generateWithRetry(usage, genAI, models.primary, content, 3, config, models.thinking);
    return { result, modelUsed: models.primary };
  } catch (err: any) {
    if (isModelRetiredError(err) || isRecitationError(err)) {
      const reason = isRecitationError(err) ? "RECITATION block" : err.message;
      log(
        `WARNING: primary model "${models.primary}" failed (${reason}). Falling back to "${models.fallback}"...`,
      );
      const result = await generateWithRetry(usage, genAI, models.fallback, content, 3, config, models.thinking);
      return { result, modelUsed: models.fallback };
    }
    throw err;
  }
}

// Embeds question text in bounded batches, preserving the input order.
// Returns embeddings in the same order as the input array.
// If an embedding fails, leaves its slot null so the
// pipeline can still proceed (RPC treats null embedding as
// "skip dedup check, always insert as new").
async function embedQuestionTexts(
  genAI: GoogleGenerativeAI,
  questionTexts: string[]
): Promise<(number[] | null)[]> {
  if (questionTexts.length === 0) return [];

  const embeddingModel = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
  const embeddings: (number[] | null)[] = questionTexts.map(() => null);
  const batches: { indices: number[]; texts: string[] }[] = [];
  let indices: number[] = [];
  let texts: string[] = [];
  let chars = 0;
  const flushBatch = () => {
    if (indices.length) batches.push({ indices, texts });
    indices = [];
    texts = [];
    chars = 0;
  };

  for (let i = 0; i < questionTexts.length; i++) {
    const text = questionTexts[i];
    if (text.length > MAX_EMBEDDING_BATCH_CHARS) {
      log("WARNING: oversized embedding input skipped to keep requests bounded");
      continue;
    }
    if (indices.length && (indices.length >= MAX_EMBEDDING_BATCH_TEXTS ||
        chars + text.length > MAX_EMBEDDING_BATCH_CHARS)) flushBatch();
    indices.push(i);
    texts.push(text);
    chars += text.length;
  }
  flushBatch();

  for (const batch of batches) {
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
      try {
        const result = await withLlmTimeout((signal) => embeddingModel.batchEmbedContents({
          requests: batch.texts.map((text) => ({
            content: { role: "user", parts: [{ text }] },
            outputDimensionality: EMBEDDING_DIM,
          })),
        }, { signal }));
        const values = result.embeddings ?? [];
        if (!Array.isArray(values) || values.length !== batch.texts.length) {
          throw new Error("Embedding response count or shape was invalid");
        }
        batch.indices.forEach((questionIndex, i) => {
          const vector = values[i]?.values;
          if (Array.isArray(vector) && vector.length === EMBEDDING_DIM &&
              vector.every((value: unknown) => typeof value === "number" && Number.isFinite(value))) {
            embeddings[questionIndex] = vector;
          }
        });
        break;
      } catch (err) {
        if (isRetryableLlmError(err) && attempt < MAX_GENERATION_ATTEMPTS - 1) {
          await delay(retryBackoffMs(attempt));
          continue;
        }
        log("WARNING: embedding batch failed; dedup skipped for its questions (prior embeddings may be reused)");
        break;
      }
    }
  }
  return embeddings;
}

// Reuse embeddings already stored for THIS paper when a reprocessing run
// cannot regenerate them. Otherwise a null-embedding retry inserts fresh
// question rows even though the appearance uniqueness guard exists.
function parseStoredEmbedding(raw: unknown): number[] | null {
  let values = raw;
  if (typeof values === "string") {
    try {
      values = JSON.parse(values);
    } catch {
      return null;
    }
  }
  return Array.isArray(values) && values.length === EMBEDDING_DIM &&
      values.every((value) => typeof value === "number" && Number.isFinite(value))
    ? values : null;
}

function embeddingLookupKey(questionNumber: unknown, text: string, marks: unknown): string {
  return `${normalizeQuestionNumberKey(questionNumber)}\u0000${normalizeMarks(marks) ?? "null"}\u0000${text}`;
}

async function loadPriorQuestionEmbeddings(
  supabase: any,
  paperId: string,
): Promise<Map<string, number[]>> {
  const { data, error } = await supabase
    .from("question_appearance")
    .select("question_number, question_text, question ( marks, embedding )")
    .eq("question_paper_id", paperId)
    .limit(MAX_QUESTIONS);
  if (error) throw new Error("Previous question embeddings lookup failed");
  const prior = new Map<string, number[]>();
  for (const row of data ?? []) {
    const text = embeddingTextFor(normalizeContent(row));
    const vector = parseStoredEmbedding(row.question?.embedding);
    if (text && vector) prior.set(embeddingLookupKey(row.question_number, text, row.question?.marks), vector);
  }
  return prior;
}

// Sanity check, not a hard failure: VTU-style papers present
// questions in pairs (1 OR 2, 3 OR 4, 5 OR 6, ...) where each pair
// covers the same module, and BOTH sides conventionally have the
// same sub-part letters (a, b, c, ...).
function logMissingOrAlternates(questions: any[]): void {
  const lettersByNumber = new Map<number, Set<string>>();
  for (const q of questions) {
    const parts = extractQuestionNumberParts(q.question_number, MAX_QUESTION_NUMBER);
    if (!parts) continue;
    const n = parts.main;
    const letter = parts.subPart ?? "";
    if (!lettersByNumber.has(n)) lettersByNumber.set(n, new Set());
    if (letter) lettersByNumber.get(n)!.add(letter);
  }
  if (lettersByNumber.size === 0) return;

  const maxN = Math.max(...lettersByNumber.keys());
  const warnings: string[] = [];

  for (let n = 1; n <= maxN; n += 2) {
    const oddLetters = lettersByNumber.get(n);
    const evenLetters = lettersByNumber.get(n + 1);
    if (!oddLetters || !evenLetters) continue;

    const missingFromEven = [...oddLetters].filter((l) => !evenLetters.has(l));
    const missingFromOdd = [...evenLetters].filter((l) => !oddLetters.has(l));

    if (missingFromEven.length > 0) {
      warnings.push(`question ${n + 1}${missingFromEven.join(",")} present in ${n} but missing from its OR-alternate ${n + 1} (${n} has [${[...oddLetters].sort().join(",")}], ${n + 1} has [${[...evenLetters].sort().join(",")}])`);
    }
    if (missingFromOdd.length > 0) {
      warnings.push(`question ${n}${missingFromOdd.join(",")} present in ${n + 1} but missing from its OR-alternate ${n} (${n} has [${[...oddLetters].sort().join(",")}], ${n + 1} has [${[...evenLetters].sort().join(",")}])`);
    }
  }

  if (warnings.length > 0) {
    log(
      `WARNING: possible missing OR-alternate sub-question(s) — Gemini may have ` +
      `silently dropped one side of a pair as a duplicate of the other. Details: ` +
      warnings.join(" | ") +
      `. Worth a manual check against the source PDF.`
    );
  }
}

// Normalizes the structured extraction shape into a plain object,
// defensively handling any missing fields Gemini might omit
// despite the prompt's instructions.
type VisualMeta = {
  page: number;
  box_2d: number[];
  type?: string;
  description?: string | null;
};

type QuestionContent = {
  stem: string | null;
  context: string | null;
  instruction: string | null;
  sub_parts: { label: string; text: string; marks: number | null }[];
  tables: { label: string | null; headers: string[]; rows: string[][] }[];
  images: { url: string; alt?: string; type?: string; hash?: string; phash?: string }[];
  visuals: VisualMeta[];
};

function isRecord(value: unknown): value is Record<string, any> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

class PaperProcessingLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaperProcessingLimitError";
  }
}

function asText(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function limitedText(value: unknown, maxLength: number): string | null {
  return typeof value === "string" ? value.trim().slice(0, maxLength) || null : null;
}

/** undefined means invalid; null is the explicitly supported unscored value. */
function normalizeMarks(raw: unknown): number | null | undefined {
  return normalizeMarksShared(raw, MAX_QUESTION_MARKS);
}

function normalizeQuestionNumber(raw: unknown): string | null {
  return normalizeQuestionNumberShared(raw, MAX_QUESTION_NUMBER);
}

function canonicalQuestionNumberKey(raw: unknown): string {
  return canonicalQuestionNumberKeyShared(raw, MAX_QUESTION_NUMBER);
}

function normalizeTopicUnitNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && Number.isInteger(value) && value >= 1 && value <= 20 ? value : null;
}

function validateExtractedQuestion(raw: unknown): any | null {
  if (!isRecord(raw) || !normalizeQuestionNumber(raw.question_number)) return null;
  if (!Object.prototype.hasOwnProperty.call(raw, "marks")) return null;
  const marks = normalizeMarks(raw.marks);
  if (marks === undefined) return null;

  const subParts = Array.isArray(raw.sub_parts)
    ? raw.sub_parts.filter(isRecord).map((part) => ({
        ...part,
        label: typeof part.label === "number" ? String(part.label) : asText(part.label) ?? "",
        text: asText(part.text) ?? "",
        marks: normalizeMarks(part.marks) ?? null,
      }))
    : [];
  const hasText = [
    raw.stem, raw.context, raw.instruction, raw.question_text,
    ...subParts.map((part) => part.text),
  ].some((text) => typeof text === "string" && text.trim());
  if (!hasText) return null;

  const question = {
    ...raw,
    question_number: normalizeQuestionNumber(raw.question_number),
    marks,
    stem: asText(raw.stem),
    context: asText(raw.context),
    instruction: asText(raw.instruction),
    question_text: asText(raw.question_text),
    sub_parts: subParts,
    topic_name: limitedText(raw.topic_name, 150),
    concept: limitedText(raw.concept, 200),
    topic_unit_number: normalizeTopicUnitNumber(raw.topic_unit_number),
    keywords: Array.isArray(raw.keywords)
      ? raw.keywords.filter((word: unknown) => typeof word === "string" && word.trim()).map((word: string) => word.trim())
      : [],
    difficulty: ["Easy", "Medium", "Hard"].includes(raw.difficulty) ? raw.difficulty : null,
    question_type: ["theory", "numerical", "diagram", "definition", "essay"].includes(raw.question_type)
      ? raw.question_type : null,
  };
  return JSON.stringify(question).length <= MAX_QUESTION_JSON_CHARS ? question : null;
}

function normalizeQuestionTables(raw: unknown): QuestionContent["tables"] {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((table: any) => {
      const headers = Array.isArray(table?.headers)
        ? table.headers.map((cell: unknown) => asText(cell)?.trim() ?? "")
        : [];
      const rows = Array.isArray(table?.rows)
        ? table.rows
            .map((row: unknown) =>
              Array.isArray(row) ? row.map((cell: unknown) => asText(cell)?.trim() ?? "") : null,
            )
            .filter((row: string[] | null): row is string[] => Boolean(row && row.length >= 2))
        : [];

      if (headers.length < 2 || rows.length === 0) return null;

      return {
        label: typeof table?.label === "string" && table.label.trim() ? table.label.trim() : null,
        headers,
        rows,
      };
    })
    .filter((table): table is QuestionContent["tables"][number] => table !== null);
}

function normalizeQuestionNumberKey(raw: unknown): string {
  return canonicalQuestionNumberKey(raw);
}

function parseGeminiJsonObject<T = Record<string, unknown>>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*|```\s*$/g, "").trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Fall through to the existing preamble / balanced-object handling.
  }
  if (parsed !== undefined) {
    if (!isRecord(parsed)) throw new Error("Expected a JSON object");
    return parsed as T;
  }
  {
    const start = cleaned.indexOf("{");
    if (start === -1) {
      throw new Error("No JSON object found in Gemini response");
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];

      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === "\"") inString = false;
        continue;
      }

      if (ch === "\"") {
        inString = true;
        continue;
      }

      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(cleaned.slice(start, i + 1));
            if (!isRecord(parsed)) throw new Error("Expected a JSON object");
            return parsed as T;
          } catch {
            throw new Error("Gemini returned an invalid JSON object");
          }
        }
      }
    }

    throw new Error("Gemini response was truncated or was not valid JSON");
  }
}

function visualMetaKey(visual: VisualMeta): string {
  return `${visual.page}|${visual.box_2d.join(",")}|${visual.type ?? ""}`;
}

function dedupeVisuals(visuals: VisualMeta[]): VisualMeta[] {
  const seen = new Set<string>();
  const result: VisualMeta[] = [];
  for (const visual of visuals) {
    const key = visualMetaKey(visual);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(visual);
  }
  return result;
}

function parseVisualMeta(raw: any, fallbackPage: number | null, pageCount?: number): VisualMeta | null {
  const box = parseFigureBox2d(raw?.box_2d);
  if (!box) return null;

  const page = Number(raw?.page ?? fallbackPage);
  if (!Number.isFinite(page) || !Number.isInteger(page) || page <= 0 || page > MAX_PDF_PAGES) return null;
  if (pageCount !== undefined && page > pageCount) return null;

  return {
    page,
    box_2d: box,
    type: limitedText(raw?.type, 64) ?? "other",
    description: asText(raw?.description),
  };
}

function questionHasReadableTextFromRaw(q: any): boolean {
  const parts = [
    q?.stem,
    q?.context,
    q?.instruction,
    ...(Array.isArray(q?.sub_parts) ? q.sub_parts.map((sp) => sp?.text) : []),
    q?.question_text,
  ].filter((part) => typeof part === "string" && part.trim());
  return parts.join(" ").replace(/\s+/g, " ").trim().length >= 40;
}

function shouldDropQuestionBlockVisuals(q: any): boolean {
  return questionHasReadableTextFromRaw(q);
}

function collectVisualsFromQuestion(q: any, pageCount?: number): VisualMeta[] {
  const sourcePage = Number(q._source_page);
  const fallbackPage = Number.isFinite(sourcePage) && Number.isInteger(sourcePage) &&
      sourcePage > 0 && sourcePage <= MAX_PDF_PAGES ? sourcePage : null;
  const visuals: VisualMeta[] = [];

  if (Array.isArray(q.visuals)) {
    for (const raw of q.visuals) {
      const parsed = parseVisualMeta(raw, fallbackPage, pageCount);
      if (parsed) visuals.push(parsed);
    }
  }

  if (Array.isArray(q._visuals)) {
    for (const raw of q._visuals) {
      const parsed = parseVisualMeta(raw, fallbackPage, pageCount);
      if (parsed) visuals.push(parsed);
    }
  }

  if (q.has_figure === true) {
    const legacy = parseVisualMeta(
      { box_2d: q.figure_box_2d, type: "diagram", description: "Question figure", page: fallbackPage },
      fallbackPage,
      pageCount,
    );
    if (legacy) visuals.push(legacy);
  }

  if (q._question_block?.box_2d) {
    const block = parseVisualMeta(
      {
        box_2d: q._question_block.box_2d,
        type: "question_block",
        description: "Full question area",
        page: q._question_block.page ?? fallbackPage,
      },
      fallbackPage,
      pageCount,
    );
    if (block) visuals.push(block);
  }

  return dedupeVisuals(visuals).filter(
    (visual) => !(shouldDropQuestionBlockVisuals(q) && visual.type === "question_block"),
  );
}

function parseFigureBox2d(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((value) => Number(value));
  if (nums.some((value) => !Number.isFinite(value))) return null;
  const box = nums.map((value) => Math.max(0, Math.min(1000, value)));
  if (box[2] <= box[0] || box[3] <= box[1]) return null;
  return box;
}

// Widen Gemini crop boxes — they often clip diagrams/tables too tightly.
function expandBox2d(box2d: number[], paddingRatio = 0.14): number[] {
  const [ymin, xmin, ymax, xmax] = box2d;
  const height = Math.max(ymax - ymin, 48);
  const width = Math.max(xmax - xmin, 48);
  const padY = Math.max(height * paddingRatio, 28);
  const padX = Math.max(width * paddingRatio, 28);

  return [
    Math.max(0, Math.round(ymin - padY)),
    Math.max(0, Math.round(xmin - padX)),
    Math.min(1000, Math.round(ymax + padY)),
    Math.min(1000, Math.round(xmax + padX)),
  ];
}

function normalizeContent(q: any, pageCount?: number): QuestionContent {
  const hasStructuredFields = q.stem != null || q.context != null || q.instruction != null ||
    (Array.isArray(q.sub_parts) && q.sub_parts.length > 0);

  const baseImages = Array.isArray(q.images)
    ? q.images
        .filter((image: any) => image && typeof image.url === "string" && image.url.trim())
        .map((image: any) => ({
          url: image.url.trim(),
          alt: typeof image.alt === "string" ? image.alt : undefined,
          type: typeof image.type === "string" ? image.type : undefined,
          hash: typeof image.hash === "string" && image.hash.trim() ? image.hash.trim() : undefined,
        }))
    : [];

  const visuals = collectVisualsFromQuestion(q, pageCount);

  if (!hasStructuredFields && typeof q.question_text === "string" && q.question_text.trim()) {
    log(`WARNING: question_number=${q.question_number ?? "?"} had no stem/context/instruction/sub_parts — falling back to legacy question_text as stem. Extraction prompt may not have been followed for this question.`);
    return {
      stem: q.question_text,
      context: null,
      instruction: null,
      sub_parts: [],
      tables: [],
      images: baseImages,
      visuals,
    };
  }

  return {
    stem: asText(q.stem),
    context: asText(q.context),
    instruction: asText(q.instruction),
    sub_parts: Array.isArray(q.sub_parts)
      ? q.sub_parts.filter(isRecord).map((sp: any) => ({
          label: typeof sp.label === "number" ? String(sp.label) : asText(sp.label) ?? "",
          text: asText(sp.text) ?? "",
          marks: normalizeMarks(sp.marks) ?? null,
        }))
      : [],
    tables: normalizeQuestionTables(q.tables),
    images: baseImages,
    visuals,
  };
}

// Flattened plain-text version of the structured content, for
// question_text / question_appearance.question_text.
function flattenContent(content: ReturnType<typeof normalizeContent>): string {
  const parts: string[] = [];
  if (content.stem) parts.push(content.stem);
  if (content.context) parts.push(content.context);
  if (content.instruction) parts.push(content.instruction);
  if (content.sub_parts.length > 0) {
    parts.push(content.sub_parts.map((sp) => `${sp.label}) ${sp.text}`).join("\n"));
  }
  return parts.join("\n");
}

function tablesTextFor(content: QuestionContent): string {
  return content.tables
    .map((table) => {
      const label = table.label ?? "";
      const headerLine = table.headers.join(" | ");
      const rowLines = table.rows.map((row) => row.join(" | ")).join("\n");
      return [label, headerLine, rowLines].filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

// Semantic-dedup text: QUESTION WORDING + TABLES ONLY.
// Images are deliberately excluded: their sha256, Gemini's `alt` text
// and the visual descriptions change from scan to scan, which used to
// make identical image-bearing questions embed differently and never
// match. Media equivalence is handled separately (perceptual hash in
// media_fingerprint_match on the DB side).
function embeddingTextFor(content: QuestionContent): string {
  const parts = [flattenContent(content), tablesTextFor(content)]
    .filter((part) => part && part.trim());
  return parts.join("\n").trim();
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const chunkSize = 0x7f80; // multiple of 3 so each btoa chunk has no padding
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + chunkSize))));
  }
  return chunks.join("");
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// 64-bit difference hash (dHash) of a PNG: resize to 9x8 and compare luminance,
// compare horizontal neighbours. Tolerant of scan noise / re-rendering,
// which exact sha256 is not.
async function dHashHex(pngBytes: Uint8Array): Promise<string | null> {
  try {
    const { Image } = await import("npm:imagescript@3.20.6");
    const img = await Image.decode(pngBytes);
    const small = img.resize(9, 8);
    const lum = (c: number) => 0.299 * ((c >>> 24) & 255) + 0.587 * ((c >>> 16) & 255) + 0.114 * ((c >>> 8) & 255); // packed RGBA int
    let bits = 0n;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const l = small.getPixelAt(x + 1, y); // 0-indexed in imagescript 3.x
        const r = small.getPixelAt(x, y);
        bits = (bits << 1n) | ((lum(l) > lum(r)) ? 1n : 0n);
      }
    }
    return bits.toString(16).padStart(16, "0");
  } catch (err) {
    log(`WARNING: dHash failed (${(err as Error).message})`);
    return null;
  }
}

// VTU scans often carry owner-password encryption (print/copy lock) with no
// open password — pdf-lib rejects those unless ignoreEncryption is set.
interface PdfPageExtractor {
  getPageCount(): Promise<number>;
  getPageBase64(pageIndex: number): Promise<string>;
  dispose(): void;
}

// Load the source PDF with pdf-lib AT MOST ONCE per invocation instead of
// re-parsing the full scan for every page/recovery/verification call.
// Re-parsing 5–18 MB scans 6–15 times in one request exhausted the Edge
// Function CPU/memory budget (HTTP 546 WORKER_RESOURCE_LIMIT).
function createPdfPageExtractor(pdfBytes: Uint8Array): PdfPageExtractor {
  let srcDoc: any = null;
  let pageCount: number | null = null;

  async function ensureLoaded(): Promise<{ doc: any; count: number }> {
    if (!srcDoc) {
      srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const count = srcDoc.getPageCount();
      if (count < 1 || count > MAX_PDF_PAGES) {
        throw new Error(`PDF must contain between 1 and ${MAX_PDF_PAGES} pages`);
      }
      pageCount = count;
    }
    return { doc: srcDoc, count: pageCount! };
  }

  return {
    async getPageCount(): Promise<number> {
      const { count } = await ensureLoaded();
      return count;
    },
    async getPageBase64(pageIndex: number): Promise<string> {
      const { doc, count } = await ensureLoaded();
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= count) {
        throw new Error("Invalid PDF page index");
      }
      // Single-page PDFs need no copyPages/save round-trip.
      const outBytes = count === 1
        ? pdfBytes
        : await (async () => {
            const outDoc = await PDFDocument.create();
            const [page] = await outDoc.copyPages(doc, [pageIndex]);
            outDoc.addPage(page);
            return await outDoc.save();
          })();
      const encoded = uint8ArrayToBase64(outBytes);
      if (encoded.length > MAX_PAGE_BASE64_CHARS) {
        throw new Error("A PDF page exceeded the encoded page-size limit");
      }
      return encoded;
    },
    dispose(): void {
      srcDoc = null;
    },
  };
}

function sanitizeFigurePathSegment(raw: string): string {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "figure";
}

// ── PDF page rasterisation ─────────────────────────────────────
// PDF.js needs the native @napi-rs/canvas binding, which does not exist in
// Supabase Edge Runtime ("Cannot find native binding"), so diagrams were
// never cropped into images. We render pages with PDFium compiled to WASM
// and crop straight from the raw bitmap (no canvas, no full-page PNG).
type PageBitmap = { width: number; height: number; data: Uint8Array };

let pdfiumLibraryPromise: Promise<any> | null = null;
// Parsing the PDF with PDFium is the CPU-heavy part of figure cropping; keep one
// document alive for the whole invocation instead of re-parsing per page.
let pdfiumDocPromise: Promise<any> | null = null;

export async function releasePageDoc(): Promise<void> {
  const pending = pdfiumDocPromise;
  pdfiumDocPromise = null;
  if (!pending) return;
  try { (await pending).destroy(); } catch { /* already gone */ }
}

async function renderPageBitmap(pdfBytes: Uint8Array, pageNumber: number): Promise<PageBitmap | null> {
  try {
    const { PDFiumLibrary } = await import("npm:@hyzyla/pdfium@3.0.1");
    if (!pdfiumLibraryPromise) pdfiumLibraryPromise = PDFiumLibrary.init();
    const library = await pdfiumLibraryPromise;
    if (!pdfiumDocPromise) pdfiumDocPromise = library.loadDocument(pdfBytes);
    const doc = await pdfiumDocPromise;
    {
      // PDFium pages are 0-based; our pageNumber is 1-based (same as the
      // per-page PDFs fed to Gemini). Using pageNumber here shifted every
      // diagram crop to the next page.
      const page = await doc.getPage(Math.max(0, pageNumber - 1));
      try {
        let bitmap: PageBitmap | null = null;
        await page.render({
          scale: 1.5,
          render: (opts: { data: Uint8Array; width: number; height: number }) => {
            if (opts.width * opts.height * 4 > MAX_PAGE_BITMAP_BYTES) {
              throw new Error("PDF page exceeded the rendering-memory limit");
            }
            bitmap = { width: opts.width, height: opts.height, data: new Uint8Array(opts.data) };
            return null;
          },
        });
        return bitmap;
      } finally {
        page.close?.();
      }
    }
  } catch (err) {
    log(`WARNING: PDFium page render failed for page ${pageNumber}: ${(err as Error).message.slice(0, 200)}`);
    return null;
  }
}

// Minimal PNG encoder (8-bit RGBA, no filtering) so we don't need a canvas.
function crc32(buf: Uint8Array): number {
  let c, crc = 0xFFFFFFFF;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xFF;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encode an RGBA buffer as PNG. */
async function encodeRgbaPng(rgba: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const rowLen = width * 4 + 1;
  const raw = new Uint8Array(rowLen * height);
  for (let y = 0; y < height; y++) {
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * rowLen + 1);
  }
  const cs = new CompressionStream("deflate");
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const deflated = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflated),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((a, p) => a + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

/** Crop a normalized box_2d region out of a page bitmap and encode it as PNG. */
async function cropBitmapToPng(bitmap: PageBitmap, box2d: number[]): Promise<Uint8Array | null> {
  try {
    const [ymin, xmin, ymax, xmax] = expandBox2d(box2d);
    const x = Math.max(0, Math.min(bitmap.width - 1, Math.floor((xmin / 1000) * bitmap.width)));
    const y = Math.max(0, Math.min(bitmap.height - 1, Math.floor((ymin / 1000) * bitmap.height)));
    const width = Math.max(1, Math.min(bitmap.width - x, Math.floor(((xmax - xmin) / 1000) * bitmap.width)));
    const height = Math.max(1, Math.min(bitmap.height - y, Math.floor(((ymax - ymin) / 1000) * bitmap.height)));
    if (width * height > MAX_CROP_PIXELS) throw new Error("PDF crop exceeded the rendering-memory limit");
    const rgba = new Uint8Array(width * height * 4);
    const src = bitmap.data; // PDFium bitmap is BGRA
    for (let row = 0; row < height; row++) {
      let s = ((y + row) * bitmap.width + x) * 4;
      let d = row * width * 4;
      for (let col = 0; col < width; col++) {
        rgba[d] = src[s + 2];
        rgba[d + 1] = src[s + 1];
        rgba[d + 2] = src[s];
        rgba[d + 3] = src[s + 3];
        s += 4;
        d += 4;
      }
    }
    return await encodeRgbaPng(rgba, width, height);
  } catch (err) {
    log(`WARNING: bitmap crop failed (${(err as Error).message})`);
    return null;
  }
}

/** Ink bounding rect (page pixels) of a crop region, used to detect duplicate crops. */
function inkRectInPage(bm: PageBitmap, box2d: number[]): { x: number; y: number; w: number; h: number } | null {
  const [ymin, xmin, ymax, xmax] = expandBox2d(box2d);
  const x0 = Math.max(0, Math.floor((xmin / 1000) * bm.width));
  const y0 = Math.max(0, Math.floor((ymin / 1000) * bm.height));
  const x1 = Math.min(bm.width, Math.ceil((xmax / 1000) * bm.width));
  const y1 = Math.min(bm.height, Math.ceil((ymax / 1000) * bm.height));
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  const d = bm.data;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * bm.width + x) * 4;
      const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
      if (lum < 185) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function rectArea(r: { w: number; h: number }): number {
  return r.w * r.h;
}

/** Intersection over the smaller rect's area (1 = one fully covers the other). */
function rectOverlapMin(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): number {
  const iw = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const ih = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = iw * ih;
  const m = Math.min(rectArea(a), rectArea(b));
  return m > 0 ? inter / m : 0;
}

async function attachExtractedVisualImages(
  supabase: any,
  paperId: string,
  pdfBytes: Uint8Array,
  questions: any[],
  normalizedContents: QuestionContent[],
): Promise<void> {
  let cachedPageNumber = -1;
  let cachedPageBitmap: PageBitmap | null = null;
  async function getPageBitmap(pageNumber: number): Promise<PageBitmap | null> {
    if (cachedPageNumber !== pageNumber) {
      cachedPageNumber = pageNumber;
      cachedPageBitmap = await renderPageBitmap(pdfBytes, pageNumber);
    }
    return cachedPageBitmap;
  }
  let uploadedCount = 0;

  for (let i = 0; i < questions.length; i++) {
    const content = normalizedContents[i];
    if (!content.visuals.length) continue;

    const qNum = sanitizeFigurePathSegment(questions[i]?.question_number ?? `q-${i + 1}`);
    const remainingVisuals: VisualMeta[] = [];

    // Duplicate-crop guard: Gemini often returns both a wide "question strip"
    // box and a tight box for the same figure. Crops are cut only after this
    // filter so that a question never shows the same diagram twice.
    const visualRects: ({ x: number; y: number; w: number; h: number } | null)[] = [];
    for (const visual of content.visuals) {
      const pageNumber = visual.page;
      const bm = await getPageBitmap(pageNumber);
      visualRects.push(bm ? inkRectInPage(bm, visual.box_2d) : null);
    }
    const droppedVisuals = new Set<number>();
    for (let a = 0; a < content.visuals.length; a++) {
      const ra = visualRects[a];
      if (!ra || droppedVisuals.has(a)) continue;
      for (let b = a + 1; b < content.visuals.length; b++) {
        const rb = visualRects[b];
        if (!rb || droppedVisuals.has(b)) continue;
        if (content.visuals[a].page !== content.visuals[b].page) continue;
        if (rectOverlapMin(ra, rb) > 0.7) {
          // Same figure detected twice (often a strip box and a tight box
          // with slightly offset coordinates) — keep the smaller crop.
          const areaA = rectArea(ra), areaB = rectArea(rb);
          droppedVisuals.add(areaB <= areaA ? b : a);
        }
      }
    }
    if (droppedVisuals.size > 0) {
      log(`question ${qNum}: dropped ${droppedVisuals.size} duplicate figure crop(s)`);
    }


    for (let visualIndex = 0; visualIndex < content.visuals.length; visualIndex++) {
      if (droppedVisuals.has(visualIndex)) continue;
      const visual = content.visuals[visualIndex];
      const pageNumber = visual.page;

      const pagePng = await getPageBitmap(pageNumber);
      if (!pagePng) {
        remainingVisuals.push(visual);
        continue;
      }

      const cropped = await cropBitmapToPng(pagePng, visual.box_2d);
      if (!cropped) {
        remainingVisuals.push(visual);
        continue;
      }

      const typeSlug = sanitizeFigurePathSegment(visual.type ?? "visual");
      const path = `${paperId}/${qNum}-${typeSlug}-${visualIndex}.png`;
      const hash = await sha256Hex(cropped);
      const { error: uploadErr } = await supabase.storage
        .from(QUESTION_IMAGES_BUCKET)
        .upload(path, cropped, { contentType: "image/png", upsert: true, cacheControl: "0" });

      if (uploadErr) {
        log(`WARNING: visual upload failed for ${path}: ${uploadErr.message}`);
        remainingVisuals.push(visual);
        continue;
      }

      // Version the URL with the content hash: crops are overwritten under
      // stable names when a paper is reprocessed, and phones otherwise keep
      // showing the old (wrong) cached image for up to an hour.
      const { data: urlData } = supabase.storage
        .from(QUESTION_IMAGES_BUCKET)
        .getPublicUrl(`${path}?v=${hash.slice(0, 10)}`);
      const phash = await dHashHex(cropped);
      content.images.push({
        url: urlData.publicUrl,
        alt: visual.description ?? visualLabel(visual.type),
        type: visual.type,
        hash,
        ...(phash ? { phash } : {}),
      });
      uploadedCount += 1;
    }

    content.visuals = remainingVisuals;
  }

  const metadataOnlyCount = normalizedContents.reduce(
    (count, content) => count + content.visuals.length,
    0,
  );

  if (uploadedCount > 0) {
    log(`Uploaded ${uploadedCount} question visual image(s) to ${QUESTION_IMAGES_BUCKET}`);
  }
  if (metadataOnlyCount > 0) {
    log(
      `${metadataOnlyCount} visual region(s) kept as PDF crop metadata — ` +
      `the app will render them from the source paper when needed.`
    );
  }
}

function visualLabel(type?: string): string {
  switch (type) {
    case "table":
      return "Question table";
    case "diagram":
      return "Question diagram";
    case "handwritten":
      return "Handwritten figure";
    case "graph":
    case "chart":
      return "Question chart";
    case "question_block":
      return "Full question area";
    default:
      return "Question figure";
  }
}

function buildVisualDetectionPrompt(
  pageNumber: number,
  totalPages: number,
  questionNumbers: string[],
): string {
  const questionHint = questionNumbers.length
    ? `Question numbers detected on this page: ${questionNumbers.join(", ")}`
    : "Identify question numbers from the page.";

  return `Analyze page ${pageNumber} of ${totalPages} of a scanned university exam paper (may include handwriting, low-quality scans, or mixed print + sketch).

${questionHint}

Find EVERY visual region that belongs to an exam question. Exclude university header, footer, page number, and the general instruction block ("Answer any five full questions...") unless it is inside a specific question.

You MUST include:
- Printed tables with rows/columns (data tables, truth tables, routing tables, mark tables, relation instances)
- Diagrams: circuit, network topology, block diagram, flowchart, UML, tree, graph, waveform, figure
- Hand-drawn or handwritten sketches, figures, and annotations that are part of a question
- Charts, plots, and formatted layouts where the visual structure matters

Return ONLY valid JSON (no markdown):
{
  "visuals": [
    {
      "question_number": "2a",
      "type": "table",
      "box_2d": [120, 80, 450, 920],
      "description": "Routing table"
    }
  ],
  "question_blocks": [
    {
      "question_number": "3",
      "box_2d": [200, 60, 850, 940],
      "reason": "handwritten or illegible — student needs the full question area as an image"
    }
  ]
}

Rules:
- box_2d format: [ymin, xmin, ymax, xmax] normalized 0-1000 on THIS page
- Multiple visuals per question are expected (e.g. table + diagram)
- Use tight boxes around each distinct visual
- Add question_blocks ONLY when text is handwritten/illegible OR the question cannot be represented faithfully as text alone
- Do NOT add question_blocks for normal printed math/text questions that were transcribed successfully (e.g. "Evaluate" integrals, "Solve" ODEs)
- Link each region to the question_number printed on the page`;
}

async function detectPageVisualRegions(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  pageBase64: string,
  pageNumber: number,
  totalPages: number,
  questionNumbers: string[],
  helperModel: string = DEFAULT_MODELS.helper,
  thinking: string = DEFAULT_MODELS.thinking,
): Promise<{ visuals: any[]; question_blocks: any[] }> {
  try {
    const prompt = buildVisualDetectionPrompt(pageNumber, totalPages, questionNumbers);
    const result = await generateWithRetry(
      usage,
      genAI,
      helperModel,
      [
        { inlineData: { data: pageBase64, mimeType: "application/pdf" } },
        { text: prompt },
      ],
      2,
      { temperature: 0.1, maxOutputTokens: 8192 },
      thinking,
    );

    const rawText = readModelResponse(result);
    const parsed = parseGeminiJsonObject<{ visuals?: any[]; question_blocks?: any[] }>(rawText);
    if ((parsed.visuals !== undefined && !Array.isArray(parsed.visuals)) ||
        (parsed.question_blocks !== undefined && !Array.isArray(parsed.question_blocks))) {
      throw new Error("Invalid visual-detection response shape");
    }
    return {
      visuals: (parsed.visuals ?? []).filter(isRecord),
      question_blocks: (parsed.question_blocks ?? []).filter(isRecord),
    };
  } catch (err) {
    log(`WARNING: visual detection failed for page ${pageNumber}: ${(err as Error).message}`);
    return { visuals: [], question_blocks: [] };
  }
}

function attachVisualsToPageQuestions(
  pageQuestions: any[],
  pageNumber: number,
  detection: { visuals: any[]; question_blocks: any[] },
): void {
  attachVisualsToPageQuestionsImpl(pageQuestions, pageNumber, detection);
}

/** Intersection-over-union of two normalized [ymin,xmin,ymax,xmax] boxes. */
function boxIoU(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  const [ay1, ax1, ay2, ax2] = a;
  const [by1, bx1, by2, bx2] = b;
  const iw = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
  const ih = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
  const inter = iw * ih;
  const areaA = Math.max(0, ax2 - ax1) * Math.max(0, ay2 - ay1);
  const areaB = Math.max(0, bx2 - bx1) * Math.max(0, by2 - by1);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

function attachVisualsToPageQuestionsImpl(
  pageQuestions: any[],
  pageNumber: number,
  detection: { visuals: any[]; question_blocks: any[] },
): void {
  const byKey = new Map<string, any>();
  for (const question of pageQuestions) {
    byKey.set(normalizeQuestionNumberKey(question.question_number), question);
  }

  for (const visual of detection.visuals ?? []) {
    const box = parseFigureBox2d(visual.box_2d);
    if (!box) continue;

    const question = byKey.get(normalizeQuestionNumberKey(visual.question_number));
    if (!question) continue;

    if (!Array.isArray(question._visuals)) question._visuals = [];
    // Drop boxes that mostly overlap a box already attached (Gemini often
    // returns both a tight figure box and a larger "question block").
    // Gemini often returns both a tight figure box and a larger "question
    // strip" box containing it (low IoU, high containment). Treat those as
    // duplicates and keep the tighter (smaller) crop.
    const areaOf = (b: number[]) => Math.max(0, b[3] - b[1]) * Math.max(0, b[2] - b[0]);
    const newArea = areaOf(box);
    let dupIdx = -1;
    question._visuals.forEach((v: any, idx: number) => {
      if (dupIdx >= 0) return;
      if (boxIoU(v.box_2d, box) > 0.35) { dupIdx = idx; return; }
      const va = areaOf(v.box_2d);
      if (va > 0 && newArea > 0) {
        const iw = Math.max(0, Math.min(v.box_2d[3], box[3]) - Math.max(v.box_2d[1], box[1]));
        const ih = Math.max(0, Math.min(v.box_2d[2], box[2]) - Math.max(v.box_2d[0], box[0]));
        const inter = iw * ih;
        if (inter / Math.min(va, newArea) > 0.5) dupIdx = idx;
      }
    });
    if (dupIdx >= 0) {
      const existingArea = areaOf(question._visuals[dupIdx].box_2d);
      if (newArea > 0 && (existingArea <= 0 || newArea < existingArea)) {
        question._visuals[dupIdx] = { page: pageNumber, box_2d: box, type: limitedText(visual.type, 64) ?? "other", description: asText(visual.description) };
      }
      continue;
    }
    question._visuals.push({
      page: pageNumber,
      box_2d: box,
      type: limitedText(visual.type, 64) ?? "other",
      description: asText(visual.description),
    });
  }

  for (const block of detection.question_blocks ?? []) {
    const box = parseFigureBox2d(block.box_2d);
    if (!box) continue;

    const question = byKey.get(normalizeQuestionNumberKey(block.question_number));
    if (!question) continue;

    question._question_block = {
      page: pageNumber,
      box_2d: box,
      reason: limitedText(block.reason, 200) ?? "complex_layout",
    };
  }
}

function buildExtractionPrompt(params: {
  univ: any;
  subject: any;
  paper: any;
  alias: any;
  topicContext: string;
  pageNumber?: number;
  totalPages?: number;
}): string {
  const { univ, subject, paper, alias, topicContext, pageNumber, totalPages } = params;
  const pageScope =
    pageNumber != null && totalPages != null && totalPages > 1
      ? `MULTI-PAGE EXTRACTION: You are viewing page ${pageNumber} of ${totalPages} ONLY.
Extract every exam question visible on THIS page. Skip repeated header/footer boilerplate
(university name, "Answer any five..." instructions) unless it is part of a question.
Do NOT skip questions because you think they belong on another page — extract everything
printed on this page.
If a question continues from a previous page, extract the portion visible here using the
question number printed on this page.

`
      : "";

  return `${pageScope}You are an expert at extracting structured data from university exam papers.

University: ${univ.name} (${univ.short_name})
Subject: ${subject.full_name} (${subject.canonical_name})
Exam Year: ${paper.year} | Session: ${paper.session} | Semester: ${alias.semester}

Known topics for this subject (reuse these names exactly if a question matches one):
${topicContext}

Extract ALL questions from this exam paper and return ONLY a valid JSON object.
No explanation. No markdown. No backticks. Pure JSON only.

Many questions in this paper share a setup — a table/relation schema, a
diagram description, a scenario — followed by SEVERAL DISTINCT numbered
asks (i, ii, iii...) that use that same setup. You MUST split these into
separate fields instead of writing one flat paragraph, so that:
  (a) the shared setup can be displayed once instead of repeated per-ask, and
  (b) each ask can be compared/deduplicated independently, since two
      questions can share the exact same schema/setup while asking
      completely different things — treating those as "the same question"
      because the setup text matches would be WRONG.

{
  "questions": [
    {
      "question_number": "3c",
      "stem": null,
      "context": "emp (fname, Lname, SSN, Bdate, address, gender, salary, superSSN, Dno)\\ndept (Dname, Dnumber, MgrSSN, mgrstartdate)\\n... (the shared schema/setup text, verbatim, or null if this question has no shared setup)",
      "instruction": "Give the relation algebra expression for the following: (or null if there's no separate instruction line)",
      "sub_parts": [
        { "label": "i", "text": "Retrieve the name of the manager of each department.", "marks": null },
        { "label": "ii", "text": "For each project retrieve the project number, project name and number of employee who worked on that project.", "marks": null }
      ],
      "marks": 10,
      "question_type": "theory",
      "topic_name": "matched existing topic name, or new topic name if none match",
      "topic_unit_number": 3,
      "is_new_topic": false,
      "concept": "Core concept in 5 words max",
      "keywords": ["keyword1", "keyword2", "keyword3"],
      "difficulty": "Medium",
      "visuals": [
        { "type": "table", "box_2d": [180, 120, 520, 880], "description": "Sample data table" }
      ],
      "tables": [
        {
          "label": "Table Q2(b)",
          "headers": ["δ", "a", "b"],
          "rows": [
            ["-> A", "B", "E"],
            ["B", "C", "F"],
            ["* C", "D", "H"]
          ]
        }
      ]
    }
  ]
}

STRUCTURED TABLES (critical for transition tables, truth tables, routing tables):
- When a question includes a printed grid/table, add a "tables" array entry with:
  { "label": "optional caption e.g. Table Q2(b)", "headers": ["col1","col2",...], "rows": [["r1c1","r1c2",...], ...] }
- Preserve symbols exactly: δ, ->, *, state names, etc.
- Put ONLY non-tabular prose in "context"/"stem" — do NOT duplicate the table as pipe-separated text if you provide "tables"
- Multiple tables per question are allowed (use separate entries in "tables")

MATHEMATICAL TRANSCRIPTION (critical — sign errors destroy student trust):
- Transcribe every +, −, ×, ÷, =, exponent, subscript, and fraction bar EXACTLY as printed.
- Do NOT simplify, merge, re-balance, or "correct" expressions. Never swap + for − or − for +.
- Example: if the paper shows 3/(1+i) − 1/(2−i) + 1/(1−i), output that with a MINUS between
  the first and second terms — not three plus signs.
- Preserve complex-number notation verbatim: a + ib, 1+i, 2−i, conjugate, etc.
- When a symbol is unclear in the scan, re-read carefully; do NOT guess an operator to make
  the math look cleaner. Keep the expression in visuals[] if needed.
- Use plain ASCII + and - for operators unless the paper clearly uses another symbol.

VISUAL CONTENT (critical for students — do not skip):
- Many papers are scanned; handwriting and low-quality print are common.
- For EACH question, list every non-trivial visual in "visuals" — multiple entries allowed:
  • printed tables (row/column grids) — ALWAYS include the table as a visual even if you also transcribe text into "context"
  • diagrams, circuit/network/block/flow figures, graphs, charts, waveforms
  • hand-drawn or handwritten sketches/figures that belong to the question
- Each visual: { "type": "table"|"diagram"|"handwritten"|"graph"|"chart"|"other", "box_2d": [ymin,xmin,ymax,xmax], "description": "brief label" }
- box_2d coordinates normalized 0-1000 on the visible page; tight boxes around each distinct visual
- If text is handwritten/illegible but the question number is visible, still extract the question_number and best-effort text, AND include a visual with type "handwritten" covering the full question area
- For relation schemas: transcribe text into "context" AND include a visual if the schema is shown as a formatted table/grid on the page
- Use an empty array [] only when the question is pure typed text with no table/diagram/handwriting

COMPLETENESS (student must not miss any question):
- Extract EVERY question and sub-part on the page: 1, 1a, 1b, 2 OR 3, etc.
- Include BOTH sides of every "OR" pair as separate question_number entries
- Include low-mark (2-mark) questions
- Keep normal English words separated by single spaces even when printed in italics or math notation (write "at t = 0 after the network has attained a steady state", never "0afterthenetworkhasattainedasteadystate")
- If text is unclear, extract what you can read and rely on visuals[] for the rest — do not omit the question
- Before returning, count distinct question numbers printed on the page and verify your output covers each one

BLANK OR NON-QUESTION PAGES (critical for duplex-scanned PDFs):
- If this page is blank, nearly blank (only scanner dust, watermarks, stamps, or empty margins), or contains NO printed exam questions, you MUST return {"questions": []}.
- NEVER invent, guess, or repeat questions from memory or from another page when a page has no printed questions.

Field rules for stem/context/instruction/sub_parts:
- If a question is a SIMPLE single-part question with no shared setup and no
  numbered sub-asks (e.g. "Explain ACID properties of a transaction."):
  set "stem" to the full question text, and set "context", "instruction" to
  null and "sub_parts" to an empty array [].
- If a question has a shared setup (schema/scenario/diagram description)
  followed by numbered sub-asks (i, ii, iii, ...):
  set "stem" to null, put the shared setup verbatim in "context", put any
  line like "Write queries in SQL" / "Give the relation algebra expression
  for the following" in "instruction", and put each numbered ask as its own
  entry in "sub_parts" with its roman/alpha label and text. If a mark value
  is printed per sub-part, put it in that sub-part's "marks"; otherwise
  leave sub-part "marks" null and rely on the question-level "marks" field.
- Never merge the shared setup text into "stem" — "stem" is ONLY for
  questions with no shared setup at all.
- Two questions that happen to reuse the same or a very similar "context"
  (e.g. the same table schema reused in a different question) are NOT the
  same question if their "instruction"/"sub_parts" differ — extract them
  as fully separate entries with their own question_number.

CRITICAL — "OR" alternative questions:
This paper follows the standard pattern "Answer any FIVE full questions,
choosing ONE full question from each module," where each module presents
TWO alternative full questions separated by the word "OR" (e.g. Question 3
and Question 4 are alternatives — a student answers ONE of them, not both).

These OR-alternative questions are ALWAYS two FULLY SEPARATE questions that
must BOTH be extracted as their own complete entries, even when:
  - they reuse the same or a near-identical table/relation schema in
    "context", AND
  - they use the identical "instruction" line (e.g. both say "Give the
    relation algebra expression for the following"), AND
  - they have the same number of sub_parts.
The fact that a student only answers one of them does NOT mean they are
"the same question" — they are two different questions with different
sub_part asks, and BOTH must appear in your output with their own
question_number. Do not skip, merge, summarize, or treat either one as
redundant of the other because they look structurally similar. Judge them
SOLELY by comparing their actual sub_parts text, which will differ even
when everything else about them looks alike.

Rules:
- question_type: must be one of: theory, numerical, diagram, definition, essay
- marks: must be one of: 2, 3, 4, 5, 6, 7, 8, 10, 15, 20  (these are the ONLY valid values — do not return any other number)
- difficulty: must be one of: Easy, Medium, Hard
- topic_name: reuse an exact name from the known topics list above whenever the question matches; only invent a new name if truly no match exists
- is_new_topic: true only if topic_name does not closely match any name in the known topics list above
- Extract sub-questions as separate entries (e.g. 1a and 1b as two rows)
- Do not skip any question, including 2-mark questions
- Before finalizing your answer, COUNT the distinct top-level question numbers you see printed on the paper (1, 2, 3, ... up to however many exist, including BOTH sides of every "OR"). Your output MUST contain sub-question entries for every one of them — if you extracted questions for number 3 but not its OR-alternate number 4 (or vice versa), go back and extract the missing one before returning your answer.`;
}

// Alternate framing for pages that hit Gemini's RECITATION filter on the
// normal pass — widely-circulated VTU past papers often trigger this.
// Rephrased wording + a different model family usually gets past it while
// still preserving technical accuracy (numbers, operators, terms exact).
function buildRecitationRecoveryPrompt(basePrompt: string): string {
  return `RECITATION RECOVERY — STRUCTURED ARCHIVAL EXTRACTION

This page triggered a copyright-similarity block on a normal transcription pass.
You are extracting factual exam records for an internal university study platform
(the paper is already publicly circulated by the university).

Rules for this recovery pass:
- Output ORIGINAL JSON structured records — do NOT reproduce layout verbatim.
- Rephrase question wording naturally where needed to avoid copy-paste phrasing,
  BUT preserve every technical term, symbol, number, mark value, and operator exactly.
- Extract EVERY question and sub-part visible on this page — same completeness as below.
- Return ONLY valid JSON (no markdown, no explanation).

${basePrompt}`;
}

function parseGeminiQuestionsResponse(rawText: string): any[] {
  const parsed = parseGeminiJsonObject<{ questions?: unknown }>(rawText);
  if (!Array.isArray(parsed.questions)) throw new Error("Gemini response is missing the questions array");
  if (parsed.questions.length > MAX_QUESTIONS) throw new Error("Gemini response exceeded the question-count limit");
  const questions = parsed.questions.map(validateExtractedQuestion).filter((question): question is any => question !== null);
  if (parsed.questions.length > 0 && questions.length === 0) {
    throw new Error("Gemini returned no valid question objects");
  }
  if (questions.length !== parsed.questions.length) {
    log(`WARNING: skipped ${parsed.questions.length - questions.length} malformed question object(s) (text, marks, number or field types invalid)`);
  }
  return questions;
}

function mergeVisualArrays(primary: any[] | undefined, secondary: any[] | undefined): any[] {
  return dedupeVisuals([
    ...(Array.isArray(primary) ? primary : []),
    ...(Array.isArray(secondary) ? secondary : []),
  ] as VisualMeta[]);
}

// When a question spans two pages, Gemini may return partial duplicates for
// the same question_number — keep the richer entry and preserve visual metadata.
function mergeQuestionEntries(existing: any, incoming: any): any {
  const existingLen = JSON.stringify(existing).length;
  const incomingLen = JSON.stringify(incoming).length;
  const primary = incomingLen > existingLen ? incoming : existing;
  const secondary = primary === incoming ? existing : incoming;

  const mergedVisuals = mergeVisualArrays(primary._visuals, secondary._visuals);
  const mergedGeminiVisuals = [
    ...(Array.isArray(primary.visuals) ? primary.visuals : []),
    ...(Array.isArray(secondary.visuals) ? secondary.visuals : []),
  ];

  return {
    ...primary,
    _visuals: mergedVisuals,
    visuals: mergedGeminiVisuals.length ? mergedGeminiVisuals : primary.visuals ?? secondary.visuals,
    _question_block: primary._question_block ?? secondary._question_block,
    _source_page: primary._source_page ?? secondary._source_page,
    has_figure: primary.has_figure || secondary.has_figure,
    figure_box_2d: primary.figure_box_2d ?? secondary.figure_box_2d,
  };
}

function mergeQuestionsByNumber(allQuestions: any[]): any[] {
  return mergeQuestionsByNumberShared(allQuestions, mergeQuestionEntries, log);
}

// VTU papers number questions consecutively 1..N (each usually split
// into a/b/c sub-parts). If whole numbers are absent from the middle
// of that range (e.g. 1,2,3,7,8,9,10 extracted but 4,5,6 nowhere),
// Gemini almost certainly skipped a chunk of a page while still
// returning perfectly valid JSON — the per-page try/catch can't see
// that. Used to trigger the targeted recovery pass below.
/** Whole question numbers (e.g. "5" from "Q.5 a.") that appear on a page per Gemini's quick inventory. */
async function listPageQuestionInventory(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  pageBase64: string,
  pageNumber: number,
  totalPages: number,
  helperModel: string = DEFAULT_MODELS.helper,
  thinking: string = DEFAULT_MODELS.thinking,
): Promise<{ numbers: number[]; hasQuestionText: boolean }> {
  const prompt = `This is page ${pageNumber} of ${totalPages} of a scanned university exam question paper.
List the main question numbers (the large numbers 1-10 before each a/b/c sub-part) that are PRINTED on this page, and whether ANY printed exam question text (including a continuation sub-part like "c." without its main number) appears on this page.
If this page is blank or contains only scanner speckles, watermarks, stamps, or blank margins with NO printed exam questions, return {"numbers": [], "has_question_text": false}.
Return JSON only: {"numbers": [<integers>], "has_question_text": true|false}. Do not guess; only report what is actually visible on this page.`;
  const result = await generateWithRetry(
    usage,
    genAI,
    helperModel,
    [{ inlineData: { data: pageBase64, mimeType: "application/pdf" } }, { text: prompt }],
    2,
    { temperature: 0.1, maxOutputTokens: 2048 },
    thinking,
  );
  const rawText = readModelResponse(result);
  const parsed = parseGeminiJsonObject<{ numbers?: unknown; has_question_text?: unknown }>(rawText);
  if (!Array.isArray(parsed.numbers)) throw new Error("Question inventory response is missing its numbers array");
  const numbers = parsed.numbers
    .map((n) => parseInt(String(n).match(/\d+/)?.[0] ?? "", 10))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 30);
  const hasQuestionText = parsed.has_question_text === false
    ? false
    : (parsed.has_question_text === true || numbers.length > 0);
  return { numbers, hasQuestionText };
}

const SIMPLE_PAGE_EXTRACTION_PROMPT = (
  pageNumber: number,
  totalPages: number,
  numbers: number[],
  topicContext: string = "",
) => `This is page ${pageNumber} of ${totalPages} of a scanned university exam question paper (may include handwriting, low-quality scans and circuit figures).
Extract EVERY question printed on this page, including all a/b/c sub-parts, in reading order. The page contains question number(s) ${numbers.join(", ")} — they MUST all be included.
${topicContext ? `${topicContext}\n` : ""}Return JSON only: {"questions":[{"question_number":"5a","stem":"...","marks":6,"topic_name":"exact matching topic name or concise new topic name","context":null,"instruction":null,"sub_parts":[],"visuals":[]}]}.
- "question_number" = canonical main number + lowercase sub-part letter WITHOUT "Q." prefix or spaces, e.g. "5a", "5b", "10c".
- "marks" = exact integer marks printed in the right margin for that question (e.g. 4, 5, 6, 7, 8, 10, 20); use null ONLY if no marks are printed anywhere for it.
- "topic_name" = required non-empty topic name (reuse an exact name from the known topics list above whenever it fits).
- Put the full question text in "stem" (keep normal English words separated by single spaces even when printed in italics/math; e.g. "at t = 0 after the network has attained a steady state").
- Do not skip questions that have circuit figures.`;

function questionVisibleText(q: any): string {
  const parts = [q?.stem, q?.instruction, q?.context, q?.question_text];
  for (const sp of Array.isArray(q?.sub_parts) ? q.sub_parts : []) parts.push(sp?.text, sp?.label);
  for (const t of Array.isArray(q?.tables) ? q.tables : []) parts.push(typeof t === "string" ? t : JSON.stringify(t));
  return parts.filter((p) => typeof p === "string" && p.trim()).join(" ").replace(/\s+/g, " ").trim();
}

// Free, deterministic quality check on a cheap-model extraction. Any hit
// means the paper is re-extracted with the PRIMARY model.
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

// Recent cheap-first outcomes for this subject, so Auto mode can learn from them.
async function loadSubjectHistory(supabase: any, aliasId: string, currentPaperId: string): Promise<SubjectHistory> {
  try {
    const { data: papers } = await supabase
      .from("question_paper")
      .select("id")
      .eq("subject_alias_id", aliasId)
      .neq("id", currentPaperId)
      .order("updated_at", { ascending: false })
      .limit(30);
    const ids = (papers ?? []).map((p: any) => p.id);
    if (ids.length === 0) return summarizeHistory([]);
    const { data: rows } = await supabase
      .from("ai_extraction_result")
      // Only the small decision object: full raw_response rows can be megabytes.
      .select("question_paper_id, decision:raw_response->decision, created_at")
      .in("question_paper_id", ids)
      .order("created_at", { ascending: false })
      .limit(80);
    return summarizeHistory(rows ?? []);
  } catch (err) {
    log(`WARNING: could not load subject history: ${(err as Error).message}`);
    return summarizeHistory([]);
  }
}

async function loadSubjectTextBaseline(supabase: any, aliasId: string, currentPaperId: string): Promise<number | null> {
  try {
    const { data: papers } = await supabase
      .from("question_paper")
      .select("id")
      .eq("subject_alias_id", aliasId)
      .neq("id", currentPaperId)
      .limit(8);
    const ids = (papers ?? []).map((p: any) => p.id);
    if (ids.length < 2) return null;
    const { data: rows } = await supabase
      .from("question_appearance")
      .select("question_text")
      .in("question_paper_id", ids)
      .limit(2000);
    const counts = (rows ?? []).map((r: any) => wordCount(String(r.question_text ?? ""))).filter((n: number) => n > 0);
    if (counts.length < 20) return null;
    return median(counts);
  } catch (err) {
    log(`WARNING: could not load subject text baseline: ${(err as Error).message}`);
    return null;
  }
}

function assessExtractionQuality(extraction: {
  questions: any[];
  failedPages: { pageNumber: number; reason: string }[];
  missingQuestionNumbers: number[];
}, baselineWordsPerQuestion: number | null = null, gate: QuestionExtractionSettings = AI_SETTINGS_DEFAULTS.questionExtraction): { escalate: boolean; reason: string } {
  const { questions, failedPages, missingQuestionNumbers } = extraction;
  if (gate.escalateOnFailedPages && failedPages.length > 0) return { escalate: true, reason: `${failedPages.length} page(s) failed` };
  if (questions.length === 0) return { escalate: true, reason: "no questions extracted" };
  if (gate.escalateOnMissingSubParts) {
    const missingSubParts = findMissingSubParts(questions);
    if (missingSubParts.length > 0) return { escalate: true, reason: `sub-question(s) ${missingSubParts.slice(0, 12).join(", ")} missing` };
  }
  if (gate.escalateOnMissingWholeNumbers && missingQuestionNumbers.length > 0) {
    return { escalate: true, reason: `question number(s) ${missingQuestionNumbers.join(", ")} missing after recovery` };
  }
  const short = gate.escalateOnShortText
    ? questions.filter((q) => questionVisibleText(q).length < GATE_SHORT_TEXT_CHARS).length
    : 0;
  const share = questions.length ? short / questions.length : 0;
  if (share > gate.maxShortTextShare) {
    return { escalate: true, reason: `${short}/${questions.length} question(s) have almost no readable text` };
  }
  if (gate.escalateOnShortVsHistory && baselineWordsPerQuestion && baselineWordsPerQuestion >= 8) {
    const cheapMedian = median(questions.map((q) => wordCount(questionVisibleText(q))));
    if (cheapMedian < baselineWordsPerQuestion * gate.minWordsRatioVsHistory) {
      return {
        escalate: true,
        reason: `question wording much shorter than this subject's papers (${Math.round(cheapMedian)} vs ~${Math.round(baselineWordsPerQuestion)} words)`,
      };
    }
  }
  return { escalate: false, reason: "" };
}

// Sub-part holes the cheap model can leave, e.g. 4a present but 4b/4c gone,
// or 4a/4b/4c next to an OR-alternate 5a/5c. Returns labels like "4b", "5b".
function findMissingSubParts(questions: any[]): string[] {
  return findMissingSubPartsShared(questions);
}

function findMissingWholeNumbers(questions: any[]): number[] {
  return findMissingWholeNumbersShared(questions);
}

async function extractQuestionsFromPdfPages(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  pageExtractor: PdfPageExtractor,
  promptParams: {
    univ: any;
    subject: any;
    paper: any;
    alias: any;
    topicContext: string;
  },
  models: ExtractionModels = DEFAULT_MODELS,
  processingStartedAt = Date.now(),
): Promise<{
  questions: any[];
  modelUsed: string;
  failedPages: { pageNumber: number; reason: string }[];
  totalPages: number;
  missingQuestionNumbers: number[];
}> {
  const pageCount = await pageExtractor.getPageCount();
  const pageBase64List: (string | null)[] = Array(pageCount).fill(null);
  log(`PDF has ${pageBase64List.length} page(s) — extracting questions per page`);

  async function getPageBase64(pageIndex: number): Promise<string> {
    const cached = pageBase64List[pageIndex];
    if (cached) return cached;
    const page = await pageExtractor.getPageBase64(pageIndex);
    pageBase64List[pageIndex] = page;
    return page;
  }

  const allQuestions: any[] = [];
  const failedPages: { pageNumber: number; reason: string }[] = [];
  const succeededPageIndices: number[] = [];
  const strong = strongPair(models);
  let modelUsed = models.primary;
  let extractedContentChars = 0;

  function appendQuestions(batch: any[]): void {
    const batchChars = batch.reduce((total, question) => total + JSON.stringify(question).length, 0);
    if (allQuestions.length + batch.length > MAX_QUESTIONS || extractedContentChars + batchChars > MAX_EXTRACTED_CONTENT_CHARS) {
      throw new PaperProcessingLimitError("Extracted content exceeded the total question/text limit");
    }
    extractedContentChars += batchChars;
    allQuestions.push(...batch);
  }

  type PagePassResult =
    | { ok: true; pageQuestions: any[]; pageModelUsed: string }
    | { ok: false; reason: string };
  const pagePassResults: PagePassResult[] = Array(pageBase64List.length);
  const pageIndices = Array.from({ length: pageBase64List.length }, (_, i) => i);

  await runWithConcurrency(pageIndices, PAGE_EXTRACT_CONCURRENCY, async (pageIndex) => {
    const pageNumber = pageIndex + 1;
    const pageBase64 = await getPageBase64(pageIndex);
    const prompt = buildExtractionPrompt({
      ...promptParams,
      pageNumber: pageBase64List.length > 1 ? pageNumber : undefined,
      totalPages: pageBase64List.length > 1 ? pageBase64List.length : undefined,
    });

    async function finishPageFromGeminiResult(
      result: any,
      pageModelUsed: string,
    ): Promise<PagePassResult> {
      const rawText = readModelResponse(result);
      log(`Page ${pageNumber} — Gemini responded with ${rawText.length} chars`);

      const pageQuestions = parseGeminiQuestionsResponse(rawText).map((question) => ({
        ...question,
        _source_page: pageNumber,
      }));
      log(`Page ${pageNumber} — parsed ${pageQuestions.length} questions`);

      const questionNumbers = pageQuestions
        .map((question) => String(question.question_number ?? "").trim())
        .filter(Boolean);

      if (questionNumbers.length > 0) {
        log(`Calling Gemini for page ${pageNumber} visual regions (model: ${models.helper})...`);
        const detection = await detectPageVisualRegions(usage,
          genAI,
          pageBase64,
          pageNumber,
          pageBase64List.length,
          questionNumbers,
          models.helper,
          models.thinking,
        );
        attachVisualsToPageQuestions(pageQuestions, pageNumber, detection);
        log(
          `Page ${pageNumber} — detected ${detection.visuals.length} visual region(s), ` +
          `${detection.question_blocks.length} full-question block(s)`,
        );
      }

      return { ok: true, pageQuestions, pageModelUsed };
    }

    // Isolate failures to THIS page only — a single stubborn page (most
    // often a RECITATION block) should not cost every other page's questions.
    try {
      log(
        `Calling Gemini for page ${pageNumber}/${pageBase64List.length} (model: ${models.primary})...`,
      );

      const { result, modelUsed: pageModelUsed } = await generateWithModelFallback(usage, genAI, [
        { inlineData: { data: pageBase64, mimeType: "application/pdf" } },
        { text: prompt },
      ], { maxOutputTokens: 32768 }, models);

      pagePassResults[pageIndex] = await finishPageFromGeminiResult(result, pageModelUsed);
    } catch (err) {
      if (err instanceof PaperProcessingLimitError) throw err;
      let reason = (err as Error).message;

      if (isRecitationError(err)) {
        try {
          log(
            `Page ${pageNumber} — RECITATION recovery pass (model: ${models.recitation})...`,
          );
          const result = await generateWithRetry(
            usage,
            genAI,
            models.recitation,
            [
              { inlineData: { data: pageBase64, mimeType: "application/pdf" } },
              { text: buildRecitationRecoveryPrompt(prompt) },
            ],
            3,
            { maxOutputTokens: 32768, temperature: 0.8 },
          );
          pagePassResults[pageIndex] = await finishPageFromGeminiResult(result, models.recitation);
          return;
        } catch (recoveryErr) {
          if (recoveryErr instanceof PaperProcessingLimitError) throw recoveryErr;
          reason = (recoveryErr as Error).message;
        }
      }

      log(`WARNING: page ${pageNumber}/${pageBase64List.length} failed and will be skipped: ${reason}`);
      pagePassResults[pageIndex] = { ok: false, reason };
    } finally {
      pageBase64List[pageIndex] = null;
    }
  });

  // Merge per-page results in strict page order so downstream numbering,
  // conflict tie-breaking, and limit checks remain 100% deterministic.
  for (let pageIndex = 0; pageIndex < pagePassResults.length; pageIndex++) {
    const res = pagePassResults[pageIndex];
    if (!res) continue;
    if (res.ok) {
      modelUsed = res.pageModelUsed;
      appendQuestions(res.pageQuestions);
      succeededPageIndices.push(pageIndex);
    } else {
      failedPages.push({ pageNumber: pageIndex + 1, reason: res.reason });
    }
  }

  if (allQuestions.length === 0 && failedPages.length === 0) {
    throw new Error("No valid questions were extracted from this PDF");
  }

  if (allQuestions.length === 0 && failedPages.length > 0) {
    // Nothing usable came out of ANY page — this is a real total
    // failure, not a partial one; let the caller mark the paper failed
    // with the same message shape as before.
    throw new Error(failedPages.map((p) => `Page ${p.pageNumber}: ${p.reason}`).join(" | "));
  }

  let mergedQuestions =
    pageBase64List.length > 1 ? mergeQuestionsByNumber(allQuestions) : allQuestions;

  if (pageBase64List.length > 1 && mergedQuestions.length !== allQuestions.length) {
    log(
      `Merged ${allQuestions.length} page-level question rows into ${mergedQuestions.length} unique question_number entries`
    );
  }

  // ── Completeness check + targeted recovery pass ─────────────
  // Gemini can return perfectly valid JSON that silently omits a chunk
  // of a dense page (observed: a page with 9 sub-questions across two
  // big data tables yielding only the last 2). The per-page try/catch
  // can't detect that, but a hole in the 1..N question numbering can:
  // VTU papers number consecutively, so extracted numbers {1,2,3,7,8,
  // 9,10} mean 4–6 were dropped somewhere. Re-ask each successfully-
  // extracted page for JUST the missing numbers once, then re-merge.
  let missingNumbers = findMissingWholeNumbers(mergedQuestions);
  if (missingNumbers.length > 0 && succeededPageIndices.length > 0) {
    log(
      `WARNING: whole question number(s) ${missingNumbers.join(", ")} absent after first pass — ` +
      `running targeted recovery pass over ${succeededPageIndices.length} page(s)`
    );

    const capturedList = mergedQuestions
      .map((q) => String(q.question_number ?? "").trim())
      .filter(Boolean)
      .join(", ");

    for (const pageIndex of succeededPageIndices) {
      if (Date.now() - processingStartedAt >= VERIFICATION_WALL_BUDGET_MS) {
        log("WARNING: recovery pass stopped early to stay within the Edge wall-clock budget");
        break;
      }
      const pageNumber = pageIndex + 1;
      try {
        const pageBase64 = await getPageBase64(pageIndex);
        const basePrompt = buildExtractionPrompt({
          ...promptParams,
          pageNumber: pageBase64List.length > 1 ? pageNumber : undefined,
          totalPages: pageBase64List.length > 1 ? pageBase64List.length : undefined,
        });
        const recoveryPrompt =
          `RECOVERY PASS: A first extraction pass over this paper captured ONLY these question numbers: ${capturedList}.\n` +
          `Question number(s) ${missingNumbers.join(", ")} (and their a/b/c sub-parts) were NOT captured and are believed to be printed somewhere in the paper.\n` +
          `Look at THIS page carefully. Extract ONLY the questions printed on this page whose question numbers are NOT in the captured list above.\n` +
          `If every question printed on this page is already in the captured list, return exactly {"questions": []}.\n\n` +
          basePrompt;

        const { result } = await generateWithModelFallback(usage, genAI, [
          { inlineData: { data: pageBase64, mimeType: "application/pdf" } },
          { text: recoveryPrompt },
        ], { maxOutputTokens: 32768 }, strong);

        const rawText = readModelResponse(result);
        const recovered = parseGeminiQuestionsResponse(rawText)
          .map((question) => ({ ...question, _source_page: pageNumber }))
          // Only accept genuinely-new numbers — don't let the recovery
          // pass overwrite first-pass entries with re-extractions.
          .filter((question) => {
            const main = extractMainQuestionNumber(question.question_number, MAX_QUESTION_NUMBER);
            return main !== null && missingNumbers.includes(main);
          });

        if (recovered.length > 0) {
          log(`Recovery pass: page ${pageNumber} recovered ${recovered.length} question(s): ${recovered.map((q) => q.question_number).join(", ")}`);
          appendQuestions(recovered);
        }
      } catch (err) {
        if (err instanceof PaperProcessingLimitError) throw err;
        log(`WARNING: recovery pass failed for page ${pageNumber} (non-fatal): ${(err as Error).message}`);
      } finally {
        pageBase64List[pageIndex] = null;
      }

      // Stop early once nothing is missing anymore.
      mergedQuestions = mergeQuestionsByNumber(allQuestions);
      missingNumbers = findMissingWholeNumbers(mergedQuestions);
      if (missingNumbers.length === 0) break;
    }

    if (missingNumbers.length > 0) {
      log(`WARNING: question number(s) ${missingNumbers.join(", ")} still missing after recovery pass — flagging for admin review.`);
    }
  }

  // ── Page inventory verification ─────────────────────────────────
  // A page can return valid JSON that silently omits whole questions
  // (observed: page 3 of a BEE302 paper yielded Q7 but dropped Q5/Q6).
  // Ask Gemini which main numbers are printed on each page and
  // re-extract that page with a short, focused prompt for any number
  // the first pass missed.
  type InventoryOutcome = { blankConfirmed?: boolean; fresh?: any[] };
  const inventoryOutcomes = new Map<number, InventoryOutcome>();
  const knownQuestionKeys = new Set(mergedQuestions.map((q) => normalizeQuestionNumberKey(String(q.question_number ?? ""))));
  let inventoryBudgetWarned = false;

  await runWithConcurrency(succeededPageIndices, PAGE_EXTRACT_CONCURRENCY, async (pageIndex) => {
    if (Date.now() - processingStartedAt >= VERIFICATION_WALL_BUDGET_MS) {
      if (!inventoryBudgetWarned) {
        inventoryBudgetWarned = true;
        log("WARNING: page inventory verification stopped early to stay within the Edge wall-clock budget");
      }
      return;
    }
    const pageNumber = pageIndex + 1;
    try {
      const pageBase64 = await getPageBase64(pageIndex);
      const { numbers: inventory, hasQuestionText } = await listPageQuestionInventory(
        usage,
        genAI,
        pageBase64,
        pageNumber,
        pageBase64List.length,
        models.helper,
        models.thinking,
      );
      if (!hasQuestionText && inventory.length === 0) {
        inventoryOutcomes.set(pageIndex, { blankConfirmed: true });
        return;
      }
      const capturedOnPage = new Set<number>();
      for (const q of mergedQuestions) {
        if (Number(q._source_page) !== pageNumber) continue;
        const main = extractMainQuestionNumber(q.question_number, MAX_QUESTION_NUMBER);
        if (main !== null) capturedOnPage.add(main);
      }
      const missingOnPage = Array.from(new Set(inventory)).filter((n) => !capturedOnPage.has(n));
      if (missingOnPage.length === 0) return;
      if (Date.now() - processingStartedAt >= VERIFICATION_WALL_BUDGET_MS) return;
      log(`WARNING: page ${pageNumber} inventory lists question(s) ${missingOnPage.join(", ")} that the first pass omitted — re-extracting page`);

      const { result } = await generateWithModelFallback(usage, genAI, [
        { inlineData: { data: pageBase64, mimeType: "application/pdf" } },
        { text: SIMPLE_PAGE_EXTRACTION_PROMPT(pageNumber, pageBase64List.length, missingOnPage, promptParams.topicContext) },
      ], { maxOutputTokens: 16384, temperature: 0.2 }, strong);

      const rawText = readModelResponse(result);
      const recovered = parseGeminiQuestionsResponse(rawText)
        .map((q: any) => ({ ...q, _source_page: pageNumber }))
        .filter((q: any) => {
          const main = extractMainQuestionNumber(q.question_number, MAX_QUESTION_NUMBER);
          return main !== null && missingOnPage.includes(main);
        });
      if (recovered.length > 0) {
        const fresh = recovered.filter((q: any) => !knownQuestionKeys.has(normalizeQuestionNumberKey(String(q.question_number ?? ""))));
        if (fresh.length > 0) {
          const qNums = fresh.map((q: any) => String(q.question_number ?? "").trim()).filter(Boolean);
          const detection = await detectPageVisualRegions(usage, genAI, pageBase64, pageNumber, pageBase64List.length, qNums, models.helper, models.thinking);
          attachVisualsToPageQuestionsImpl(fresh, pageNumber, detection);
          log(`Page ${pageNumber} inventory recovery: added ${fresh.length} question(s): ${qNums.join(", ")}`);
          inventoryOutcomes.set(pageIndex, { fresh });
        }
      }
    } catch (err) {
      if (err instanceof PaperProcessingLimitError) throw err;
      log(`WARNING: page ${pageNumber} inventory check failed (non-fatal): ${(err as Error).message}`);
    } finally {
      pageBase64List[pageIndex] = null;
    }
  });

  for (const pageIndex of succeededPageIndices) {
    const outcome = inventoryOutcomes.get(pageIndex);
    if (!outcome) continue;
    const pageNumber = pageIndex + 1;
    if (outcome.blankConfirmed) {
      const beforeCount = allQuestions.length;
      for (let idx = allQuestions.length - 1; idx >= 0; idx--) {
        if (Number(allQuestions[idx]?._source_page) === pageNumber) {
          allQuestions.splice(idx, 1);
        }
      }
      const removed = beforeCount - allQuestions.length;
      if (removed > 0) {
        log(`WARNING: page ${pageNumber} visual inventory confirmed NO printed questions (blank/non-question scan) — discarded ${removed} hallucinated question(s)`);
      }
    } else if (outcome.fresh?.length) {
      const freshDeduped = outcome.fresh.filter((q: any) => {
        const key = normalizeQuestionNumberKey(String(q.question_number ?? ""));
        if (knownQuestionKeys.has(key)) return false;
        knownQuestionKeys.add(key);
        return true;
      });
      if (freshDeduped.length > 0) appendQuestions(freshDeduped);
    }
  }
  mergedQuestions = mergeQuestionsByNumber(allQuestions);
  missingNumbers = findMissingWholeNumbers(mergedQuestions);

  return {
    questions: mergedQuestions,
    modelUsed,
    failedPages,
    totalPages: pageBase64List.length,
    missingQuestionNumbers: missingNumbers,
  };
}

// Finding 2: Before refusing persistence on conflicting duplicate marks,
// run one focused single-page verification with the stronger fallback model.
// Marks are secondary to question content, so a conflict never fails the
// paper: if verification can't settle it, the majority reading (ties -> the
// first-seen reading) is kept and the pick is reported for admin review.
export interface MarksConflictResolution {
  key: string;
  readings: number[];
  pages: number[];
  picked: number;
  source: "verification" | "majority" | "first";
}

const VERIFICATION_WALL_BUDGET_MS = 110_000;

async function reconcileConflictingMarks(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  pageExtractor: PdfPageExtractor,
  questions: any[],
  models: ExtractionModels,
  processingStartedAt: number,
): Promise<{ questions: any[]; resolutions: MarksConflictResolution[] }> {
  const conflicts = findConflictingMarkGroups(questions);
  if (conflicts.length === 0) return { questions, resolutions: [] };

  const dropIndices = new Set<number>();
  const replacements = new Map<number, any>();
  const resolutions: MarksConflictResolution[] = [];

  for (const group of conflicts) {
    const candidatePages = group.pages.length > 0 ? group.pages.slice(0, 2) : [1];
    let resolvedMark: number | null = null;
    let verifiedPage: number | null = null;

    if (Date.now() - processingStartedAt < VERIFICATION_WALL_BUDGET_MS) {
      for (const pageNum of candidatePages) {
        if (Date.now() - processingStartedAt >= VERIFICATION_WALL_BUDGET_MS) break;
        try {
          const pageBase64 = await pageExtractor.getPageBase64(pageNum - 1);
          if (!pageBase64) continue;
          const prompt =
            `Look carefully at question ${group.key} on this scanned exam paper page (page ${pageNum}).\n` +
            `Earlier passes disagreed on its printed marks: ${group.distinctMarks.join(" vs ")}.\n` +
            `Read the EXACT integer marks printed in the marks column for question ${group.key}.\n` +
            `Return JSON only: {"found": true, "marks": <integer>} or {"found": false, "marks": null} if question ${group.key} is not on this page.`;
          const result = await generateWithRetry(
            usage,
            genAI,
            models.fallback,
            [{ inlineData: { data: pageBase64, mimeType: "application/pdf" } }, { text: prompt }],
            2,
            { temperature: 0.0, maxOutputTokens: 2048 },
            models.thinking,
          );
          const parsed = parseGeminiJsonObject<{ found?: unknown; marks?: unknown }>(readModelResponse(result));
          if (parsed.found === false) continue;
          const m = normalizeMarks(parsed.marks);
          if (typeof m === "number") {
            resolvedMark = m;
            verifiedPage = pageNum;
            break;
          }
        } catch (err) {
          log(`WARNING: marks conflict verification failed for ${group.key} on page ${pageNum}: ${(err as Error).message}`);
        }
      }
    }

    let markSource: MarksConflictResolution["source"] = "verification";
    if (resolvedMark === null) {
      const majority = pickFallbackMark(group.entries);
      if (majority === null) continue; // no usable marks on any entry; handled downstream
      resolvedMark = majority;
      markSource = "majority";
      log(
        `WARNING: marks conflict for ${group.key} (${group.distinctMarks.join(" vs ")}) not settled by verification; ` +
        `keeping ${resolvedMark} marks (non-fatal).`,
      );
    }

    const verifiedEntries = verifiedPage !== null
      ? group.entries.filter((entry) => Number(entry?._source_page) === verifiedPage)
      : [];
    const entriesToMerge = verifiedEntries.length > 0 ? verifiedEntries : group.entries;
    let merged = entriesToMerge[0];
    for (let idx = 1; idx < entriesToMerge.length; idx++) {
      merged = mergeQuestionEntries(merged, entriesToMerge[idx]);
    }
    merged = {
      ...merged,
      question_number: group.key,
      marks: resolvedMark,
    };
    replacements.set(group.indices[0], merged);
    for (let idx = 1; idx < group.indices.length; idx++) {
      dropIndices.add(group.indices[idx]);
    }
    log(`Marks conflict resolved for ${group.key} (${group.distinctMarks.join(" vs ")} -> ${resolvedMark} marks via ${markSource})`);
    resolutions.push({ key: group.key, readings: group.distinctMarks, pages: group.pages, picked: resolvedMark, source: markSource });
  }

  const reconciled: any[] = [];
  questions.forEach((q, idx) => {
    if (dropIndices.has(idx)) return;
    reconciled.push(replacements.has(idx) ? replacements.get(idx) : q);
  });
  return { questions: reconciled, resolutions };
}

// Finding 4: Detect VTU main-question groups whose sub-part marks sum deviates
// from the paper's modal group total (e.g. Q10 summing to 22 vs modal 20) and
// re-read the marks column on just that page with the stronger fallback model.
async function verifyAnomalousMarkGroupSums(
  usage: UsageCollector,
  genAI: GoogleGenerativeAI,
  pageExtractor: PdfPageExtractor,
  questions: any[],
  models: ExtractionModels,
  processingStartedAt: number,
): Promise<MarkGroupSumAnomaly[]> {
  const initial = detectMarkGroupSumAnomalies(questions);
  if (initial.anomalies.length === 0) return [];

  log(
    `WARNING: detected ${initial.anomalies.length} main question mark-sum anomaly(ies) vs modal ${initial.expectedSum} marks: ` +
    initial.anomalies.map((a) => `Q${a.mainNumber}=${a.sum}`).join(", "),
  );

  // Bound verification calls to at most 3 anomalous groups per paper.
  for (const anomaly of initial.anomalies.slice(0, 3)) {
    if (Date.now() - processingStartedAt >= VERIFICATION_WALL_BUDGET_MS) {
      log(`Skipping remaining mark-sum verification to preserve wall-clock budget.`);
      break;
    }
    const pageNum = anomaly.pages[0];
    if (!pageNum) continue;
    try {
      const pageBase64 = await pageExtractor.getPageBase64(pageNum - 1);
      if (!pageBase64) continue;

      const listing = anomaly.questions.map((item) => `${item.questionNumber}: ${item.marks}`).join(", ");
      const prompt =
        `Look carefully at main question Q${anomaly.mainNumber} on page ${pageNum} of this scanned exam paper.\n` +
        `Our first pass read its sub-part marks as: ${listing} (sum = ${anomaly.sum}), whereas most other main questions on this paper sum to ${anomaly.expectedSum}.\n` +
        `Re-read ONLY the exact printed integer marks in the right-hand marks column for each sub-part of Q${anomaly.mainNumber} (${anomaly.questions.map((q) => q.questionNumber).join(", ")}).\n` +
        `Do not invent numbers — report only what is actually printed on the scan.\n` +
        `Return JSON only: {"marks": {${anomaly.questions.map((q) => `"${q.questionNumber}": <integer>`).join(", ")}}}.`;

      const result = await generateWithRetry(
        usage,
        genAI,
        models.fallback,
        [{ inlineData: { data: pageBase64, mimeType: "application/pdf" } }, { text: prompt }],
        2,
        { temperature: 0.0, maxOutputTokens: 2048 },
        models.thinking,
      );
      const parsed = parseGeminiJsonObject<{ marks?: Record<string, unknown> }>(readModelResponse(result));
      if (!isRecord(parsed.marks)) continue;

      const verified = new Map<number, number>();
      let verifiedSum = 0;
      let allValid = true;
      for (const item of anomaly.questions) {
        const rawVal = parsed.marks[item.questionNumber] ?? parsed.marks[`Q${item.questionNumber}`] ?? parsed.marks[`Q.${item.questionNumber}`];
        const m = normalizeMarks(rawVal);
        if (typeof m !== "number") {
          allValid = false;
          break;
        }
        verified.set(item.index, m);
        verifiedSum += m;
      }

      if (allValid && verifiedSum === anomaly.expectedSum) {
        const changes: string[] = [];
        for (const item of anomaly.questions) {
          const newMark = verified.get(item.index)!;
          if (newMark !== item.marks) {
            changes.push(`${item.questionNumber} ${item.marks}->${newMark}`);
            questions[item.index].marks = newMark;
          }
        }
        if (changes.length > 0) {
          log(`Marks verification corrected Q${anomaly.mainNumber} (sum ${anomaly.sum}->${verifiedSum}): ${changes.join(", ")}`);
        }
      }
    } catch (err) {
      log(`WARNING: mark-sum verification failed for Q${anomaly.mainNumber} (non-fatal): ${(err as Error).message}`);
    }
  }

  return detectMarkGroupSumAnomalies(questions).anomalies;
}

function paperIssueContextFromRow(paper: any, callerStoragePath?: string) {
  const alias = paper?.subject_alias;
  const subject = alias?.subject;
  return {
    storagePath: callerStoragePath ?? paper?.storage_path ?? paper?.file_name ?? "unknown",
    fileName: paper?.file_name ?? null,
    folderSubjectName: subject?.full_name ?? alias?.full_name ?? null,
    folderCanonicalName: subject?.canonical_name ?? null,
    year: paper?.year ?? null,
    session: paper?.session ?? null,
  };
}

async function markPaperFailed(
  supabase: any,
  paperId: string,
  msg: string,
  context?: {
    storagePath?: string | null;
    fileName?: string | null;
    folderSubjectName?: string | null;
    folderCanonicalName?: string | null;
    year?: number | null;
    session?: string | null;
  },
): Promise<void> {
  const userMessage = buildExtractionIssueFromError({
    questionPaperId: paperId,
    storagePath: context?.storagePath ?? "unknown",
    fileName: context?.fileName ?? null,
    technicalDetail: msg,
    folderSubjectName: context?.folderSubjectName ?? null,
    folderCanonicalName: context?.folderCanonicalName ?? null,
    year: context?.year ?? null,
    session: context?.session ?? null,
  });

  let statusError: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await supabase
      .from("question_paper")
      .update({
        processing_status: "failed",
        processing_error: userMessage.message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", paperId)
      .eq("processing_status", "processing");
    statusError = error;
    if (!statusError) break;
    if (attempt === 0) await delay(retryBackoffMs(attempt));
  }
  if (statusError) {
    throw new Error("Could not persist failed processing status; retryable database failure");
  }

  const usage = globalUsageByPaper.get(paperId);
  if (usage) {
    await recordExtractionUsage(supabase, paperId, usage, {
      questionCount: null, processingMs: 0, modelUsed: "failed",
    }).catch(() => {});
    globalUsageByPaper.delete(paperId);
  }

  await supabase.from("ai_processing_log").insert({
    question_paper_id: paperId,
    status: "failed",
    error_message: safeDiagnostic(msg),
  });

  await recordPaperIssue(supabase, userMessage);
}

// ── process one paper (throws on hard failure so caller can retry) ──

async function processQuestionPaper(
  supabase: any,
  genAI: GoogleGenerativeAI,
  body: any
): Promise<Response> {
  const paper_id: string | undefined = body.paper_id;
  if (!paper_id) throw new Error("paper_id is required");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paper_id)) {
    throw new Error("paper_id must be a valid UUID");
  }

  // Caller paths are fallbacks for legacy rows, never overrides of the row.
  const callerStoragePath: string | undefined = body.storage_path;

  log(`Starting for paper_id=${paper_id}`);

  // ── STEP 1: Claim this paper for processing ────────────────
  // claim_question_paper_for_processing returns JSONB
  // { success, ... }, not a bare boolean. Pending and failed
  // papers can be claimed — so a prior failed attempt can be
  // reclaimed on retry.
  const { data: claimResult, error: claimErr } = await supabase.rpc(
    "claim_question_paper_for_processing",
    { p_paper_id: paper_id }
  );

  if (claimErr) {
    throw new Error(`Failed to claim paper_id=${paper_id}: ${claimErr.message}`);
  }

  const claimed = claimResult === true || claimResult?.success === true;
  if (!claimed) {
    const { data: existingStatus } = await supabase
      .from("question_paper")
      .select("processing_status")
      .eq("id", paper_id)
      .maybeSingle();
    if (existingStatus?.processing_status === "completed") {
      log(`IDEMPOTENT: paper_id=${paper_id} is already completed; returning 200.`);
      return jsonResponse({ success: true, already_completed: true, paper_id }, 200);
    }
    const msg = `paper_id=${paper_id} could not be claimed — it's likely already processing or completed. Skipping to avoid duplicate processing.`;
    log(`SKIPPED: ${msg}`);
    return jsonResponse({ success: false, retryable: false, skipped: true, error: msg }, 409);
  }

  const processingStartedAt = Date.now();
  const usage: UsageCollector = new Map();
  globalUsageByPaper.set(paper_id, usage);

  await supabase.from("ai_processing_log").insert({
    question_paper_id: paper_id,
    status: "processing",
    error_message: "Started",
  });

  // ── STEP 2: Fetch full paper chain, INCLUDING topics ──────
  const { data: paper, error: pErr } = await supabase
    .from("question_paper")
    .select(`
      id, year, session, file_name, pdf_url, storage_path,
      subject_alias (
        id, semester, full_name,
        subject (
          id, canonical_name, full_name, university_id,
          university ( id, short_name, name ),
          topic ( id, name, unit_number, is_active )
        )
      )
    `)
    .eq("id", paper_id)
    .single();

  if (pErr || !paper) throw new NonRetryableProcessingError("paper_not_found", `Paper not found: ${pErr?.message}`, 404);

  const alias = paper.subject_alias as any;
  const subject = alias.subject as any;
  const univ = subject.university as any;
  const topics = (subject.topic ?? []) as any[];

  log(`Resolved: ${univ.short_name} | ${subject.canonical_name} | ${paper.year} ${paper.session}`);

  // ── STEP 3: Download PDF from Storage ─────────────────────
  // storage_path is the full bucket-relative path (e.g.
  // "VTU/BE/CSE/CN/cn-2022-aug.pdf"). Trust the row first so an internal
  // caller cannot accidentally parse another paper's object under this id.
  const downloadPath = (paper as any).storage_path ?? callerStoragePath ?? paper.file_name;
  if (!downloadPath) {
    throw new Error("Neither storage_path nor file_name is set on paper row");
  }

  const { data: fileData, error: dlErr } = await supabase.storage
    .from("question-papers")
    .download(downloadPath);

  if (dlErr || !fileData) throw new Error(`Download failed: ${dlErr?.message}`);

  if (!fileData.size) throw new NonRetryableProcessingError("invalid_pdf", "Downloaded PDF is empty", 422);
  if (fileData.size > MAX_PDF_BYTES) throw new NonRetryableProcessingError("invalid_pdf", "PDF exceeds the 50 MB size limit", 422);
  const mimeType = (fileData.type ?? "").trim().toLowerCase();
  if (!mimeType) throw new NonRetryableProcessingError("invalid_pdf", "Downloaded PDF MIME type is missing", 422);
  if (!["application/pdf", "application/x-pdf", "application/octet-stream"].includes(mimeType)) {
    throw new NonRetryableProcessingError("invalid_pdf", "Downloaded file MIME type is not a supported PDF type", 422);
  }
  const pdfBytes = new Uint8Array(await fileData.arrayBuffer());
  if (!pdfBytes.length) throw new Error("Downloaded PDF is empty");
  if (pdfBytes.length > MAX_PDF_BYTES) throw new Error("PDF exceeds the 50 MB size limit");
  const magic = "%PDF-";
  if (pdfBytes.length < magic.length ||
      !pdfBytes.subarray(0, magic.length).every((byte, index) => byte === magic.charCodeAt(index))) {
    throw new Error("Invalid PDF: missing %PDF- magic bytes");
  }

  log(`PDF downloaded — ${pdfBytes.length} bytes from ${downloadPath}`);

  // ── STEP 3b: Compute file hash, check for duplicate paper ──
  const hashBuffer = await crypto.subtle.digest("SHA-256", pdfBytes);
  const fileHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  log(`File hash: ${fileHash}`);

  // Scoped to the same subject_alias (not global) — cross-listed
  // electives shared between branches (e.g. "10CS/IS832") are
  // separate `subject` rows with their own alias, so the exact same
  // physical PDF legitimately needs its own question_paper row under
  // each branch's alias. Only flag as a duplicate if it's a re-upload
  // for the SAME subject_alias.
  const { data: existingPaper, error: duplicateErr } = await supabase
    .from("question_paper")
    .select("id, year, session")
    .eq("file_hash", fileHash)
    .eq("subject_alias_id", alias.id)
    .neq("id", paper_id)
    .maybeSingle();
  if (duplicateErr) throw new Error("Duplicate PDF check failed");

  const issueContext = paperIssueContextFromRow(paper, downloadPath);

  if (existingPaper) {
    const msg = `Duplicate PDF detected — identical content already processed as question_paper id=${existingPaper.id} (${existingPaper.year} ${existingPaper.session}). Skipping re-processing to avoid duplicate question_appearance rows.`;
    log(msg);

    await markPaperFailed(supabase, paper_id, msg, issueContext);

    return jsonResponse({ success: false, error: msg, duplicate_of: existingPaper.id }, 409);
  }

  // Store the hash now so this paper itself becomes the
  // reference point for any future duplicate check.
  const { error: hashUpdateError } = await supabase
    .from("question_paper")
    .update({ file_hash: fileHash })
    .eq("id", paper_id);
  if (hashUpdateError) throw new Error("Could not save the PDF content hash");

  // ── STEP 4 + 5: Extract questions page-by-page via Gemini ─
  const topicLines = topics.slice(0, MAX_TOPICS).flatMap((t) => {
    const name = limitedText(t.name, 150)?.replace(/[\r\n\t]+/g, " ");
    return name ? [`  - "${name}" (unit: ${normalizeTopicUnitNumber(t.unit_number) ?? "?"}, active: ${t.is_active === true})`] : [];
  });
  let topicContext = topicLines.length > 0
    ? topicLines.join("\n").slice(0, MAX_TOPIC_CONTEXT_CHARS)
    : "  (No topics defined yet — infer topics from paper content)";
  if (topics.length > MAX_TOPICS || topicLines.join("\n").length > MAX_TOPIC_CONTEXT_CHARS) {
    log("WARNING: topic context truncated to the bounded prompt budget");
  }

  const ai = await loadAiSettings(supabase);
  const qcfg = ai.questionExtraction;
  const subjectText = `${subject?.full_name ?? ""} ${subject?.canonical_name ?? ""}`.toLowerCase();
  const pageExtractor = createPdfPageExtractor(pdfBytes);
  const pageCount = await pageExtractor.getPageCount();
  let plan: ExtractionPlan;
  if (qcfg.mode === "auto") {
    const history = await loadSubjectHistory(supabase, alias.id, paper_id);
    plan = decideExtractionPlan({ subjectText, pageCount, history, settings: qcfg });
    log(`Auto plan: cheapFirst=${plan.cheapFirst} pages=${pageCount} history=${JSON.stringify(history)} — ${plan.reason}`);
  } else {
    const keywords = qcfg.alwaysPrimarySubjects.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
    plan = {
      cheapFirst: qcfg.cheapFirstEnabled && !keywords.some((k) => subjectText.includes(k)),
      cheapModel: qcfg.cheapModel,
      primaryModel: qcfg.primaryModel,
      fallbackModel: qcfg.fallbackModel,
      escalateModel: qcfg.escalateModel,
      helperModel: qcfg.helperModel,
      thinking: qcfg.primaryThinkingLevel,
      recitation: qcfg.recitationRecoveryModel,
      reason: "manual settings",
    };
    log(`Manual plan: ${JSON.stringify(plan)}`);
  }
  const q = qcfg.mode === "auto"
    ? { ...qcfg, cheapFirstEnabled: plan.cheapFirst, cheapModel: plan.cheapModel, escalateModel: plan.escalateModel }
    : qcfg;
  const models: ExtractionModels = { primary: plan.primaryModel, fallback: plan.fallbackModel, thinking: plan.thinking, helper: plan.helperModel, recitation: plan.recitation };
  const escalateModels: ExtractionModels = { ...models, primary: plan.escalateModel };
  const useCheapFirst = plan.cheapFirst;
  let outcome: ExtractionOutcome = "primary";
  log(`Plan: primary=${models.primary} fallback=${models.fallback} helper=${models.helper} cheapFirst=${useCheapFirst} cheap=${plan.cheapModel} escalate=${plan.escalateModel}`);
  const promptParams = { univ, subject, paper, alias, topicContext };
  let escalated = false;
  let escalationSkippedReason = "";
  let extraction!: Awaited<ReturnType<typeof extractQuestionsFromPdfPages>>;
  let questions: any[] = [];
  let marksConflictResolutions: MarksConflictResolution[] = [];
  let unresolvedMarkSumAnomalies: MarkGroupSumAnomaly[] = [];
  let modelUsed = "";
  try {
    extraction = await extractQuestionsFromPdfPages(
      usage,
      genAI,
      pageExtractor,
      promptParams,
      useCheapFirst ? { ...models, primary: qcfg.cheapModel, fallback: models.primary } : models,
      processingStartedAt,
    );
    if (useCheapFirst) {
      const baseline = q.escalateOnShortVsHistory ? await loadSubjectTextBaseline(supabase, alias.id, paper_id) : null;
      if (baseline) log(`Cheap-first: subject baseline ~${Math.round(baseline)} words/question`);
      const gate = assessExtractionQuality(extraction, baseline, q);
      if (gate.escalate) {
        // Free-plan wall clock is 150s per request; the strong model runs ~2.5x
        // slower than the cheap one. Skip the re-read (and flag the paper)
        // when it would not finish in time — a timeout would lose everything.
        const elapsedCheap = Date.now() - processingStartedAt;
        const estimatedStrongMs = elapsedCheap * 2.5;
        const remainingMs = ESCALATION_WALL_BUDGET_MS - elapsedCheap;
        if (estimatedStrongMs > remainingMs) {
          outcome = "low-quality-skipped";
          log(`Cheap-first: ${plan.cheapModel} result has warnings (${gate.reason}) but skipping ${qcfg.escalateModel} re-read — ` +
            `estimated ${Math.round(estimatedStrongMs / 1000)}s vs ${Math.round(remainingMs / 1000)}s left`);
          escalationSkippedReason = gate.reason;
        } else {
          log(`Cheap-first: ${plan.cheapModel} result rejected (${gate.reason}) — re-extracting with ${plan.escalateModel}`);
          escalated = true;
          outcome = "escalated";
          extraction = await extractQuestionsFromPdfPages(usage, genAI, pageExtractor, promptParams, escalateModels, processingStartedAt);
        }
      } else {
        outcome = "cheap-accepted";
        log(`Cheap-first: ${plan.cheapModel} result accepted (${extraction.questions.length} questions)`);
      }
    } else if (qcfg.cheapFirstEnabled) {
      log(`Cheap-first skipped for text-heavy subject — using ${models.primary}`);
    }
    questions = extraction.questions;
    modelUsed = `${extraction.modelUsed}${escalated ? "+escalated" : ""}${escalationSkippedReason ? "+low-quality" : ""}`;

    log(`Extraction served by model: ${modelUsed}`);
    log(`Parsed ${questions.length} questions total`);
    if (extraction.failedPages.length > 0) {
      log(`WARNING: ${extraction.failedPages.length} page(s) could not be extracted and were skipped — paper will still complete with the remaining questions.`);
    }

    // Reconcile any duplicate-question marks conflicts via targeted single-page
    // verification; falls back to majority/first mark instead of failing.
    const marksConflictResult = await reconcileConflictingMarks(usage, genAI, pageExtractor, questions, models, processingStartedAt);
    questions = marksConflictResult.questions;
    marksConflictResolutions = [...marksConflictResult.resolutions];

    // Verify any main-question mark-sum anomalies against the paper's modal
    // group total (e.g. 22 vs 20 on standard VTU papers; Finding 4).
    unresolvedMarkSumAnomalies = await verifyAnomalousMarkGroupSums(usage, genAI, pageExtractor, questions, models, processingStartedAt);
  } finally {
    // Release pdf-lib document AST before embeddings & PDFium diagram cropping
    // so peak heap stays well inside the Edge Function memory budget.
    pageExtractor.dispose();
  }
  const { failedPages, totalPages, missingQuestionNumbers } = extraction;

  logMissingOrAlternates(questions);

  const marksByQuestionNumber = new Map<string, number | null>();
  for (const question of questions) {
    const key = canonicalQuestionNumberKey(question.question_number);
    const marks = normalizeMarks(question.marks);
    if (marks === undefined) {
      throw new NonRetryableProcessingError("invalid_marks", `Question ${question.question_number ?? "?"} has invalid marks`, 422);
    }
    if (marksByQuestionNumber.has(key) && marksByQuestionNumber.get(key) !== marks) {
      // Marks are secondary to question content: keep the first reading for
      // this paper instead of failing, and report the pick for review.
      const prev = marksByQuestionNumber.get(key);
      const kept = typeof prev === "number" ? prev : (typeof marks === "number" ? marks : null);
      marksByQuestionNumber.set(key, kept);
      log(
        `WARNING: duplicate question ${question.question_number} carried different marks (${prev} vs ${marks}); keeping ${kept} (non-fatal).`,
      );
      if (typeof kept === "number" && typeof prev === "number" && typeof marks === "number") {
        marksConflictResolutions.push({
          key: String(question.question_number ?? key),
          readings: [prev, marks],
          pages: [Number(question._source_page)].filter((p) => Number.isInteger(p) && p > 0),
          picked: kept,
          source: "first",
        });
      }
      question.marks = kept;
      continue;
    }
    marksByQuestionNumber.set(key, marks);
  }

  const normalizedContents = questions.map((q: any) => normalizeContent(q, totalPages));
  const flattenedTexts = normalizedContents.map((c) => flattenContent(c));

  // ── STEP 6: Generate embeddings for semantic dedup ────────
  const rawEmbeddingTexts = normalizedContents.map((c) => embeddingTextFor(c));

  const blankIndices = new Set<number>();
  rawEmbeddingTexts.forEach((text, i) => {
    if (!text || !text.trim()) {
      blankIndices.add(i);
      log(`WARNING: question_number=${questions[i]?.question_number ?? "?"} produced blank embedding text — skipping dedup for this question (will insert as new rather than risk a false match).`);
    }
  });

  const textsToEmbed = rawEmbeddingTexts.filter((_, i) => !blankIndices.has(i));
  log(`Generating embeddings for ${textsToEmbed.length}/${questions.length} questions (model: ${EMBEDDING_MODEL}; ${blankIndices.size} skipped as blank)...`);

  const embeddedSubset = await embedQuestionTexts(genAI, textsToEmbed);

  const embeddings: (number[] | null)[] = [];
  let subsetCursor = 0;
  for (let i = 0; i < questions.length; i++) {
    embeddings.push(blankIndices.has(i) ? null : embeddedSubset[subsetCursor++] ?? null);
  }

  const missingEmbeddingIndices = questions.map((_, i) => i)
    .filter((i) => !blankIndices.has(i) && embeddings[i] === null);
  if (missingEmbeddingIndices.length > 0) {
    const priorEmbeddings = await loadPriorQuestionEmbeddings(supabase, paper_id);
    let reused = 0;
    for (const i of missingEmbeddingIndices) {
      const prior = priorEmbeddings.get(embeddingLookupKey(
        questions[i].question_number, rawEmbeddingTexts[i], questions[i].marks,
      ));
      if (prior) {
        embeddings[i] = prior;
        reused += 1;
      }
    }
    if (reused > 0) log(`Reused ${reused} prior embedding(s) to avoid duplicate question rows on reprocessing`);
  }

  try {
    await attachExtractedVisualImages(supabase, paper_id, pdfBytes, questions, normalizedContents);
  } finally {
    await releasePageDoc();
  }
  const embeddedCount = embeddings.filter((e) => e !== null).length;
  log(`Embeddings generated for ${embeddedCount}/${questions.length} questions`);

  await recordExtractionUsage(supabase, paper_id, usage, {
    questionCount: questions.length,
    processingMs: Date.now() - processingStartedAt,
    modelUsed,
    decision: {
      mode: qcfg.mode,
      reason: plan.reason,
      outcome,
      usedCheap: useCheapFirst,
      pageCount,
      cheapModel: plan.cheapModel,
      primaryModel: plan.primaryModel,
      escalateModel: plan.escalateModel,
    },
  });

  // ── STEP 7: Build payload for RPC ─────────────────────────
  // Finding 3: Guarantee every question carries a non-empty topic_name before
  // calling process_question_paper so DB NOT NULL on question.topic_id never trips.
  const topicRepair = ensureQuestionTopics(questions, topics);
  if (topicRepair.inherited.length > 0) {
    log(`Inherited sibling topic_name for ${topicRepair.inherited.length} question(s): ${topicRepair.inherited.join(", ")}`);
  }
  if (topicRepair.fallback.length > 0) {
    log(`WARNING: assigned fallback topic_name for ${topicRepair.fallback.length} question(s): ${topicRepair.fallback.join(", ")}`);
  }

  const enrichedQuestions = questions.map((q: any, i: number) => {
    const marks = normalizeMarks(q.marks);
    const questionNumber = normalizeQuestionNumber(q.question_number);
    const topicName = typeof q.topic_name === "string" ? q.topic_name.trim() : "";
    if (marks === undefined || !questionNumber || !flattenedTexts[i]?.trim()) {
      throw new NonRetryableProcessingError(
        "invalid_question_payload",
        "Refusing to persist a question with invalid text, marks or number",
        422,
      );
    }
    if (!topicName) {
      throw new NonRetryableProcessingError(
        "missing_topic",
        `Refusing to persist question ${questionNumber} with missing topic_name`,
        422,
      );
    }
    return {
      question_text: flattenedTexts[i],
      content: normalizedContents[i],
      marks,
      question_type: q.question_type ?? null,
      topic_id: null,
      topic_name: topicName,
      topic_unit_number: normalizeTopicUnitNumber(q.topic_unit_number),
      concept: q.concept ?? null,
      keywords: q.keywords ?? [],
      difficulty: q.difficulty ?? null,
      question_number: questionNumber,
      solution_text: null,
      embedding: embeddings[i],
    };
  });

  log(`Prepared ${enrichedQuestions.length} questions for insert (dedup-aware, structured content)`);

  // ── STEP 8: Single atomic RPC call ────────────────────────
  log("Calling process_question_paper RPC...");

  const { data: rpcResult, error: rpcErr } = await supabase.rpc(
    "process_question_paper",
    {
      p_paper_id: paper_id,
      p_university_id: univ.id,
      p_subject_id: subject.id,
      p_questions: enrichedQuestions,
    }
  );

  if (rpcErr) {
    const errMsg = `RPC failed (fully rolled back, no partial data written): ${rpcErr.message}`;
    if (isDeterministicDbError(rpcErr)) {
      throw new NonRetryableProcessingError("db_validation_error", errMsg, 422);
    }
    throw new Error(errMsg);
  }

  log(`Done — ${JSON.stringify(rpcResult)}`);

  // Non-blocking: the paper completed with whatever questions WERE
  // extracted, but one or more pages couldn't be read (see
  // extractQuestionsFromPdfPages) — flag it so an admin knows this
  // paper's question bank coverage is incomplete, without having
  // failed the whole paper over it.
  if (failedPages.length > 0) {
    await recordPaperIssue(
      supabase,
      buildPageExtractionBlockedIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        failedPages,
        totalPages,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  // Non-blocking, like failedPages above: every page returned valid
  // JSON, but whole question numbers never showed up even after the
  // targeted recovery pass — flag so the admin knows coverage is
  // incomplete (see buildQuestionNumbersMissingIssue).
  if (missingQuestionNumbers.length > 0) {
    await recordPaperIssue(
      supabase,
      buildQuestionNumbersMissingIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        missingNumbers: missingQuestionNumbers,
        extractedCount: questions.length,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  // Non-blocking: a repeated question number was read with different marks.
  // The paper keeps one reading (content over marks) and this flags it for review.
  if (marksConflictResolutions.length > 0) {
    await recordPaperIssue(
      supabase,
      buildMarksConflictPickedIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        resolutions: marksConflictResolutions,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  if (escalationSkippedReason) {
    await recordPaperIssue(
      supabase,
      buildLowQualityEscalationSkippedIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        reason: escalationSkippedReason,
        cheapModel: plan.cheapModel,
        escalateModel: plan.escalateModel,
        extractedCount: questions.length,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  if (unresolvedMarkSumAnomalies.length > 0) {
    await recordPaperIssue(
      supabase,
      buildMarksGroupSumAnomalyIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        anomalies: unresolvedMarkSumAnomalies,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  if (topicRepair.fallback.length > 0) {
    await recordPaperIssue(
      supabase,
      buildTopicFallbackIssue({
        questionPaperId: paper_id,
        storagePath: issueContext.storagePath,
        fileName: issueContext.fileName,
        questionNumbers: topicRepair.fallback,
        folderSubjectName: issueContext.folderSubjectName,
        folderCanonicalName: issueContext.folderCanonicalName,
        year: issueContext.year,
        session: issueContext.session,
      }),
    );
  }

  return jsonResponse({
    success: true,
    partial_extraction: failedPages.length > 0 || missingQuestionNumbers.length > 0,
    failed_pages: failedPages.map((page) => ({ page_number: page.pageNumber, reason: "Page could not be extracted" })),
    missing_question_numbers: missingQuestionNumbers,
    paper_id,
    summary: rpcResult,
  });
}

// ── main handler: retry once on error, 5s gap after each paper ──

Deno.serve(async (req) => {
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!supabaseUrl || !serviceKey || !geminiKey) {
    log("FATAL: server configuration is incomplete");
    return jsonResponse({ success: false, error: "Server configuration unavailable" }, 500);
  }
  if (!await isServiceAuthorized(req, serviceKey)) {
    return jsonResponse({ success: false, error: "Service authorization required" }, 401);
  }

  const supabase = createClient(
    supabaseUrl,
    serviceKey
  );

  const genAI = new GoogleGenerativeAI(geminiKey);

  let body: any;
  try {
    body = await req.json();
  } catch {
    log("FATAL: invalid JSON body");
    return jsonResponse({ success: false, error: "Invalid JSON request body" }, 400);
  }

  if (!isRecord(body) || typeof body.paper_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.paper_id)) {
    return jsonResponse({ success: false, error: "A valid paper_id UUID is required" }, 400);
  }
  const paper_id: string = body.paper_id;
  let lastError: Error | null = null;

  // Parsing is memory-heavy; at most 2 papers run at once (see
  // migration 20261219000100_parse_queue_slots). Callers retry on 503.
  let slot: number | null = null;
  // PostgREST enforces a short statement timeout, so the wait loop runs
  // here (try every 4s, up to ~110s) rather than with pg_sleep in SQL.
  const slotDeadline = Date.now() + 110_000;
  while (slot == null && Date.now() < slotDeadline) {
    try {
      const { data: slotData, error: slotErr } = await supabase.rpc("acquire_paper_parse_slot", {
        p_paper_id: paper_id ?? "00000000-0000-0000-0000-000000000000",
        p_wait_seconds: 0,
      });
      if (slotErr) {
        log(`WARNING: could not acquire parse slot: ${slotErr.message}`);
        break;
      }
      if (slotData != null) slot = Number(slotData);
    } catch (err) {
      log(`WARNING: could not acquire parse slot: ${(err as Error).message}`);
      break;
    }
    if (slot == null) await new Promise((res) => setTimeout(res, 4_000));
  }
  if (slot == null) {
    log(`Parse queue busy — rejecting paper_id=${paper_id} so the caller retries`);
    return jsonResponse({ success: false, retryable: true, error: "Parse queue busy, retry later" }, 503);
  }

  try {
  let attemptsRun = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    attemptsRun = attempt;
    try {
      if (attempt > 1) {
        log(`Retrying paper_id=${paper_id} (attempt ${attempt}/${MAX_ATTEMPTS}) after ${PAPER_GAP_MS}ms gap…`);
        await delay(PAPER_GAP_MS);
      }

      const response = await withPaperDeadline(processQuestionPaper(supabase, genAI, body), MAX_PROCESSING_MS);

      log(`Paper handled — waiting ${PAPER_GAP_MS}ms before responding`);
      await delay(PAPER_GAP_MS);

      return response;
    } catch (err) {
      lastError = err as Error;
      const msg = lastError.message;
      const classification = classifyProcessingError(lastError);
      const isTerminal = classification.nonRetryable || attempt >= MAX_ATTEMPTS;
      log(`Attempt ${attempt}/${MAX_ATTEMPTS} failed (${classification.code}, retryable=${!classification.nonRetryable}): ${msg}`);

      if (paper_id && isTerminal) {
        try {
          const { data: paperRow } = await supabase
            .from("question_paper")
            .select(`
              id, year, session, file_name, storage_path,
              subject_alias (
                full_name,
                subject ( canonical_name, full_name )
              )
            `)
            .eq("id", paper_id)
            .maybeSingle();
          const issueContext = paperIssueContextFromRow(paperRow, body?.storage_path);
          await markPaperFailed(supabase, paper_id, msg, issueContext);
        } catch (markErr) {
          log(`WARNING: failed to mark paper_id=${paper_id} as failed: ${(markErr as Error).message}`);
        }
      } else if (paper_id) {
        // Intermediate retryable failure: release processing lock back to
        // "failed" so claim_question_paper_for_processing can reclaim on the
        // next attempt, WITHOUT recording a duplicate paper_processing_issue.
        try {
          await supabase
            .from("question_paper")
            .update({
              processing_status: "failed",
              processing_error: safeDiagnostic(msg),
              updated_at: new Date().toISOString(),
            })
            .eq("id", paper_id)
            .eq("processing_status", "processing");
        } catch (resetErr) {
          log(`WARNING: failed to reset paper_id=${paper_id} before retry: ${(resetErr as Error).message}`);
        }
      }

      if (isTerminal) break;
    }
  }

  const msg = lastError?.message ?? "Unknown error";
  const finalClass = classifyProcessingError(lastError);
  log(`FATAL after ${attemptsRun} attempt(s) [${finalClass.code}, http=${finalClass.httpStatus}]: ${msg}`);
  return jsonResponse({
    success: false,
    retryable: !finalClass.nonRetryable,
    error_code: finalClass.code,
    error: finalClass.nonRetryable
      ? safeDiagnostic(msg)
      : "Question paper processing failed after retries. Please retry or contact support.",
    attempts: attemptsRun,
  }, finalClass.httpStatus);
  } finally {
    try {
      await supabase.rpc("release_paper_parse_slot", { p_slot: slot, p_paper_id: paper_id });
    } catch (relErr) {
      log(`WARNING: failed to release parse slot ${slot}: ${(relErr as Error).message}`);
    }
  }
});
