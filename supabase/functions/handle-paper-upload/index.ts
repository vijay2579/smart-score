// ============================================================
// Supabase Edge Function: handle-paper-upload
// Path: supabase/functions/handle-paper-upload/index.ts
//
// Triggered automatically by a Storage webhook whenever a new
// file lands in the "question-papers" bucket.
//
// ── STORAGE CONVENTION ───────────────────────────────────────
// Subject FOLDER is declared explicitly — no OCR guessing, no
// fuzzy matching for which folder a paper landed in. year/session
// always come from the PDF content itself (via Gemini), since
// folders can't reasonably encode those.
//
//   <university_short_name>/<program_code>/<branch_code>/<subject_code>/<anything>.pdf
//
//   examples:
//     VTU/BE/CSE/CN/scan1.pdf         → canonical_name "BE-CSE-SEM3-CN"
//     VTU/BE/CSE/WT/2023-aug-batch/x.pdf → canonical_name "BE-CSE-SEM6-WT"
//       (extra subfolders after subject_code are fine — only the
//        first 4 segments are meaningful; semester is NOT a folder
//        segment — see below)
//
// canonical_name = "<program_code>-<branch_code>-SEM<semester>-<subject_code>"
// — branch_code comes from the folder path; semester comes from
// Gemini's extraction (see buildCanonicalName for why subject
// IDENTITY leans on extracted semester here, unlike everything
// else in this file). This is what lets the same folder
// subject_code (e.g. "DBMS") legitimately resolve to DIFFERENT
// subject rows when it's re-used across semesters (4th/5th/6th
// sem "DBMS" are genuinely different subjects, not the same one).
//
// Flow:
//   1. Parse storage path → university_short_name, program_code,
//      branch_code, subject_code (first 4 path segments)
//   2. Resolve university → program → branch chain → branch_id
//   3. Download the PDF bytes from storage
//   4. Extract just page 1 (via pdf-lib) to keep Gemini cost/
//      latency down — VTU papers put subject name, semester, and
//      exam month/year in the page-1 header block
//   5. Call Gemini with a JSON-only prompt to extract
//      { subject_name, semester, year, session }
//   6. Resolve subject_id: EXACT lookup on canonical_name =
//      "<program_code>-<branch_code>-SEM<semester>-<subject_code>",
//      scoped to branch_id. The Gemini-extracted subject_name must
//      match the folder subject before any question_paper row is
//      created.
//   7. Resolve subject_alias_id: subject_id + resolved scheme_id
//      + semester, with graceful fallback (see pickBestAlias)
//   8. Insert question_paper row (status: pending)
//   9. Invoke parse-question-paper with the new paper_id
//
// On any processing error, the whole pipeline is retried once
// (after a 5s pause). After each paper is handled (success or
// skip), we wait 5s before responding so sequential uploads
// are naturally paced.
// ============================================================

import { createClient } from "npm:@supabase/supabase-js";
import { PDFDocument } from "npm:pdf-lib";
import { loadAiSettings, thinkingConfigFor } from "../_shared/ai-settings.ts";
import { resolveHeaderModels } from "../_shared/ai-auto.ts";
import { shouldRetryParseTriggerResponse } from "../_shared/paper-processing-rules.ts";

// Structured log line for Supabase function logs.
function log(msg: unknown) {
  console.log(typeof msg === "string" ? msg : String(msg));
}

// ── Paper issue recording (self-contained for single-file deploy) ──
type PaperIssueStage = "upload" | "extraction";
// "flagged" is NON-blocking — unlike the others, the paper is still
// created and processed normally (using a best-guess fallback); it
// just needs an admin's eyes. See buildSchemeUnresolvedIssue.
type PaperIssueOutcome = "rejected" | "failed" | "skipped" | "flagged";

type PaperIssueCode =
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
  | "scheme_unresolved"
  | "scheme_alias_unconfirmed"
  | "scheme_conflict";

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
  return safeFileName(parts[parts.length - 1] || "");
}

function buildSubjectMismatchIssue(params: {
  storagePath: string;
  extractedSubjectName: string;
  folderSubjectName: string;
  folderCanonicalName: string;
  folderSubjectCode: string;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "rejected",
    issueCode: "subject_mismatch",
    title: "Wrong subject folder",
    message:
      `This paper is for "${params.extractedSubjectName}", but it was uploaded to the ` +
      `"${params.folderSubjectName}" folder (${params.folderCanonicalName}). ` +
      `Move the PDF to the correct subject folder in storage, then upload it again.`,
    technicalDetail: `PDF header subject="${params.extractedSubjectName}"; folder subject="${params.folderSubjectName}".`,
    extractedMetadata: params.extractedMetadata ?? null,
    folderSubjectCode: params.folderSubjectCode,
    folderSubjectName: params.folderSubjectName,
    folderCanonicalName: params.folderCanonicalName,
  };
}

function buildHeaderUnreadableIssue(params: {
  storagePath: string;
  reason?: string;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "rejected",
    issueCode: "header_unreadable",
    title: "Could not read paper details",
    message:
      "We couldn't read the subject name, year, or exam session from the first page of this PDF. " +
      "Check that the scan is clear and the header block is visible, then upload again.",
    technicalDetail: params.reason ?? null,
    extractedMetadata: params.extractedMetadata ?? null,
  };
}

function buildInvalidStoragePathIssue(params: {
  storagePath: string;
  reason?: string;
}): PaperIssueInput {
  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "rejected",
    issueCode: "invalid_storage_path",
    title: "Invalid folder path",
    message:
      "This file is not in the correct storage folder. Upload it using this structure: " +
      "University / Program / Branch / SubjectCode / filename.pdf " +
      "(for example: VTU/BE/CSE/CN/my-paper.pdf).",
    technicalDetail: params.reason ?? null,
  };
}

function buildDuplicatePaperIssue(params: {
  storagePath: string;
  year?: number | null;
  session?: string | null;
  examVariant?: string | null;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  extractedMetadata?: Record<string, unknown> | null;
  // The uniqueness check is on (subject_alias_id, year, session,
  // exam_variant), i.e. (subject, SCHEME, year, session, variant) — so
  // a "duplicate" always means both uploads resolved to the SAME
  // scheme AND the same exam variant. When the printed subject
  // codes actually differ (e.g. one paper's code didn't get read and
  // silently fell back to the active scheme, landing on the same
  // subject_alias as a genuinely different-scheme paper), that's a
  // scheme-resolution problem, not a real duplicate — surface both
  // codes/schemes here so admins don't have to query the DB to tell.
  attemptedPrintedSubjectCode?: string | null;
  attemptedSchemeName?: string | null;
  existingPrintedSubjectCode?: string | null;
  existingSchemeName?: string | null;
}): PaperIssueInput {
  const variantSuffix =
    params.examVariant && params.examVariant !== "REGULAR" ? ` (${params.examVariant.toLowerCase()})` : "";
  const when =
    params.year && params.session ? ` for ${params.year} ${params.session}${variantSuffix}` : "";

  const attempted = params.attemptedPrintedSubjectCode?.trim().toUpperCase() || null;
  const existing = params.existingPrintedSubjectCode?.trim().toUpperCase() || null;
  const codesDiffer = attempted !== null && existing !== null && attempted !== existing;

  const schemeHint = codesDiffer
    ? ` Heads up: this attempt's printed subject code ("${params.attemptedPrintedSubjectCode}") differs from the ` +
      `one already on file ("${params.existingPrintedSubjectCode}") — if these are genuinely two different ` +
      "curriculum schemes (e.g. an old-scheme backlog paper), both resolved to the same scheme by mistake. " +
      "Check the technical detail below and correct via admin \"Fix scheme\" if needed."
    : "";

  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "skipped",
    issueCode: "duplicate_paper",
    title: "Paper already uploaded",
    message:
      `A paper${when} is already in the system for this subject. ` +
      `No new upload was created.${schemeHint}`,
    technicalDetail:
      params.attemptedPrintedSubjectCode || params.existingPrintedSubjectCode
        ? `This attempt: printed subject code "${params.attemptedPrintedSubjectCode ?? "none read from PDF"}" → ` +
          `scheme "${params.attemptedSchemeName ?? "unknown"}". Existing paper already on file: printed subject ` +
          `code "${params.existingPrintedSubjectCode ?? "none recorded"}" → scheme "${params.existingSchemeName ?? "unknown"}".`
        : null,
    extractedMetadata: params.extractedMetadata ?? null,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildSubjectNotConfiguredIssue(params: {
  storagePath: string;
  folderCanonicalName: string;
  reason?: string;
}): PaperIssueInput {
  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "rejected",
    issueCode: "subject_not_configured",
    title: "Subject not set up",
    message:
      `The folder "${params.folderCanonicalName}" is not configured in Smart Score yet. ` +
      "Add this subject in the database before uploading question papers to it.",
    technicalDetail: params.reason ?? null,
    folderCanonicalName: params.folderCanonicalName,
  };
}

function buildParseTriggerFailedIssue(params: {
  storagePath: string;
  questionPaperId: string;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
  technicalDetail?: string | null;
}): PaperIssueInput {
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "failed",
    issueCode: "parse_trigger_failed",
    title: "Processing could not start",
    message:
      "The paper was saved, but automatic question extraction could not be started. " +
      "Open this row for details and try uploading again after fixing the issue.",
    technicalDetail: params.technicalDetail ?? null,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildSchemeUnresolvedIssue(params: {
  questionPaperId: string;
  storagePath: string;
  printedSubjectCode: string | null;
  fallbackSchemeName: string;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  const codeText = params.printedSubjectCode ? `"${params.printedSubjectCode}"` : "on this paper";
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "flagged",
    issueCode: "scheme_unresolved",
    title: "Scheme could not be confirmed",
    message:
      `We couldn't confidently match the subject code ${codeText} to a known curriculum scheme, ` +
      `so this paper was filed under "${params.fallbackSchemeName}" as a best guess. ` +
      "Open this row and use Fix scheme to confirm or correct it — this matters for subjects " +
      "with more than one scheme in circulation (e.g. old-scheme backlog papers).",
    technicalDetail: params.printedSubjectCode
      ? `Printed subject code "${params.printedSubjectCode}" did not match any known scheme-prefix rule.`
      : "No printed subject code could be read from the PDF header to infer a scheme from.",
    extractedMetadata: params.extractedMetadata ?? null,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

// The subject code prefix matched a known scheme rule, but this subject
// has no paper on file under that specific scheme yet — the very first
// paper for this (subject, scheme) combination, so the auto-created
// subject_alias is a best guess rather than a confirmed link. Distinct
// from scheme_unresolved (where the PREFIX itself couldn't be matched).
function buildSchemeAliasUnconfirmedIssue(params: {
  questionPaperId: string;
  storagePath: string;
  printedSubjectCode: string | null;
  schemeName: string;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  const codeText = params.printedSubjectCode ? `"${params.printedSubjectCode}"` : "on this paper";
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "flagged",
    issueCode: "scheme_alias_unconfirmed",
    title: "First paper under this scheme — please confirm",
    message:
      `The subject code ${codeText} confidently matched "${params.schemeName}", but this subject has no ` +
      "prior paper on file under that scheme — this is the first one. Open this row and use Fix scheme to " +
      "confirm it's correct (or pick the right one) so question-frequency analysis pools it correctly.",
    technicalDetail:
      `Auto-created a new subject_alias for scheme "${params.schemeName}" — first paper seen for this ` +
      "subject+scheme combination.",
    extractedMetadata: params.extractedMetadata ?? null,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

// The subject code prefix matched a known scheme, and this subject
// already has an alias for that scheme — but the subject name printed
// on THIS paper doesn't match the name papers already on file under
// that scheme use. Could mean the wrong subject or the wrong scheme.
function buildSchemeConflictIssue(params: {
  questionPaperId: string;
  storagePath: string;
  printedSubjectCode: string | null;
  schemeName: string;
  expectedSubjectName: string;
  extractedSubjectName: string;
  folderSubjectName?: string | null;
  folderCanonicalName?: string | null;
  year?: number | null;
  session?: string | null;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  const codeText = params.printedSubjectCode ? `"${params.printedSubjectCode}"` : "on this paper";
  return {
    questionPaperId: params.questionPaperId,
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "flagged",
    issueCode: "scheme_conflict",
    title: "Subject name doesn't match this scheme",
    message:
      `The subject code ${codeText} matched "${params.schemeName}", but this paper's header reads ` +
      `"${params.extractedSubjectName}" while papers already on file for that scheme are titled ` +
      `"${params.expectedSubjectName}". Open this row and use Fix scheme to confirm the right subject/scheme.`,
    technicalDetail:
      `Expected subject name "${params.expectedSubjectName}" for this scheme; got "${params.extractedSubjectName}".`,
    extractedMetadata: params.extractedMetadata ?? null,
    folderSubjectName: params.folderSubjectName ?? null,
    folderCanonicalName: params.folderCanonicalName ?? null,
    year: params.year ?? null,
    session: params.session ?? null,
  };
}

function buildUploadFailedIssue(params: {
  storagePath: string;
  technicalDetail: string;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  return {
    storagePath: params.storagePath,
    fileName: fileNameFromPath(params.storagePath),
    stage: "upload",
    outcome: "failed",
    issueCode: "upload_failed",
    title: "Upload processing failed",
    message:
      "Something went wrong while reading this PDF during upload. " +
      "Check the file and folder path, then try uploading again.",
    technicalDetail: params.technicalDetail,
    extractedMetadata: params.extractedMetadata ?? null,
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
    technical_detail: issue.technicalDetail ?? null,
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

function mapUploadErrorToIssue(params: {
  storagePath: string;
  errorMessage: string;
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput {
  const { storagePath, errorMessage, extractedMetadata } = params;
  const lower = errorMessage.toLowerCase();

  if (lower.includes("does not match expected pattern")) {
    return buildInvalidStoragePathIssue({ storagePath, reason: errorMessage });
  }
  if (lower.includes("could not extract required metadata") || lower.includes("could not normalize semester") ||
    lower.includes("could not normalize session") || lower.includes("could not parse a valid year")) {
    return buildHeaderUnreadableIssue({ storagePath, reason: errorMessage, extractedMetadata });
  }
  if (lower.includes("no subject with canonical_name")) {
    const match = errorMessage.match(/canonical_name='([^']+)'/);
    return buildSubjectNotConfiguredIssue({
      storagePath,
      folderCanonicalName: match?.[1] ?? "unknown subject",
      reason: errorMessage,
    });
  }

  return buildUploadFailedIssue({ storagePath, technicalDetail: errorMessage, extractedMetadata });
}

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
// gemini-2.0-flash was shut down by Google on June 1, 2026 — this MUST
// be updated, not just recommended. gemini-3.5-flash is the current
// GA/stable model (released May 19, 2026). Match whichever model your
// parse-question-paper function uses, so behavior/cost stays consistent
// across both functions.
// Default only; Admin > AI models (headerRead) overrides it per request.
let GEMINI_MODEL = Deno.env.get("GEMINI_METADATA_MODEL") ?? "gemini-4-hydrogen";
// Tried in order across retries (Auto mode: cheap first, then Gemini 4).
let GEMINI_MODELS: string[] = [GEMINI_MODEL];
function modelForAttempt(attempt: number): string {
  return GEMINI_MODELS[Math.min(Math.max(attempt - 1, 0), GEMINI_MODELS.length - 1)] ?? GEMINI_MODEL;
}

// Opt-in auto-bootstrap toggle — see risk notes above.
// Explicit env wins: "true" = on, anything else ("false") = off.
// When unset, it defaults ON only on the staging project (AUTO_BOOTSTRAP_DEFAULT_REF)
// so staging imports don't need the Management API; production stays off unless set.
const AUTO_BOOTSTRAP_DEFAULT_REF = Deno.env.get("AUTO_BOOTSTRAP_DEFAULT_REF") ?? "oxzejyvnegziudlolxow";
function resolveAutoBootstrap(): boolean {
  const explicit = Deno.env.get("AUTO_BOOTSTRAP_MISSING_METADATA");
  if (explicit !== undefined) return explicit === "true";
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  return AUTO_BOOTSTRAP_DEFAULT_REF !== "" && url.includes(AUTO_BOOTSTRAP_DEFAULT_REF);
}
const AUTO_BOOTSTRAP = resolveAutoBootstrap();
// Subjects are different from universities/programs/branches/schemes: every
// VTU paper carries its own subject code + title, and the folder path gives
// scheme + semester, so a missing subject can be created safely from the
// upload itself instead of rejecting it with "subject_not_configured".
// On by default; set AUTO_BOOTSTRAP_SUBJECTS=false to require seeded subjects.
const AUTO_BOOTSTRAP_SUBJECTS = AUTO_BOOTSTRAP || Deno.env.get("AUTO_BOOTSTRAP_SUBJECTS") !== "false";

// Default price applied to auto-created subjects (₹, matching your
// stated ₹99/subject model). Override via env var if needed.
// Prefer subject_pricing_defaults when present; new subjects also get
// pricing via the apply_default_subject_pricing trigger.
const DEFAULT_SUBJECT_PRICE = Deno.env.get("DEFAULT_SUBJECT_PRICE") ?? "99.00";
const configuredValidityDays = Number(Deno.env.get("DEFAULT_VALIDITY_DAYS") ?? "90");
const DEFAULT_VALIDITY_DAYS = Number.isInteger(configuredValidityDays) && configuredValidityDays > 0 && configuredValidityDays <= 36500
  ? configuredValidityDays : 90;

/** Pause between retry attempts and after each paper is handled. */
const PAPER_GAP_MS = 5_000;
const MAX_ATTEMPTS = 2;
const MAX_PDF_BYTES = 50 * 1024 * 1024; // Match the admin inbox's existing 50 MB limit.
const MAX_PDF_PAGES = 200;
const MAX_JSON_BYTES = 16 * 1024;
const MAX_LLM_RESPONSE_BYTES = 64 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const SUPABASE_DB_TIMEOUT_MS = 30_000;
const GEMINI_TIMEOUT_MS = 120_000;
const PARSE_TRIGGER_TIMEOUT_MS = 10 * 60_000;

class UploadValidationError extends Error {}

function safeText(value: unknown, maxLength = 500): string {
  let text = typeof value === "string" ? value : String(value ?? "");
  for (const secret of [Deno.env.get("GEMINI_API_KEY"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")]) {
    if (secret && secret.length >= 8) text = text.split(secret).join("[redacted]");
  }
  text = text.replace(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g, "[redacted]");
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, maxLength);
}

function safeFileName(name: string): string {
  const basename = name.split(/[\\/]/).pop() ?? "paper.pdf";
  return safeText(basename, 255).replace(/[<>:"|?*]/g, "_") || "paper.pdf";
}

function validatePdfMime(mime: unknown): void {
  if (mime == null || mime === "") return; // Legacy Storage records may omit MIME.
  const baseMime = typeof mime === "string" ? mime.split(";")[0].trim() : "";
  if (!/^(application\/(pdf|x-pdf|octet-stream))$/i.test(baseMime)) {
    throw new UploadValidationError("Only PDF files are accepted.");
  }
}

function validateStorageObject(body: any): { fullPath: string; bucket: string; mime: unknown; declaredSize: unknown } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new UploadValidationError("Expected a Storage upload record.");
  }
  const record = body.record ?? body;
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new UploadValidationError("Missing Storage upload record.");
  }
  const fullPath = record.name;
  if (typeof fullPath !== "string" || !fullPath.trim() || fullPath !== fullPath.trim() ||
    fullPath.length > 1024 || /[\\%?#\u0000-\u001f\u007f]/.test(fullPath)) {
    throw new UploadValidationError("Missing or invalid file path.");
  }
  const segments = fullPath.split("/");
  if (segments.length > 64 || segments.some((part: string) => !part || part === "." || part === ".." || part.length > 128)) {
    throw new UploadValidationError("Invalid folder path.");
  }
  if (!/^[a-z0-9._ ()-]+$/i.test(segments[segments.length - 1]) ||
    !segments[segments.length - 1].toLowerCase().endsWith(".pdf")) {
    throw new UploadValidationError("Only PDF files with a .pdf extension are accepted.");
  }
  if (record.bucket_id != null && record.bucket_id !== "question-papers") {
    throw new UploadValidationError("This function only accepts files in question-papers.");
  }
  validatePdfMime(record.metadata?.mimetype ?? record.metadata?.contentType);
  return {
    fullPath,
    bucket: record.bucket_id ?? "question-papers",
    mime: record.metadata?.mimetype ?? record.metadata?.contentType,
    declaredSize: record.metadata?.size,
  };
}

function requireServiceCaller(req: Request): Response | null {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!serviceKey || auth !== `Bearer ${serviceKey}`) {
    return jsonResponse({ success: false, error: "Service authorization required" }, 403);
  }
  return null;
}

async function readBodyText(req: Request, maxBytes: number): Promise<string> {
  if (!req.body) throw new UploadValidationError("Missing request body.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timedOut = false;
  let shouldCancel = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new UploadValidationError("Request body read timed out."));
      reader.cancel().catch(() => {});
    }, DOWNLOAD_TIMEOUT_MS);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timeout]);
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        shouldCancel = true;
        throw new UploadValidationError("Request body is too large.");
      }
      chunks.push(value);
    }
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (timedOut || shouldCancel) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readResponseJson(resp: Response): Promise<any> {
  const text = await readBodyText(resp, MAX_JSON_BYTES);
  return JSON.parse(text);
}

// ------------------------------------------------------------
// Known short-code → full-name mappings, used only when
// AUTO_BOOTSTRAP creates a university/program/branch that
// doesn't exist yet. Extend these as you add more universities/
// programs/branches. Unknown codes fall back to using the code
// itself as the name (clearly logged as a guess).
// ------------------------------------------------------------
const UNIVERSITY_DEFAULTS: Record<string, { name: string; state?: string; country?: string }> = {
  VTU: { name: "Visvesvaraya Technological University", state: "Karnataka", country: "India" },
};

const PROGRAM_DEFAULTS: Record<string, { name: string; duration_years: number; level: string }> = {
  BE: { name: "Bachelor of Engineering", duration_years: 4, level: "UG" },
};

const BRANCH_DEFAULTS: Record<string, { name: string; isCommon?: boolean }> = {
  CSE: { name: "Computer Science & Engineering" },
  ISE: { name: "Information Science & Engineering" },
  ECE: { name: "Electronics & Communication Engineering" },
  EEE: { name: "Electrical & Electronics Engineering" },
  MECH: { name: "Mechanical Engineering" },
  CIVIL: { name: "Civil Engineering" },
  // Folder convention for subjects shared across every branch in a
  // program (typically 1st year: Physics, Maths, C++, ...) — upload
  // under <university>/<program>/COMMON/<subject_code>/... instead of
  // filing the same subject separately under each real branch. See
  // branch.is_common and getSubjectOptions (subjects.js).
  COMMON: { name: "Common (1st Year)", isCommon: true },
};


// Reads a request header flag (defaults to false when absent).
function reqHeaderFlag(_unused: boolean, _name: string): boolean {
  return _unused;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // deno-lint-ignore no-explicit-any
  const buf = await crypto.subtle.digest("SHA-256", bytes as any);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function supabaseFetch(input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> {
  const controller = new AbortController();
  const incomingSignal = init?.signal;
  const abort = () => controller.abort();
  if (incomingSignal?.aborted) controller.abort();
  else incomingSignal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, SUPABASE_DB_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    incomingSignal?.removeEventListener("abort", abort);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ------------------------------------------------------------
// Session token normalization (same 3-letter codes as before)
// ------------------------------------------------------------
const SESSION_MAP: Record<string, string> = {
  jan: "JAN", january: "JAN",
  feb: "FEB", february: "FEB",
  mar: "MAR", march: "MAR",
  apr: "APR", april: "APR",
  may: "MAY",
  jun: "JUN", june: "JUN",
  jul: "JUL", july: "JUL",
  aug: "AUG", august: "AUG",
  sep: "SEP", september: "SEP",
  oct: "OCT", october: "OCT",
  nov: "NOV", november: "NOV",
  dec: "DEC", december: "DEC",
};

// Handles inputs like "June/July", "Dec-Jan", "December", "jun"
function parseSessionToken(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  // split on common separators used for dual-month headers
  const firstToken = cleaned.split(/[\/\-\s]+/)[0].replace(/[^a-z]/g, "");
  return SESSION_MAP[firstToken] ?? null;
}

// Dec/Jan (and occasionally other) exam sessions straddle a calendar-year
// boundary and VTU headers print it inconsistently — sometimes a single
// shared year ("Dec./Jan. 2021"), sometimes a year per month
// ("Dec.2025/Jan.2026"). `parseSessionToken` always keeps the FIRST month
// (e.g. "DEC"), so when Gemini's separate `year` field reflects the SECOND
// month's year (2026), the stored pair becomes "DEC 2026" — a session/year
// mismatch that doesn't exist on the actual paper.
//
// This re-derives the year from the raw session text itself: if a segment
// matching the chosen month has its own embedded 4-digit year, that wins.
// Otherwise falls back to Gemini's `year` field untouched.
function resolveSessionYear(rawSession: string, sessionCode: string, fallbackYear: number): number {
  const segments = rawSession.split(/[\/]+/);
  if (segments.length < 2) return fallbackYear;

  for (const segment of segments) {
    const alpha = segment.trim().toLowerCase().replace(/[^a-z]/g, "");
    if (SESSION_MAP[alpha] !== sessionCode) continue;
    const yearMatch = segment.match(/\d{4}/);
    if (yearMatch) return parseInt(yearMatch[0], 10);
  }

  return fallbackYear;
}

// Normalizes Gemini's free-text "exam_variant" read (e.g. "Make-up Exam",
// "MAKEUP EXAMINATION", "Supplementary", "CBCS SCHEME - Summer Semester")
// to one of a small fixed set of codes. Anything unrecognized (including
// null/absent — the normal case) falls back to "REGULAR", matching the
// column default.
function parseExamVariant(raw: string | null | undefined): string {
  if (!raw) return "REGULAR";
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!cleaned || cleaned === "regular" || cleaned === "na" || cleaned === "none") return "REGULAR";
  if (cleaned.includes("makeup")) return "MAKEUP";
  if (cleaned.includes("supplementary") || cleaned.includes("supple")) return "SUPPLEMENTARY";
  if (cleaned.includes("revaluation") || cleaned.includes("reval")) return "REVALUATION";
  // "Summer Semester" is a distinct catch-up sitting some VTU colleges run
  // alongside the regular semester exam — it can print the exact same
  // subject code/session/year as the regular exam, differing only in the
  // scheme line ("CBCS SCHEME - Summer Semester" vs plain "CBCS SCHEME").
  if (cleaned.includes("summer")) return "SUMMER";
  return "REGULAR";
}

// Gemini occasionally returns almost-valid JSON (extra trailing brace,
// markdown fences, preamble text, or truncated output missing `}`).
// Extract the first balanced object, repairing common truncation.
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function tryParseJsonObjectFragment(fragment: string): Record<string, unknown> | null {
  const trimmed = fragment.slice(0, MAX_LLM_RESPONSE_BYTES).trimEnd();
  if (!trimmed.startsWith("{")) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    // fall through to brace repair
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];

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
    else if (ch === "}") depth--;
  }

  if (depth <= 0) return null;

  let repaired = trimmed.replace(/,\s*$/, "");
  if (inString) repaired += "\"";
  repaired += "}".repeat(depth);

  try {
    const parsed: unknown = JSON.parse(repaired);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parseGeminiJsonObject<T = Record<string, unknown>>(text: string): T {
  const cleaned = text.slice(0, MAX_LLM_RESPONSE_BYTES).trim().replace(/^```(?:json)?\s*|```\s*$/g, "").trim();

  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isJsonObject(parsed)) throw new Error("Gemini response must be a JSON object.");
    return parsed as T;
  } catch {
    const start = cleaned.indexOf("{");
    if (start === -1) {
      throw new Error("No JSON object found in Gemini response.");
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === "\"") {
          inString = false;
        }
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
          const parsed: unknown = JSON.parse(cleaned.slice(start, i + 1));
          if (!isJsonObject(parsed)) throw new Error("Gemini response must be a JSON object.");
          return parsed as T;
        }
      }
    }

    const repaired = tryParseJsonObjectFragment(cleaned.slice(start));
    if (repaired) return repaired as T;

    throw new Error("Gemini response was not valid JSON.");
  }
}

function parseMetadataFallback(text: string): ExtractedMetadata | null {
  text = text.slice(0, MAX_LLM_RESPONSE_BYTES);
  const pickString = (key: string): string | null => {
    const match = text.match(new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i"));
    if (!match) return null;
    return match[1].replace(/\\"/g, "\"").trim() || null;
  };

  const pickNumber = (key: string): number | null => {
    const match = text.match(new RegExp(`"${key}"\\s*:\\s*(\\d+)`, "i"));
    if (!match) return null;
    const number = Number(match[1]);
    return Number.isSafeInteger(number) ? number : null;
  };

  const subject_name = pickString("subject_name");
  const session = pickString("session");
  const year = pickNumber("year");
  const semester = pickString("semester") ?? pickNumber("semester");
  const subject_code = pickString("subject_code");
  const exam_variant = pickString("exam_variant");

  if (!subject_name || !year || !session || semester == null) return null;

  return {
    subject_name,
    semester,
    year,
    session,
    subject_code,
    exam_variant,
  };
}

// ------------------------------------------------------------
// Semester normalization: "V", "5th", "Fifth", "5" → 5
// ------------------------------------------------------------

// ------------------------------------------------------------
// Storage path parsing:
//   <university>/<program>/<branch>/<subject_code>/<filename>.pdf
//
// subject_code plus the extracted semester (see buildCanonicalName)
// forms the canonical_name — e.g. folder "CN" under VTU/BE/CSE in
// semester 3 resolves to canonical_name "BE-CSE-SEM3-CN". This
// makes subject resolution an exact lookup instead of fuzzy OCR
// matching, other than semester itself (see buildCanonicalName).
// ------------------------------------------------------------
// Accepted storage layouts (bucket question-papers):
//   VTU/BE/<BRANCH>/<SUBJECT_CODE>/<file>.pdf                          (legacy)
//   VTU/BE/<SCHEME>/<BRANCH>/<SEMESTER>/<SUBJECT_CODE>/<file>.pdf      (v2)
// <SCHEME> is "2022", "2022 Scheme", "2025" ... The path values are
// only hints; the PDF header (Gemini) remains the source of truth.
function parseStoragePath(fullPath: string): {
  university_short_name: string;
  program_code: string;
  branch_code: string;
  subject_code: string;
  fileName: string;
  scheme_hint: number | null;
  semester_hint: number | null;
} | null {
  const segments = fullPath.split("/").filter(Boolean);
  if (segments.length < 5) return null; // university/program/branch/subject/filename minimum

  const fileName = segments[segments.length - 1];
  if (!fileName.toLowerCase().endsWith(".pdf")) return null;

  const schemeMatch = segments[2]?.match(/^(20\d\d)(?:\s*scheme)?$/i);
  if (schemeMatch && segments.length >= 7) {
    // Paths use "4th_SEM" (underscore) as well as "4th SEM".
    const semMatch = segments[4]?.match(/^(\d)(?:st|nd|rd|th)?(?:[\s_]*sem(?:ester)?)?$/i);
    return {
      university_short_name: segments[0].toUpperCase(),
      program_code: segments[1].toUpperCase(),
      scheme_hint: parseInt(schemeMatch[1], 10),
      branch_code: segments[3].toUpperCase(),
      semester_hint: semMatch ? parseInt(semMatch[1], 10) : null,
      subject_code: segments[5].toUpperCase(),
      fileName,
    };
  }

  const [universitySeg, programSeg, branchSeg, subjectSeg] = segments;
  return {
    university_short_name: universitySeg.toUpperCase(),
    program_code: programSeg.toUpperCase(),
    branch_code: branchSeg.toUpperCase(),
    subject_code: subjectSeg.toUpperCase(),
    fileName,
    scheme_hint: null,
    semester_hint: null,
  };
}


// ------------------------------------------------------------
// Normalize free text for fuzzy comparison
// (lowercase, strip punctuation/extra whitespace)
// ------------------------------------------------------------
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ============================================================
// Branch resolution: university → program → branch
// With AUTO_BOOTSTRAP on, missing rows are created using
// *_DEFAULTS above (or the raw code as a placeholder name).
// ============================================================
async function ensureBranch(
  supabase: any,
  universityShortName: string,
  programCode: string,
  branchCode: string
) {
  const actions: string[] = [];

  // ── University ──
  let { data: university, error: uniErr } = await supabase
    .from("university")
    .select("id")
    .eq("short_name", universityShortName)
    .maybeSingle();
  if (uniErr) throw new Error(`University lookup failed: ${uniErr.message}`);

  if (!university) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No university found with short_name='${universityShortName}'. ` +
        `Check the top-level storage folder name, or seed this university first ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = UNIVERSITY_DEFAULTS[universityShortName];
    const name = defaults?.name ?? universityShortName;
    const { data: created, error } = await supabase
      .from("university")
      .insert({
        name,
        short_name: universityShortName,
        state: defaults?.state ?? null,
        country: defaults?.country ?? null,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create university failed: ${error.message}`);
    university = created;
    const note = `Auto-created university '${universityShortName}' (name="${name}"${defaults ? "" : " — GUESSED from folder code, please verify"})`;
    log(note);
    actions.push(note);
  }

  // ── Program ──
  let { data: program, error: progErr } = await supabase
    .from("program")
    .select("id")
    .eq("university_id", university.id)
    .eq("code", programCode)
    .maybeSingle();
  if (progErr) throw new Error(`Program lookup failed: ${progErr.message}`);

  if (!program) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No program found with code='${programCode}' under university ` +
        `'${universityShortName}'. Check the 2nd-level storage folder name ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = PROGRAM_DEFAULTS[programCode];
    const name = defaults?.name ?? programCode;
    const { data: created, error } = await supabase
      .from("program")
      .insert({
        university_id: university.id,
        name,
        code: programCode,
        duration_years: defaults?.duration_years ?? 4,
        level: defaults?.level ?? "UG",
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create program failed: ${error.message}`);
    program = created;
    const note = `Auto-created program '${programCode}' under '${universityShortName}' (name="${name}"${defaults ? "" : " — GUESSED, please verify"})`;
    log(note);
    actions.push(note);
  }

  // ── Branch ──
  let { data: branch, error: branchErr } = await supabase
    .from("branch")
    .select("id")
    .eq("program_id", program.id)
    .eq("code", branchCode)
    .maybeSingle();
  if (branchErr) throw new Error(`Branch lookup failed: ${branchErr.message}`);

  if (!branch) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No branch found with code='${branchCode}' under program ` +
        `'${programCode}'. Check the 3rd-level storage folder name ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = BRANCH_DEFAULTS[branchCode];
    const name = defaults?.name ?? branchCode;
    const isCommon = defaults?.isCommon ?? false;
    const { data: created, error } = await supabase
      .from("branch")
      .insert({
        program_id: program.id,
        name,
        code: branchCode,
        is_common: isCommon,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create branch failed: ${error.message}`);
    branch = created;
    const note = `Auto-created branch '${branchCode}' under '${programCode}' (name="${name}"${isCommon ? ", is_common=true" : ""}${defaults ? "" : " — GUESSED, please verify"})`;
    log(note);
    actions.push(note);
  }

  return {
    universityId: university.id,
    programId: program.id,
    branchId: branch.id,
    actions,
  };
}

// ============================================================
// Active scheme resolution (year_end IS NULL = "current" scheme
// for this university/program). RISKY when auto-created — see
// header notes. Only touches the university/program level, since
// your schema scopes scheme there, not per-branch.
// ============================================================
async function ensureActiveScheme(supabase: any, universityId: string, programId: string) {
  const actions: string[] = [];

  const { data: scheme, error } = await supabase
    .from("scheme")
    .select("id, name")
    .eq("university_id", universityId)
    .eq("program_id", programId)
    .is("year_end", null)
    // Several open-ended schemes can coexist (e.g. "2025 Scheme" and an
    // auto-created "(unverified)" row), so pick deterministically: the
    // newest active scheme wins instead of failing on multiple rows.
    .order("is_active", { ascending: false, nullsFirst: false })
    .order("year_start", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Scheme lookup failed: ${error.message}`);

  if (scheme) return { schemeId: scheme.id, schemeName: scheme.name, actions };

  if (!AUTO_BOOTSTRAP) {
    throw new Error(
      `No active scheme (year_end IS NULL) found for this university/program. ` +
      `Seed a scheme first, or set AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  }

  // We deliberately do NOT try to guess the real curriculum scheme
  // year from the exam paper — an exam year is not the same thing
  // as a curriculum revision year, and getting this wrong silently
  // would misfile every paper under it. Use current year as an
  // obvious placeholder and flag loudly for manual correction.
  const placeholderYear = new Date().getFullYear();
  // Keep this short — scheme.name is VARCHAR(50). The full "why" lives in
  // `note`/`actions` below (logged + surfaced via bootstrap_actions), not
  // in the stored name itself.
  const name = `${placeholderYear} Scheme (unverified)`;
  const { data: created, error: createErr } = await supabase
    .from("scheme")
    .insert({
      university_id: universityId,
      program_id: programId,
      name,
      year_start: placeholderYear,
      year_end: null,
      is_active: true,
    })
    .select("id, name")
    .single();
  if (createErr) throw new Error(`Auto-create scheme failed: ${createErr.message}`);

  const note =
    `Auto-created scheme "${name}" — WARNING: the real curriculum scheme year ` +
    `cannot be reliably inferred from a single exam paper's header. Verify/rename ` +
    `this scheme row manually before relying on it.`;
  log(note);
  actions.push(note);

  return { schemeId: created.id, schemeName: created.name, actions };
}

// ============================================================
// Scheme-from-subject-code inference: VTU runs old and new scheme
// students in parallel for years after a new scheme launches (e.g.
// backlog/repeater exams), so the SAME subject can legitimately have
// two papers in the SAME exam session under two different schemes
// (e.g. Aug/Sep 2020: 17MAT11 vs 14MAT11). The folder-derived subject
// code is deliberately scheme-invariant (see subject_alias schema
// notes), so it can't tell these apart — only the code PRINTED on
// the paper itself can. Rules, most specific first:
//   - "1B" prefix  → 2025 scheme
//   - "B"  prefix (not "1B") → 2022 scheme
//   - leading 2-digit numeric prefix (e.g. "17", "14", "18", "21")
//     → 20XX scheme, for older VTU codes
// Returns null if the code is missing or doesn't match any rule —
// callers must fall back to ensureActiveScheme and flag for review.
// ============================================================

// ============================================================
// Scheme resolution for a single paper: try to infer the exact
// curriculum scheme from the code printed on the PDF itself; fall
// back to the university/program's active scheme (previous
// behavior) when inference isn't possible or no matching scheme
// row exists yet. Never blocks ingestion — an unresolved scheme
// just gets flagged for admin review (see buildSchemeUnresolvedIssue).
// ============================================================
async function resolveSchemeForPaper(
  supabase: any,
  universityId: string,
  programId: string,
  printedSubjectCode: string | null | undefined,
): Promise<{
  schemeId: string;
  schemeName: string;
  actions: string[];
  resolved: boolean;
  unresolvedReason?: string;
}> {
  // Lazy — only fetched when actually needed as a fallback, so a
  // paper whose scheme resolves cleanly from its printed code never
  // requires an "active scheme" to exist for this university/program.
  async function fallbackToActiveScheme(unresolvedReason: string) {
    const fallback = await ensureActiveScheme(supabase, universityId, programId);
    return { ...fallback, resolved: false as const, unresolvedReason };
  }

  const inferredYear = inferSchemeYearFromSubjectCode(printedSubjectCode);

  if (inferredYear === null) {
    return fallbackToActiveScheme(
      printedSubjectCode
        ? `Subject code "${printedSubjectCode}" did not match any known scheme-prefix rule.`
        : "No printed subject code was extracted from the PDF header.",
    );
  }

  const { data: matchedScheme, error } = await supabase
    .from("scheme")
    .select("id, name")
    .eq("university_id", universityId)
    .eq("program_id", programId)
    .eq("year_start", inferredYear)
    .maybeSingle();
  if (error) throw new Error(`Scheme lookup by year failed: ${error.message}`);

  if (matchedScheme) {
    log(`Resolved scheme from printed subject code "${printedSubjectCode}" → "${matchedScheme.name}" (year_start=${inferredYear})`);
    return { schemeId: matchedScheme.id, schemeName: matchedScheme.name, actions: [], resolved: true };
  }

  if (!AUTO_BOOTSTRAP) {
    return fallbackToActiveScheme(
      `Inferred ${inferredYear} scheme from subject code "${printedSubjectCode}", but no matching scheme ` +
        `row exists yet. Add a scheme with year_start=${inferredYear} for this university/program (or set ` +
        `AUTO_BOOTSTRAP_MISSING_METADATA=true), then use "Fix scheme" in admin to correct this paper.`,
    );
  }

  // Keep this short — scheme.name is VARCHAR(50). The full "why" lives in
  // `note` below (logged + surfaced via bootstrap_actions), not the name.
  const name = `${inferredYear} Scheme (unverified)`;
  const { data: created, error: createErr } = await supabase
    .from("scheme")
    .insert({
      university_id: universityId,
      program_id: programId,
      name,
      year_start: inferredYear,
      year_end: null,
      is_active: false,
    })
    .select("id, name")
    .single();
  if (createErr) throw new Error(`Auto-create scheme (from subject code) failed: ${createErr.message}`);

  const note = `Auto-created scheme "${name}" from printed subject code "${printedSubjectCode}" — verify the name/year before relying on it.`;
  log(note);

  return { schemeId: created.id, schemeName: created.name, actions: [note], resolved: true };
}

// ============================================================
// Subject resolution: EXACT lookup by canonical_name, derived
// deterministically from the folder path (program_code + folder
// subject_code) PLUS branch_code + semester — no fuzzy OCR
// matching, no guessed acronyms.
//
// branch_code comes straight from the folder path, same as always.
// semester comes from Gemini's extraction (already parsed and
// validated non-null in STEP 4+5, well before this runs) — this is
// the one spot subject IDENTITY leans on extracted PDF content
// rather than pure folder declaration, and deliberately so: the
// same folder subject_code legitimately gets reused for genuinely
// different subjects across semesters (e.g. "DBMS" appearing in
// 4th, 5th, and 6th sem with different syllabi), and a plain
// "<program>-<subject_code>" canonical_name can't tell those apart.
// Baking branch+semester in means BE-CSE-SEM4-DBMS and
// BE-CSE-SEM6-DBMS are correctly two different `subject` rows
// instead of silently merging into one.
// ============================================================
/** Must fit subject.canonical_name — 120 after live migration (see 01_schema.sql). */
const SUBJECT_CANONICAL_NAME_MAX_LENGTH = 60;
const SUBJECT_FULL_NAME_MAX_LENGTH = 150;

function clampVarchar(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return trimmed.slice(0, maxLength);
}

function buildCanonicalName(
  programCode: string,
  branchCode: string,
  semester: number,
  subjectCode: string,
): string {
  const program = programCode.trim().toUpperCase();
  const branch = branchCode.trim().toUpperCase();
  const subject = subjectCode.trim().toUpperCase();
  const prefix = `${program}-${branch}-SEM${semester}-`;

  if (prefix.length >= SUBJECT_CANONICAL_NAME_MAX_LENGTH) {
    throw new Error(
      `canonical_name prefix "${prefix}" is ${prefix.length} chars (max ${SUBJECT_CANONICAL_NAME_MAX_LENGTH}). ` +
      `Use shorter program/branch folder names in the storage path.`,
    );
  }

  const maxSubjectLength = SUBJECT_CANONICAL_NAME_MAX_LENGTH - prefix.length;
  let fittedSubject = subject;
  if (fittedSubject.length > maxSubjectLength) {
    fittedSubject = fittedSubject.slice(0, maxSubjectLength);
    log(
      `WARNING: truncated subject_code for canonical_name from "${subject}" to "${fittedSubject}" ` +
      `(limit ${SUBJECT_CANONICAL_NAME_MAX_LENGTH})`,
    );
  }

  return prefix + fittedSubject;
}

async function lookupSubjectByCode(
  supabase: any,
  branchId: string,
  programCode: string,
  branchCode: string,
  semester: number,
  subjectCode: string,
) {
  const canonicalName = buildCanonicalName(programCode, branchCode, semester, subjectCode);

  const { data: existing, error } = await supabase
    .from("subject")
    .select(`
      id, canonical_name, full_name,
      subject_alias ( id, full_name, semester, scheme_id, scheme ( id, name, year_end ) )
    `)
    .eq("branch_id", branchId)
    .eq("canonical_name", canonicalName)
    .maybeSingle();

  if (error) throw new Error(`Subject lookup failed: ${error.message}`);
  return { subject: existing ?? null, canonicalName };
}

// v2: a subject is identified by (scheme, code) across ALL branches.
// subject_alias.code is unique per scheme, so the same subject taught in
// several branches (e.g. common 3rd-semester maths/chemistry) is ONE
// subject row, linked to every branch via subject_branch.
async function lookupCommonSubjectByCode(supabase: any, schemeId: string, code: string) {
  const { data, error } = await supabase
    .from("subject_alias")
    .select(`
      id, full_name, semester, scheme_id, subject_id,
      subject:subject_id ( id, canonical_name, full_name, branch_id ),
      scheme:scheme_id ( id, name, year_end )
    `)
    .eq("scheme_id", schemeId)
    .eq("code", code)
    .maybeSingle();
  if (error) throw new Error(`Common-subject lookup failed: ${error.message}`);
  if (!data?.subject) return null;
  const { data: aliases, error: aliasErr } = await supabase
    .from("subject_alias")
    .select("id, full_name, semester, scheme_id, scheme:scheme_id ( id, name, year_end )")
    .eq("subject_id", data.subject.id);
  if (aliasErr) throw new Error(`Subject alias lookup failed: ${aliasErr.message}`);
  return { ...data.subject, subject_alias: aliases ?? [] } as any;
}

async function lookupVtuBranches(supabase: any, schemeId: string, code: string) {
  // v2: verified VTU common-course catalog (vtu_course). vtu_resolve_branches
  // maps catalog branch codes (AIDS) to stored branch rows ("AI & DS").
  if (!schemeId || !code) return null;
  const { data, error } = await supabase.rpc("vtu_resolve_branches", { p_scheme_id: schemeId, p_code: code });
  if (error) {
    log(`WARNING: vtu_resolve_branches failed (${error.message}) — non-fatal`);
    return null;
  }
  const rows = (data ?? []) as { branch_id: string; branch_code: string; catalog_code: string }[];
  return rows.length ? rows : null;
}

async function linkSubjectBranch(supabase: any, subjectId: string, branchId: string, source: string) {
  const { error } = await supabase
    .from("subject_branch")
    .upsert({ subject_id: subjectId, branch_id: branchId, source }, { onConflict: "subject_id,branch_id", ignoreDuplicates: true });
  if (error) log(`WARNING: could not link subject_branch (${error.message}) — non-fatal`);
}

async function createSubjectByCode(
  supabase: any,
  universityId: string,
  programId: string,
  branchId: string,
  programCode: string,
  branchCode: string,
  semester: number,
  subjectCode: string,
  extractedSubjectName?: string | null,
) {
  const actions: string[] = [];
  const canonicalName = buildCanonicalName(programCode, branchCode, semester, subjectCode);
  // Prefer the subject name Gemini read off the paper's own header —
  // it's the real, student-facing name (e.g. "Computer Networks")
  // rather than the bare folder code. Only fall back to the code
  // itself when extraction didn't yield anything usable, so the row
  // is never left with an empty full_name.
  const trimmedExtracted = extractedSubjectName?.trim();
  const rawFullName = trimmedExtracted && trimmedExtracted.length > 0 ? trimmedExtracted : subjectCode;
  const fullName = clampVarchar(rawFullName, SUBJECT_FULL_NAME_MAX_LENGTH);
  if (fullName.length < rawFullName.trim().length) {
    log(
      `WARNING: truncated subject full_name from "${rawFullName.trim()}" to "${fullName}" ` +
      `(limit ${SUBJECT_FULL_NAME_MAX_LENGTH})`,
    );
  }
  const usedPlaceholder = fullName === subjectCode;

  const { data: created, error: createErr } = await supabase
    .from("subject")
    .insert({
      university_id: universityId,
      program_id: programId,
      branch_id: branchId,
      canonical_name: canonicalName,
      full_name: fullName,
      is_active: true,
    })
    .select("id, canonical_name, full_name")
    .single();
  if (createErr) throw new Error(`Auto-create subject failed: ${createErr.message}`);

  const note = usedPlaceholder
    ? `Auto-created subject canonical_name="${canonicalName}" with placeholder full_name="${fullName}" ` +
      `(the paper header didn't yield a usable subject name — rename this subject in admin).`
    : `Auto-created subject canonical_name="${canonicalName}" with full_name="${fullName}" ` +
      `(read from the paper header — verify it in admin before relying on it elsewhere).`;
  log(note);
  actions.push(note);

  return { subject: { ...created, subject_alias: [] }, actions };
}

// Hard gate before question_paper insert: the PDF header subject must
// agree with the folder-declared subject. Misfiled uploads are rejected
// (no DB row, no parse-question-paper trigger).
function significantSubjectTokens(text: string): Set<string> {
  const stop = new Set([
    "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x",
    "and", "the", "of", "for", "paper", "subject", "exam", "examination",
  ]);
  return new Set(
    normalize(text)
      .split(" ")
      .filter((word) => word.length > 2 && !stop.has(word)),
  );
}

function tokenOverlapRatio(a: string, b: string): number {
  const tokensA = significantSubjectTokens(a);
  const tokensB = significantSubjectTokens(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap += 1;
  }
  return overlap / Math.min(tokensA.size, tokensB.size);
}

function subjectNamesMatch(expected: string, extracted: string, subjectCode = ""): boolean {
  const a = normalize(expected);
  const b = normalize(extracted);
  if (!b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;

  const code = normalize(subjectCode);
  if (code.length >= 2 && (a.includes(code) || b.includes(code))) return true;

  return tokenOverlapRatio(expected, extracted) >= 0.5;
}

function detectSubjectFolderIssue(params: {
  storagePath: string;
  folderSubjectFullName: string;
  folderSubjectCode: string;
  folderCanonicalName: string;
  extractedSubjectName: string | null;
  aliasFullNames?: string[];
  extractedMetadata?: Record<string, unknown> | null;
}): PaperIssueInput | null {
  const extracted = params.extractedSubjectName?.trim();
  if (!extracted) {
    return buildHeaderUnreadableIssue({
      storagePath: params.storagePath,
      reason: "The PDF header did not include a readable subject name.",
      extractedMetadata: params.extractedMetadata ?? null,
    });
  }

  const candidates = [
    params.folderSubjectFullName,
    params.folderCanonicalName.replace(/^[^-]+-/, ""),
    ...(params.aliasFullNames ?? []),
  ]
    .map((name) => name?.trim())
    .filter(Boolean);

  const uniqueCandidates = [...new Set(candidates)];
  for (const expected of uniqueCandidates) {
    if (subjectNamesMatch(expected, extracted, params.folderSubjectCode)) return null;
  }

  return buildSubjectMismatchIssue({
    storagePath: params.storagePath,
    extractedSubjectName: extracted,
    folderSubjectName: params.folderSubjectFullName,
    folderCanonicalName: params.folderCanonicalName,
    folderSubjectCode: params.folderSubjectCode,
    extractedMetadata: params.extractedMetadata ?? null,
  });
}

async function rejectUpload(
  supabase: any,
  issue: PaperIssueInput,
): Promise<Response> {
  log(`REJECTED: ${issue.title} — ${issue.message}`);
  await recordPaperIssue(supabase, issue);
  return finishUpload(
    {
      skipped: true,
      rejected: true,
      reason: issue.message,
      title: issue.title,
      issue_code: issue.issueCode,
      extracted_metadata: issue.extractedMetadata ?? null,
      folder: {
        subject_code: issue.folderSubjectCode ?? null,
        canonical_name: issue.folderCanonicalName ?? null,
        subject_full_name: issue.folderSubjectName ?? null,
        storage_path: issue.storagePath,
      },
    },
    422,
  );
}

function finishUpload(payload: Record<string, unknown>, status = 200): Response {
  if (payload.rejected) {
    log(`OUTCOME: REJECTED — ${payload.reason}`);
  } else if (payload.skipped) {
    log(`OUTCOME: SKIPPED — ${payload.reason ?? "no reason given"}`);
  } else if (payload.success === false) {
    log(`OUTCOME: FAILED — ${payload.error ?? "unknown error"}`);
  } else if (payload.success) {
    log(`OUTCOME: SUCCESS — paper_id=${payload.paper_id ?? "unknown"}`);
  } else {
    log(`OUTCOME: COMPLETED`);
  }
  return jsonResponse(payload, status);
}

// ============================================================
// Subject_alias resolution: prefer an alias matching BOTH the
// resolved scheme_id and semester; fall back progressively
// (scheme only → semester only → branch's active scheme → most
// recent), logging a warning whenever the fallback isn't exact.
// ============================================================
function pickBestAlias(aliases: any[], schemeId: string, semester: number | null) {
  if (semester !== null) {
    const exact = aliases.find(
      (a) => (a.scheme_id === schemeId || a.scheme?.id === schemeId) && a.semester === semester
    );
    if (exact) return exact;
  }
  const schemeMatch = aliases.find((a) => a.scheme_id === schemeId || a.scheme?.id === schemeId);
  if (schemeMatch) return schemeMatch;

  if (semester !== null) {
    const semMatch = aliases.find((a) => a.semester === semester);
    if (semMatch) return semMatch;
  }

  const activeScheme = aliases.find((a) => a.scheme?.year_end === null);
  if (activeScheme) return activeScheme;

  return aliases[aliases.length - 1];
}

async function ensureSubjectAlias(
  supabase: any,
  subject: any,
  code: string | null,
  schemeId: string,
  semester: number | null,
  extractedFullName: string,
  // True when schemeId came from a confident printed-subject-code match
  // (resolveSchemeForPaper's schemeResolved). In that case we must NOT
  // fall back to a different scheme's alias just because the subject
  // has one — that would silently collapse dual-scheme papers (e.g.
  // 17MAT11 vs 14MAT11) back into a single scheme and defeat the whole
  // point of scheme inference. Only an exact-scheme alias is acceptable;
  // otherwise create a new one (always flagged by the caller as
  // "ambiguous linkage" via wasCreated, since it's a first-time combo).
  requireExactScheme = false
) {
  const actions: string[] = [];
  const aliases = subject.subject_alias ?? [];

  const exactSchemeMatch = aliases.find(
    (a: any) => a.scheme_id === schemeId || a.scheme?.id === schemeId
  );

  const best = requireExactScheme ? exactSchemeMatch ?? null : pickBestAlias(aliases, schemeId, semester);
  if (best) {
    const isExact = (best.scheme_id === schemeId || best.scheme?.id === schemeId) && best.semester === semester;
    if (!isExact) {
      log(
        `WARNING: using subject_alias id=${best.id} for subject '${subject.full_name}' which ` +
        `doesn't exactly match resolved scheme_id=${schemeId}/semester=${semester}. ` +
        `Consider adding an exact subject_alias.`
      );
    }
    if (code && !best.code) {
      const { data: patched } = await supabase
        .from("subject_alias")
        .update({ code })
        .eq("id", best.id)
        .is("code", null)
        .select("id, code")
        .maybeSingle();
      if (patched?.code) {
        actions.push(`Set subject_alias.code=${code} on subject_alias id=${best.id}`);
        best.code = code;
      }
    }
    return { alias: best, actions, wasCreated: false };
  }

  if (!requireExactScheme && !AUTO_BOOTSTRAP) {
    throw new Error(
      `Subject '${subject.full_name}' has no subject_alias for scheme_id=${schemeId}. ` +
      `Seed one, or set AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  }

  const { data: created, error } = await supabase
    .from("subject_alias")
    .insert({
      subject_id: subject.id,
      scheme_id: schemeId,
      full_name: extractedFullName,
      semester: semester ?? null,
      code,
    })
    .select("id, full_name, semester, code")
    .single();
  if (error) {
    // Race with a concurrent upload of the same subject+scheme (unique
    // uq_subject_alias_scheme_code) or any transient write error: re-read
    // the alias instead of failing the paper. Auto-created subjects are
    // shared by code, so another paper may have created it moments ago.
    const { data: existingAlias, error: readError } = await supabase
      .from("subject_alias")
      .select("id, full_name, semester, code")
      .eq("subject_id", subject.id)
      .eq("scheme_id", schemeId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!readError && existingAlias) {
      log(`subject_alias already exists for "${subject.full_name}" (scheme_id=${schemeId}); reusing id=${existingAlias.id}`);
      actions.push(`Reused existing subject_alias for "${subject.full_name}" (semester=${semester ?? "unknown"}, scheme_id=${schemeId})`);
      return { alias: existingAlias, actions, wasCreated: false };
    }
    // The unique index uq_subject_alias_scheme_code is (scheme_id, code)
    // GLOBALLY — not per subject. Another subject row (e.g. a different
    // branch's copy of a common subject) may already own this code for
    // this scheme. Subject codes are shared by code across branches, so
    // reuse that alias instead of failing the paper.
    if (code) {
      const { data: byCode } = await supabase
        .from("subject_alias")
        .select("id, full_name, semester, code, subject_id")
        .eq("scheme_id", schemeId)
        .ilike("code", code)
        .limit(1)
        .maybeSingle();
      if (byCode) {
        log(
          `WARNING: subject code ${code} already linked to subject_alias id=${byCode.id} ` +
          `("${byCode.full_name}", subject_id=${byCode.subject_id}) for scheme_id=${schemeId}; ` +
          `reusing it for "${subject.full_name}" (subject_id=${subject.id}).`
        );
        actions.push(`Reused subject_alias ${code} from another subject row ("${byCode.full_name}")`);
        return { alias: byCode, actions, wasCreated: false };
      }
    }
    throw new Error(`Auto-create subject_alias failed: ${error.message}`);
  }

  const note = `Auto-created subject_alias for "${subject.full_name}" (semester=${semester ?? "unknown"}, scheme_id=${schemeId})`;
  log(note);
  actions.push(note);

  return { alias: created, actions, wasCreated: true };
}

// ============================================================
// Pricing: best-effort only. Never blocks paper ingestion.
// New subjects usually get pricing from apply_default_subject_pricing;
// this only fills gaps when AUTO_BOOTSTRAP is on.
// ============================================================
async function ensurePricing(supabase: any, subjectId: string): Promise<string[]> {
  if (!AUTO_BOOTSTRAP) return [];

  const { data: existing } = await supabase
    .from("subject_pricing")
    .select("id")
    .eq("subject_id", subjectId)
    .maybeSingle();
  if (existing) return [];

  let baseAmount = DEFAULT_SUBJECT_PRICE;
  let validityDays = DEFAULT_VALIDITY_DAYS;
  let currency = "INR";
  const { data: defaults } = await supabase
    .from("subject_pricing_defaults")
    .select("base_amount, validity_days, currency")
    .eq("id", 1)
    .maybeSingle();
  if (defaults?.base_amount != null) baseAmount = String(defaults.base_amount);
  if (defaults?.validity_days != null) validityDays = Number(defaults.validity_days);
  if (defaults?.currency) currency = defaults.currency;

  const { error } = await supabase.from("subject_pricing").insert({
    subject_id: subjectId,
    base_amount: baseAmount,
    validity_days: validityDays,
    currency,
    is_active: true,
  });
  if (error) {
    log(`WARNING: auto-create subject_pricing failed (non-fatal): ${error.message}`);
    return [];
  }

  const note = `Auto-created subject_pricing for subject_id=${subjectId} at ₹${baseAmount} / ${validityDays} days (default)`;
  log(note);
  return [note];
}

// ============================================================
// PDF helpers
// ============================================================
async function downloadPdfBytes(supabase: any, bucket: string, path: string): Promise<Uint8Array> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data, error } = await Promise.race([
      supabase.storage.from(bucket).download(path),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("PDF download timed out.")), DOWNLOAD_TIMEOUT_MS);
      }),
    ]);
    if (error || !data) throw new Error("Failed to download PDF from storage.");
    if (!data.size) throw new UploadValidationError("The uploaded PDF is empty.");
    if (data.size > MAX_PDF_BYTES) throw new UploadValidationError("PDF exceeds the 50 MB size limit.");
    if (data.type) validatePdfMime(data.type);
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (!bytes.length) throw new UploadValidationError("The uploaded PDF is empty.");
    if (bytes.length > MAX_PDF_BYTES) throw new UploadValidationError("PDF exceeds the 50 MB size limit.");
    const signatureOffset = bytes.subarray(0, 1024).indexOf(0x25); // Legal PDFs may have a short BOM/preamble.
    if (signatureOffset < 0 || signatureOffset + 5 > bytes.length ||
      !bytes.subarray(signatureOffset, signatureOffset + 5).every((byte, index) => byte === "%PDF-".charCodeAt(index))) {
      throw new UploadValidationError("Invalid PDF: missing %PDF- signature.");
    }
    return bytes;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// Encode chunks independently: no unbounded binary-string or intermediate-copy growth.
function uint8ArrayToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const chunks: string[] = [];
  const chunkSize = 0xbb80; // Multiple of 3, about 64 KB of encoded output.
  for (let i = 0; i < bytes.length; i += chunkSize) {
    let encoded = "";
    const end = Math.min(i + chunkSize, bytes.length);
    for (let j = i; j < end; j += 3) {
      const a = bytes[j];
      const hasB = j + 1 < end;
      const hasC = j + 2 < end;
      const b = hasB ? bytes[j + 1] : 0;
      const c = hasC ? bytes[j + 2] : 0;
      encoded += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] +
        (hasB ? alphabet[((b & 15) << 2) | (c >> 6)] : "=") +
        (hasC ? alphabet[c & 63] : "=");
    }
    chunks.push(encoded);
  }
  return chunks.join("");
}

async function loadPdfDocument(pdfBytes: Uint8Array): Promise<PDFDocument> {
  try {
    const document = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
    const pageCount = document.getPageCount();
    if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
      throw new UploadValidationError("Invalid PDF: no readable pages.");
    }
    if (pageCount > MAX_PDF_PAGES) {
      throw new UploadValidationError(`PDF exceeds the ${MAX_PDF_PAGES}-page limit.`);
    }
    return document;
  } catch (error) {
    if (error instanceof UploadValidationError) throw error;
    throw new UploadValidationError("Invalid or unreadable PDF.");
  }
}

// Extracts just page 1 into a new mini-PDF. Kept as a fallback only —
// on many VTU scans (owner-password / print-lock), pdf-lib copyPages
// with ignoreEncryption produces a blank page, which makes Gemini
// return all-null metadata.
async function extractFirstPageBase64(pdfBytes: Uint8Array, srcDoc?: PDFDocument): Promise<string> {
  if (!srcDoc) srcDoc = await loadPdfDocument(pdfBytes);
  const outDoc = await PDFDocument.create();
  const [firstPage] = await outDoc.copyPages(srcDoc, [0]);
  outDoc.addPage(firstPage);
  const outBytes = await outDoc.save();
  return uint8ArrayToBase64(outBytes);
}

// ============================================================
// Gemini metadata extraction (page-1 only)
// ============================================================
interface ExtractedMetadata {
  subject_name: string;
  semester: string | number;
  year: number;
  session: string; // raw token, e.g. "June/July 2023" or "Jan"
  subject_code?: string | null; // as printed, e.g. "17CS71" or "1BCS12" — used only for scheme inference
  exam_variant?: string | null; // raw token, e.g. "Make-up Exam", "Supplementary", "Summer Semester" — null/absent means a regular exam
}

const METADATA_PROMPT = `You are extracting exam header metadata from a VTU (Visvesvaraya Technological University) question paper PDF.

Look ONLY at the first page header block (near the top, around "CBCS SCHEME", USN boxes, subject code, and the exam title line).

Ignore watermarks (e.g. vturesource.com), promotional banners (e.g. "DOWNLOAD THIS FREE AT..."), "Save trees" / "Go green" text, and left-margin malpractice notes.

Typical VTU header examples:
- "Seventh Semester B.E. Degree Examination, Jan./Feb. 2021"
- "Fourth Semester B.E. Degree Examination, Dec.2025/Jan.2026"
- "Web Technology and Its Applications"
- Subject code like "17CS71"
- Some papers carry a separate stamp/label near the header — "MAKE-UP EXAM", "MAKEUP EXAMINATION", "SUPPLEMENTARY EXAMINATION", "REVALUATION" — marking it as a re-sit exam rather than the regular one.
- Some papers instead mark this directly in the scheme line itself, e.g. "CBCS SCHEME - Summer Semester" instead of plain "CBCS SCHEME" — read that line carefully, not just the exam title line below it.

Return ONLY a JSON object, no markdown fences, no preamble:

{
  "subject_name": "<subject title exactly as printed, e.g. 'Web Technology and Its Applications'>",
  "semester": "<semester as printed, e.g. 'Seventh' or 'VII' or '7th'>",
  "year": <4-digit exam year as an integer, e.g. 2021 — see year rule below for Dec/Jan headers>,
  "session": "<exam month(s) EXACTLY as printed, including any year attached to each month, e.g. 'Jan./Feb.' or 'June/July' or 'Dec./Jan.' or 'Dec.2025/Jan.2026'>",
  "subject_code": "<subject code exactly as printed near the subject name or USN box, e.g. '17CS71', '1BCS12', 'BCS405A' — the code, not the subject name>",
  "exam_variant": "<a stamp/label like 'Make-up Exam', 'Supplementary Examination', 'Revaluation', or 'Summer Semester' if one is printed anywhere on the page (including as part of the scheme line, e.g. 'CBCS SCHEME - Summer Semester'); otherwise null for a normal/regular exam — do not guess, only report what's actually printed>"
}

Rules:
- Read values from the printed header; do not invent them.
- "Seventh Semester B.E. Degree Examination, Jan./Feb. 2021" means semester="Seventh", session="Jan./Feb.", year=2021.
- Dec/Jan sessions often straddle two calendar years and some headers print a year per month (e.g. "Dec.2025/Jan.2026" — an exam held across Dec 2025 and Jan 2026, NOT "Dec 2026"). When you see this, copy BOTH years into "session" exactly as printed (do not drop or merge them), and set "year" to the year attached to the FIRST month (2025 in that example).
- If only a single shared year is printed for a Dec/Jan (or any dual-month) session, use that same year for both — "session" won't have two years to copy.
- A make-up/supplementary/revaluation/summer-semester exam for the same subject can legitimately print the EXACT same month/year as its regular counterpart — that's expected and fine, "exam_variant" is what tells them apart, so read it carefully whenever a paper looks like it might be a re-sit, and always check the scheme line itself, not just the exam title line.
- If a field is truly unreadable, use null for that field only. subject_code is optional — use null if it's not printed or not legible, but check carefully since it's the key signal for which curriculum scheme this paper belongs to (old VTU codes start with 2 digits like "17"/"14"; 2022-scheme codes start with "B"; 2025-scheme codes start with "1B").`;

async function extractMetadataWithGemini(pdfBase64: string, attempt = 1): Promise<ExtractedMetadata> {
  if (!GEMINI_API_KEY) throw new Error("Metadata extraction service is not configured.");
  GEMINI_MODEL = modelForAttempt(attempt);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  let resp: Response;
  let result: any;
  try {
    resp = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: METADATA_PROMPT },
            { inline_data: { mime_type: "application/pdf", data: pdfBase64 } },
          ],
        }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
          // Gemini 4 defaults to high thinking, which is slow and billed as
          // output; header reading is a simple visual read, so "low" is plenty.
          ...thinkingConfigFor(GEMINI_MODEL, "low"),
          maxOutputTokens: 4096,
        },
      }),
    });
    if (!resp.ok) {
      await resp.body?.cancel();
      if ([429, 502, 503, 504].includes(resp.status) && attempt < 3) {
        log(`Gemini metadata extraction temporarily unavailable (HTTP ${resp.status}), retrying (attempt ${attempt + 1})`);
        await sleep(500 * 2 ** (attempt - 1));
        return extractMetadataWithGemini(pdfBase64, attempt + 1);
      }
      throw new Error(`Gemini metadata extraction failed (HTTP ${resp.status}).`);
    }
    try {
      result = await readResponseJson(resp);
    } catch {
      throw new Error("Gemini metadata response was not valid JSON.");
    }
  } catch (error) {
    if (controller.signal.aborted && attempt < 3) {
      await sleep(500 * 2 ** (attempt - 1));
      return extractMetadataWithGemini(pdfBase64, attempt + 1);
    }
    if (error instanceof Error && error.message.startsWith("Gemini metadata")) throw error;
    throw new Error(controller.signal.aborted ? "Gemini metadata extraction timed out." : "Gemini metadata request or response failed.");
  } finally {
    clearTimeout(timeout);
  }

  const candidate = result?.candidates?.[0];
  const finishReason = candidate?.finishReason;

  // Same retry pattern as parse-question-paper: RECITATION can be
  // transient, especially on short header text — retry once.
  if ((finishReason === "RECITATION" || finishReason === "MAX_TOKENS") && attempt < 3) {
    log(`Gemini ${finishReason} on metadata extraction, retrying (attempt ${attempt + 1})`);
    await new Promise((r) => setTimeout(r, 500 * attempt));
    return extractMetadataWithGemini(pdfBase64, attempt + 1);
  }

  const textPart = candidate?.content?.parts?.find((part: any) => typeof part?.text === "string");
  const text: string | undefined = textPart?.text;
  if (!text || text.length > MAX_LLM_RESPONSE_BYTES) {
    throw new Error(`Gemini returned no extractable text (finishReason=${finishReason})`);
  }

  let parsed: ExtractedMetadata;
  try {
    parsed = parseGeminiJsonObject<ExtractedMetadata>(text);
  } catch (err) {
    const fallback = parseMetadataFallback(text);
    if (fallback) {
      log(`WARNING: metadata JSON parse failed — recovered fields via fallback (${(err as Error).message})`);
      parsed = fallback;
    } else {
      throw new Error(
        `Gemini metadata response was not valid JSON (finishReason=${finishReason}).`
      );
    }
  }

  if (typeof parsed.subject_name !== "string" || !parsed.subject_name.trim() || parsed.subject_name.length > 1000 ||
    !Number.isInteger(parsed.year) || parsed.year < 1900 || parsed.year > 2100 ||
    typeof parsed.session !== "string" || !parsed.session.trim() || parsed.session.length > 128 ||
    // Scraped papers (e.g. VTUGO) print only the subject code; the semester is
    // then taken from the .../<SEMESTER>/<CODE>/ storage path below.
    parsed.semester != null && typeof parsed.semester !== "string" && typeof parsed.semester !== "number" ||
    parsed.subject_code != null && (typeof parsed.subject_code !== "string" || parsed.subject_code.length > 50) ||
    parsed.exam_variant != null && (typeof parsed.exam_variant !== "string" || parsed.exam_variant.length > 100)) {
    throw new Error(
      `Gemini could not extract required metadata from page 1 ` +
      `(got: ${safeText(JSON.stringify(parsed), 500)}). The PDF may be scanned/low-quality, ` +
      `or the header format is unrecognized.`
    );
  }

  return parsed;
}

async function extractMetadataFromPdf(pdfBytes: Uint8Array, srcDoc?: PDFDocument): Promise<ExtractedMetadata> {
  // Prefer the original PDF. pdf-lib first-page copies of encrypted VTU
  // scans are often blank, which yields subject/year/session all null.
  const fullPdfBase64 = uint8ArrayToBase64(pdfBytes);
  log(`Metadata extract: trying original PDF (${pdfBytes.length} bytes)`);

  try {
    return await extractMetadataWithGemini(fullPdfBase64);
  } catch (fullErr) {
    const fullMessage = (fullErr as Error).message ?? "";
    const shouldRetryFirstPage =
      fullMessage.includes("could not extract required metadata") ||
      fullMessage.includes("no extractable text");

    if (!shouldRetryFirstPage) throw fullErr;

    log(`WARNING: original-PDF metadata failed (${fullMessage}). Retrying with pdf-lib page 1 extract.`);
    const firstPageBase64 = await extractFirstPageBase64(pdfBytes, srcDoc);
    return await extractMetadataWithGemini(firstPageBase64);
  }
}

// ============================================================
// Process a single storage webhook payload (one paper).
// Throws on hard failures so the caller can retry once.
// ============================================================
async function markUploadPaperFailed(supabase: any, paperId: string, error: string): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { error: statusErr } = await supabase
        .from("question_paper")
        .update({ processing_status: "failed", processing_error: safeText(error, 1000) })
        .eq("id", paperId)
        .eq("processing_status", "pending"); // Never overwrite a parser-owned status.
      if (!statusErr) return;
      log(`WARNING: failed to mark question_paper id=${paperId} as failed (attempt ${attempt}/2).`);
    } catch {
      log(`WARNING: failed to mark question_paper id=${paperId} as failed (attempt ${attempt}/2).`);
    }
    if (attempt < 2) await sleep(500 * attempt);
  }
}

async function duplicatePdfUploadResponse(supabase: any, fullPath: string, existing: { id: string; file_name?: string | null }): Promise<Response> {
  const issue: PaperIssueInput = {
    questionPaperId: existing.id,
    storagePath: fullPath,
    stage: "upload",
    outcome: "skipped",
    issueCode: "duplicate_paper",
    title: "Paper already uploaded",
    message: `This PDF is already on file as question_paper id=${existing.id}. No new upload was created.`,
    fileName: existing.file_name ?? safeFileName(fullPath),
  };
  await recordPaperIssue(supabase, issue);
  return finishUpload({
    skipped: true,
    reason: issue.message,
    title: issue.title,
    issue_code: issue.issueCode,
    extracted_metadata: null,
  });
}

// Same VTU exam, different PDF bytes (another college's scan). Keep the file
// in the webhook-free paper-inbox bucket under alternates/<subject folder>/ so
// it can be reviewed later, then remove it from question-papers so it does not
// sit there as an orphan. Path is hash-based, so retries reuse the object.
const ALT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function saveDuplicateAlternateCopy(
  supabase: any,
  params: {
    fullPath: string;
    bucket: string;
    bytes: Uint8Array;
    hash: string;
    existingPaperId: string | null;
    existingName: string;
    folderSubjectCode: string | null;
    year: number | null;
    session: string | null;
  },
): Promise<string | null> {
  const folder = params.fullPath.split("/").slice(0, -1).join("/");
  const base = (params.fullPath.split("/").pop() ?? "paper.pdf").replace(/\.pdf$/i, "");
  const safeFolder = folder.replace(/[^A-Za-z0-9 .&()_\-/]/g, "_").slice(0, 300);
  const altPath = `alternates/${safeFolder}/${base}-alt-${params.hash.slice(0, 8)}.pdf`;
  try {
    const { error: upErr } = await supabase.storage
      .from("paper-inbox")
      .upload(altPath, params.bytes, { contentType: "application/pdf", upsert: true });
    if (upErr) {
      log(`WARNING: could not save alternate copy ${altPath}: ${upErr.message}`);
      return null;
    }
    const { error: issueErr } = await supabase.from("paper_processing_issue").insert({
      question_paper_id: params.existingPaperId && ALT_UUID_RE.test(params.existingPaperId) ? params.existingPaperId : null,
      storage_path: altPath,
      file_name: altPath.split("/").pop() ?? null,
      stage: "upload",
      outcome: "skipped",
      issue_code: "duplicate_alternate_saved",
      title: "Possible duplicate saved for review",
      message:
        `This PDF is for an exam that is already on file (${params.existingName}), but the file itself is different. ` +
        "It was kept as an alternate copy instead of being discarded. No new paper was created.",
      technical_detail:
        `Existing paper: ${params.existingPaperId ?? "unknown"} (${params.fullPath}). ` +
        `Alternate copy: ${altPath}. File hash: ${params.hash}.`,
      folder_subject_code: params.folderSubjectCode,
      year: Number.isInteger(params.year) ? params.year : null,
      session: params.session,
    });
    if (issueErr) log(`WARNING: could not record alternate-copy issue for ${altPath}: ${issueErr.message}`);
    const { error: rmErr } = await supabase.storage.from(params.bucket).remove([params.fullPath]);
    if (rmErr) log(`WARNING: could not remove original duplicate object ${params.fullPath}`);
    return altPath;
  } catch (err) {
    log(`WARNING: alternate copy failed for ${params.fullPath}: ${safeText((err as Error).message, 200)}`);
    return null;
  }
}

async function processPaperUpload(supabase: any, body: any, asyncParseFlag = false): Promise<Response> {
  const { fullPath, bucket, declaredSize } = validateStorageObject(body);
  if (declaredSize != null && (typeof declaredSize !== "number" || !Number.isSafeInteger(declaredSize) ||
    declaredSize < 0 || declaredSize > MAX_PDF_BYTES)) {
    throw new UploadValidationError("Invalid PDF size metadata.");
  }
  if (declaredSize === 0) throw new UploadValidationError("The uploaded PDF is empty.");

  // The Storage dashboard/API creates a hidden ".emptyFolderPlaceholder"
  // object whenever a folder is created with nothing in it yet (S3-style
  // storage has no real folders, just key prefixes — this placeholder is
  // how the UI fakes "empty folder" rows). It's not a real upload, so
  // skip it quietly instead of logging a spurious "Invalid folder path"
  // issue every time someone creates a new subject/branch folder.
  const uploadedFileName = fullPath.split("/").pop() ?? "";
  if (uploadedFileName.startsWith(".")) {
    return finishUpload({ skipped: true, reason: `Ignoring hidden/placeholder file '${safeText(fullPath)}'` });
  }

  log(`New file detected: ${safeText(fullPath)}`);
  const bootstrapActions: string[] = [];

  // ── STEP 1: Parse storage path ────────────────────────────
  const parsedPath = parseStoragePath(fullPath);
  if (!parsedPath) {
    throw new Error(
      `Storage path "${safeText(fullPath)}" does not match expected pattern ` +
      `<university>/<program>/<branch>/<subject_code>/<filename>.pdf`
    );
  }
  const { university_short_name, program_code, branch_code, subject_code } = parsedPath;
  const fileName = safeFileName(parsedPath.fileName);
  log(`Parsed path: university=${university_short_name} program=${program_code} branch=${branch_code} subject=${subject_code} file=${fileName}`);

  // ── STEP 2: Resolve (or auto-bootstrap) branch chain ──────
  const { universityId, programId, branchId, actions: branchActions } =
    await ensureBranch(supabase, university_short_name, program_code, branch_code);
  bootstrapActions.push(...branchActions);
  log(`Resolved branch_id=${branchId}`);

  // ── STEP 3: Download PDF ──────────────────────────────────
  const pdfBytes = await downloadPdfBytes(supabase, bucket, fullPath);
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pdfHash = await sha256Hex(pdfBytes);
  log(`Downloaded PDF: ${pdfBytes.length} bytes`);

  const { data: samePath, error: samePathErr } = await supabase
    .from("question_paper")
    .select("id, file_name")
    .eq("storage_path", fullPath)
    .limit(1)
    .maybeSingle();
  if (samePathErr) throw new Error("Could not check existing upload path.");
  if (samePath) {
    const { data: sameFile, error: sameFileErr } = await supabase
      .from("question_paper")
      .select("id, file_name")
      .eq("id", samePath.id)
      .eq("file_hash", pdfHash)
      .limit(1)
      .maybeSingle();
    if (sameFileErr) throw new Error("Could not verify existing PDF fingerprint.");
    if (sameFile) return duplicatePdfUploadResponse(supabase, fullPath, sameFile);
    throw new UploadValidationError("This storage path is already used by another paper. Upload the replacement under a new filename.");
  }

  // ── STEP 4+5: Extract metadata via Gemini ─────────────────
  // Use the original PDF (not a pdf-lib page-1 copy). Encrypted VTU
  // scans often become blank after copyPages, which caused all-null
  // subject/year/session even when the header was clearly readable.
  const metadata = await extractMetadataFromPdf(pdfBytes, pdfDoc);
  log(`Gemini extracted: ${safeText(JSON.stringify(metadata), 1500)}`);

  // Header wins; the v2 path segment .../<SEMESTER>/<CODE>/ is a fallback.
  const semester = parseSemesterNumber(metadata.semester) ?? parsedPath.semester_hint;
  const session = parseSessionToken(metadata.session);
  const geminiYear = typeof metadata.year === "string" ? parseInt(metadata.year, 10) : metadata.year;
  // Guards against "Dec.2025/Jan.2026" resolving to the wrong calendar
  // year — see resolveSessionYear for why this can't just trust Gemini's
  // single `year` field for combined Dec/Jan-style headers.
  const year = session ? resolveSessionYear(metadata.session, session, geminiYear) : geminiYear;
  // A make-up/supplementary/revaluation exam can legitimately print the
  // exact same month/year header as its regular counterpart — this is
  // what keeps the two from colliding as a false "duplicate paper".
  const examVariant = parseExamVariant(metadata.exam_variant);

  if (semester === null || !Number.isInteger(semester) || semester < 1 || semester > 8) {
    throw new Error(
      `Could not normalize semester "${metadata.semester}" to a number. ` +
      `Check ROMAN_MAP/WORD_MAP cover this format, or that the PDF header is legible.`
    );
  }
  if (!session) {
    throw new Error(`Could not normalize session token "${metadata.session}" to a known month code.`);
  }
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    throw new Error(`Could not parse a valid year from "${metadata.year}".`);
  }

  // ── STEP 6: Resolve scheme — prefer the code printed on the PDF
  // itself (which can pin down the exact curriculum scheme, e.g.
  // distinguishing an old-scheme backlog paper from a current one),
  // falling back to the university/program's active scheme when
  // inference isn't possible. Never blocks ingestion.
  const printedSubjectCode = metadata.subject_code ?? null;
  const {
    schemeId,
    schemeName,
    actions: schemeActions,
    resolved: schemeResolved,
    unresolvedReason: schemeUnresolvedReason,
  } = await resolveSchemeForPaper(supabase, universityId, programId, printedSubjectCode);
  bootstrapActions.push(...schemeActions);
  if (!schemeResolved) {
    log(`WARNING: scheme unresolved for printed subject code "${printedSubjectCode ?? "none"}" — ${schemeUnresolvedReason}`);
  }

  // ── STEP 7: Resolve subject — validate BEFORE any auto-create ─
  const codeForLookup = normalizeSubjectCode(printedSubjectCode) ?? normalizeSubjectCode(subject_code);
  const perBranch = await lookupSubjectByCode(
    supabase, branchId, program_code, branch_code, semester, subject_code
  );
  const canonicalName = perBranch.canonicalName;
  let existingSubject: any = perBranch.subject;
  // v2: fall back to the shared (scheme, code) subject taught in other branches.
  // Folder names often glue the scheme year onto the code ("BCHES102-2022"
  // → "BCHES102202"); such a spelling must reuse the catalog subject instead
  // of creating a duplicate subject. Try the exact code, then the shorter
  // catalog-shaped code.
  let resolvedCode = codeForLookup;
  if (!existingSubject && codeForLookup) {
    const candidates = [codeForLookup, ...trimmedCodeCandidates(codeForLookup)];
    for (const cand of candidates) {
      const common = await lookupCommonSubjectByCode(supabase, schemeId, cand);
      if (common) {
        existingSubject = common;
        resolvedCode = cand;
        bootstrapActions.push(
          `Using common subject_id=${common.id} (${common.full_name}) for branch ${branch_code} via code ${cand}`
        );
        log(`Resolved COMMON subject_id=${common.id} (${common.full_name}) by code ${cand}` +
          (cand !== codeForLookup ? ` (canonicalized from "${codeForLookup}")` : ""));
        break;
      }
    }
  }

  if (existingSubject) {
    log(`Resolved subject_id=${existingSubject.id} (${existingSubject.canonical_name} / ${existingSubject.full_name})`);

    const folderIssue = detectSubjectFolderIssue({
      storagePath: fullPath,
      folderSubjectFullName: existingSubject.full_name,
      folderSubjectCode: subject_code,
      folderCanonicalName: existingSubject.canonical_name,
      extractedSubjectName: metadata.subject_name ?? null,
      aliasFullNames: (existingSubject.subject_alias ?? []).map((alias: any) => alias.full_name),
      extractedMetadata: metadata,
    });
    if (folderIssue) {
      return rejectUpload(supabase, folderIssue);
    }
  } else if (!AUTO_BOOTSTRAP_SUBJECTS) {
    throw new Error(
      `No subject with canonical_name='${canonicalName}' under branch_id=${branchId}. ` +
      `Seed this subject before uploading, or set AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  } else {
    log(
      `WARNING: Subject '${canonicalName}' is not seeded yet — bootstrapping after upload ` +
      `(folder/PDF subject match cannot be verified against a configured subject name).`
    );
  }

  let subject = existingSubject;
  if (!subject) {
    // Last guard before creating a subject: never bootstrap from a code that
    // is only an existing catalog code plus a trailing scheme year.
    for (const cand of trimmedCodeCandidates(subject_code)) {
      const clash = await lookupCommonSubjectByCode(supabase, schemeId, cand);
      if (clash) {
        subject = clash;
        bootstrapActions.push(
          `Folder code "${subject_code}" matches catalog code ${cand}; using subject_id=${clash.id} (${clash.full_name})`
        );
        log(`Folder code "${subject_code}" canonicalized to ${cand} — subject_id=${clash.id}`);
        break;
      }
    }
  }
  if (!subject) {
    const { subject: createdSubject, actions: subjectActions } = await createSubjectByCode(
      supabase, universityId, programId, branchId, program_code, branch_code, semester, resolvedCode ?? subject_code, metadata.subject_name
    );
    subject = createdSubject;
    bootstrapActions.push(...subjectActions);
    log(`Bootstrapped subject_id=${subject.id} (${subject.canonical_name} / ${subject.full_name})`);
  }

  await linkSubjectBranch(supabase, subject.id, branchId, existingSubject === perBranch.subject ? "legacy" : "code");

  // v2: "Will appear in" — if this code is in the verified VTU catalog as a
  // common course, link the subject to every branch the catalog lists.
  if (codeForLookup) {
    const vtu = await lookupVtuBranches(supabase, schemeId, codeForLookup);
    if (vtu?.length) {
      for (const b of vtu) await linkSubjectBranch(supabase, subject.id, b.branch_id, "vtu_catalog");
      const where = vtu.map((b) => b.branch_code).join(", ");
      bootstrapActions.push(`VTU catalog ${vtu[0].catalog_code}: will appear in ${where}`);
      log(`VTU catalog ${vtu[0].catalog_code} -> branches [${where}]`);
    }
  }

  // ── STEP 8: Resolve (or auto-bootstrap) subject_alias ─────
  // Captured BEFORE ensureSubjectAlias runs, since a brand-new subject
  // (bootstrapped moments ago in STEP 7) having zero prior aliases is
  // normal and NOT worth flagging — only an established subject seeing
  // its first paper under a *specific* scheme is the "ambiguous linkage"
  // case worth a review flag.
  const hadPriorAliasesForSubject = (subject.subject_alias ?? []).length > 0;
  const preexistingSchemeAlias = (subject.subject_alias ?? []).find(
    (a: any) => a.scheme_id === schemeId || a.scheme?.id === schemeId
  );

  const { alias: activeAlias, actions: aliasActions, wasCreated: aliasWasCreated } = await ensureSubjectAlias(
    supabase, subject, codeForLookup, schemeId, semester, metadata.subject_name ?? subject.full_name, schemeResolved
  );
  bootstrapActions.push(...aliasActions);
  log(`Resolved subject_alias_id=${activeAlias.id} (semester=${activeAlias.semester})`);

  // Non-blocking review flags for the two cases beyond an outright
  // unresolved scheme (see resolveSchemeForPaper): the scheme prefix
  // matched confidently, but confidence in the LINKAGE is still low.
  // Resolved into an actual PaperIssueInput after the paper insert below
  // (needs newPaper.id); mutually exclusive by construction (one path
  // requires a freshly-created alias, the other requires a pre-existing one).
  let linkageAmbiguous = false;
  let conflictExpectedName: string | null = null;
  if (schemeResolved && aliasWasCreated && hadPriorAliasesForSubject) {
    // First paper ever seen for this (subject, scheme) pair on an
    // otherwise-established subject — auto-created a best-guess alias.
    linkageAmbiguous = true;
  } else if (schemeResolved && !aliasWasCreated && preexistingSchemeAlias && metadata.subject_name) {
    // An alias for this exact scheme already existed — check the printed
    // subject name on THIS paper still agrees with it.
    const expectedName = preexistingSchemeAlias.full_name;
    if (expectedName && !subjectNamesMatch(expectedName, metadata.subject_name, printedSubjectCode ?? "")) {
      conflictExpectedName = expectedName;
    }
  }

  // ── STEP 9: Best-effort pricing (never blocks ingestion) ──
  bootstrapActions.push(...(await ensurePricing(supabase, subject.id)));

  const { data: sameAliasFile, error: sameAliasFileErr } = await supabase
    .from("question_paper")
    .select("id, file_name")
    .eq("subject_alias_id", activeAlias.id)
    .eq("file_hash", pdfHash)
    .limit(1)
    .maybeSingle();
  if (sameAliasFileErr) throw new Error("Could not check the PDF fingerprint for duplicates.");
  if (sameAliasFile) return duplicatePdfUploadResponse(supabase, fullPath, sameAliasFile);

  // ── STEP 10: Insert question_paper row ────────────────────
  const { data: urlData } = supabase.storage.from("question-papers").getPublicUrl(fullPath);
  const publicUrl = urlData.publicUrl;

  const { data: newPaper, error: paperErr } = await supabase
    .from("question_paper")
    .insert({
      subject_alias_id: activeAlias.id,
      year,
      session,
      exam_variant: examVariant,
      pdf_url: publicUrl,
      file_name: fileName,
      storage_path: fullPath, // full bucket-relative path — see migration notes
      printed_subject_code: printedSubjectCode,
      file_hash: pdfHash,
      processing_status: "pending",
    })
    .select("id")
    .single();

  if (paperErr) {
    if (paperErr.code === "23505") {
      const { data: existingByHash } = await supabase
        .from("question_paper")
        .select("id, file_name")
        .eq("subject_alias_id", activeAlias.id)
        .eq("file_hash", pdfHash)
        .limit(1)
        .maybeSingle();
      if (existingByHash) return duplicatePdfUploadResponse(supabase, fullPath, existingByHash);
      if (!/subject_alias_id[^a-z]*year[^a-z]*session[^a-z]*exam_variant/i.test(paperErr.message ?? "")) {
        throw new Error("Could not save the paper because another upload conflicted. Retry after checking its configuration.");
      }
      log(`Paper already exists for this subject/year/session/exam_variant — skipping insert.`);

      // Look up the colliding row so the issue can show, side-by-side,
      // whether this was actually the same scheme (real duplicate) or
      // two different printed codes that wrongly landed on the same
      // subject_alias (scheme-resolution bug) — see buildDuplicatePaperIssue.
      const { data: existingPaper } = await supabase
        .from("question_paper")
        .select("id, printed_subject_code, subject_alias:subject_alias_id ( scheme:scheme_id ( name ) )")
        .eq("subject_alias_id", activeAlias.id)
        .eq("year", year)
        .eq("session", session)
        .eq("exam_variant", examVariant)
        .limit(1)
        .maybeSingle();

      const duplicateIssue = buildDuplicatePaperIssue({
        storagePath: fullPath,
        year,
        session,
        examVariant,
        folderSubjectName: subject.full_name,
        folderCanonicalName: subject.canonical_name,
        extractedMetadata: metadata,
        attemptedPrintedSubjectCode: printedSubjectCode,
        attemptedSchemeName: schemeName,
        existingPrintedSubjectCode: existingPaper?.printed_subject_code ?? null,
        existingSchemeName: (existingPaper as any)?.subject_alias?.scheme?.name ?? null,
      });
      // Same exam, different file: keep it as an alternate copy (no webhook on
      // paper-inbox) instead of discarding it, and point the issue at it.
      const alternatePath = await saveDuplicateAlternateCopy(supabase, {
        fullPath,
        bucket,
        bytes: pdfBytes,
        hash: pdfHash,
        existingPaperId: (existingPaper as any)?.id ?? null,
        existingName: fileName,
        folderSubjectCode: subject_code,
        year,
        session,
      });
      if (alternatePath) {
        duplicateIssue.message += " This different file was kept as an alternate copy for review.";
        duplicateIssue.technicalDetail = `${duplicateIssue.technicalDetail ?? ""} Alternate copy: ${alternatePath}.`.trim();
      }
      await recordPaperIssue(supabase, duplicateIssue);
      return finishUpload({
        skipped: true,
        reason: duplicateIssue.message,
        title: duplicateIssue.title,
        issue_code: duplicateIssue.issueCode,
        extracted_metadata: metadata,
        bootstrap_actions: bootstrapActions,
      });
    }
    throw new Error(`question_paper insert failed (${safeText(paperErr.code ?? "database error", 40)}).`);
  }

  log(`Created question_paper id=${newPaper.id}`);

  // Non-blocking: scheme couldn't be confidently confirmed from the
  // printed subject code, so this paper is filed under a best-guess
  // fallback scheme. Flag it for admin review instead of failing the
  // upload — see buildSchemeUnresolvedIssue / admin "Fix scheme".
  if (!schemeResolved) {
    await recordPaperIssue(
      supabase,
      buildSchemeUnresolvedIssue({
        questionPaperId: newPaper.id,
        storagePath: fullPath,
        printedSubjectCode,
        fallbackSchemeName: schemeName ?? "the active scheme",
        folderSubjectName: subject.full_name,
        folderCanonicalName: subject.canonical_name,
        year,
        session,
        extractedMetadata: metadata,
      }),
    );
  } else if (linkageAmbiguous) {
    await recordPaperIssue(
      supabase,
      buildSchemeAliasUnconfirmedIssue({
        questionPaperId: newPaper.id,
        storagePath: fullPath,
        printedSubjectCode,
        schemeName: schemeName ?? "the inferred scheme",
        folderSubjectName: subject.full_name,
        folderCanonicalName: subject.canonical_name,
        year,
        session,
        extractedMetadata: metadata,
      }),
    );
  } else if (conflictExpectedName) {
    await recordPaperIssue(
      supabase,
      buildSchemeConflictIssue({
        questionPaperId: newPaper.id,
        storagePath: fullPath,
        printedSubjectCode,
        schemeName: schemeName ?? "the inferred scheme",
        expectedSubjectName: conflictExpectedName,
        extractedSubjectName: metadata.subject_name,
        folderSubjectName: subject.full_name,
        folderCanonicalName: subject.canonical_name,
        year,
        session,
        extractedMetadata: metadata,
      }),
    );
    // scheme_conflict blocks a safe parse, so don't leave the row stuck in
    // "processing": mark it failed with a clear message so it shows up in
    // the admin Reprocess queue until the scheme link is fixed.
    await supabase
      .from("question_paper")
      .update({
        processing_status: "failed",
        processing_error:
          "Scheme conflict: the printed subject doesn't match the papers on file for this scheme. " +
          "Fix the scheme/subject link, then reprocess.",
      })
      .eq("id", newPaper.id)
      .eq("processing_status", "processing");
    return finishUpload({
      success: false,
      paper_id: newPaper.id,
      rejected: true,
      issue_code: "scheme_conflict",
      reason:
        `The printed subject "${metadata.subject_name}" doesn't match "${conflictExpectedName}" ` +
        `already on file for ${schemeName ?? "this scheme"}. Fix the scheme link, then reprocess.`,
    }, 422);
  }

  // ── STEP 11: Trigger parse-question-paper ─────────────────
  // Passing storage_path explicitly (not just paper_id) so
  // parse-question-paper doesn't have to reconstruct the bucket
  // path itself — that reconstruction is almost certainly the
  // cause of "Download failed: Object not found" seen in
  // production logs after this folder-structure migration.
  const asyncParse = reqHeaderFlag(asyncParseFlag, "x-async-parse");
  if (asyncParse) {
    // Admin batch import: fire and forget, keep the worker alive with waitUntil.
    // parse-question-paper serialises work through a 2-slot queue and
    // answers 503 while busy, so retry a few times here.
    let triggerFailure = "";
    let parseHandledFailure = false;
    const triggerParse = async (): Promise<void> => {
      const maxTriggerAttempts = 4;
      for (let attempt = 1; attempt <= maxTriggerAttempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), PARSE_TRIGGER_TIMEOUT_MS);
        try {
          const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/parse-question-paper`, {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({ paper_id: newPaper.id, storage_path: fullPath, pdf_url: publicUrl }),
          });
          log(`[async] parse-question-paper responded ${r.status} (attempt ${attempt})`);
          const result = await readResponseJson(r);
          if (r.ok) {
            if (result?.success === false) {
              triggerFailure = safeText(result.error ?? "Automatic question extraction could not start.", 1000);
              break;
            }
            return;
          }
          if (!shouldRetryParseTriggerResponse(r.status, result)) {
            triggerFailure = safeText(
              result?.error ?? `Automatic question extraction failed without retry (HTTP ${r.status}).`,
              1000,
            );
            if (result?.retryable === false || r.status === 422 || r.status === 409) {
              parseHandledFailure = true;
            }
            log(`[async] parse-question-paper non-retryable response (${r.status}); stopping retries.`);
            break;
          }
          triggerFailure = safeText(
            result?.error ?? `Automatic question extraction temporarily unavailable (HTTP ${r.status}).`,
            1000,
          );
        } catch (error) {
          triggerFailure = controller.signal.aborted
            ? "Automatic question extraction request timed out. Check processing status before retrying."
            : "Automatic question extraction request or response failed.";
          log(`[async] parse trigger failed (attempt ${attempt}): ${triggerFailure}`);
        } finally {
          clearTimeout(timer);
        }
        if (attempt < maxTriggerAttempts) {
          await new Promise((res) => setTimeout(res, Math.min(10_000 * attempt, 60_000)));
        }
      }
      // If parse-question-paper already transitioned the paper to completed or
      // failed and recorded its specific extraction issue, do not overwrite it
      // with a duplicate generic parse_trigger_failed row.
      const { data: currentPaper } = await supabase
        .from("question_paper")
        .select("processing_status")
        .eq("id", newPaper.id)
        .maybeSingle();
      if (
        currentPaper?.processing_status === "completed" ||
        (parseHandledFailure && currentPaper?.processing_status === "failed")
      ) {
        return;
      }
      await recordPaperIssue(supabase, buildParseTriggerFailedIssue({
        storagePath: fullPath, questionPaperId: newPaper.id, folderSubjectName: subject.full_name,
        folderCanonicalName: subject.canonical_name, year, session,
        technicalDetail: safeText(triggerFailure || "Parse trigger retries exhausted.", 1000),
      }));
      await markUploadPaperFailed(supabase, newPaper.id, triggerFailure || "Automatic question extraction could not start after bounded retries.");
    };
    const parseFetch = triggerParse();
    // deno-lint-ignore no-explicit-any
    const rt: any = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(parseFetch);
    log(`Created question_paper id=${newPaper.id}; parse running in background`);
    return finishUpload({
      success: true,
      async: true,
      file_path: fullPath,
      paper_id: newPaper.id,
      extracted_metadata: metadata,
    });
  }

  let triggerResult: any;
  let triggerFailed = false;
  const triggerController = new AbortController();
  const triggerTimer = setTimeout(() => triggerController.abort(), PARSE_TRIGGER_TIMEOUT_MS);
  try {
    const triggerResp = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/parse-question-paper`,
      {
        method: "POST",
        signal: triggerController.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({ paper_id: newPaper.id, storage_path: fullPath, pdf_url: publicUrl }),
      }
    );
    triggerResult = await readResponseJson(triggerResp);
    triggerFailed = !triggerResp.ok || triggerResult?.success === false;
  } catch (parseErr) {
    triggerResult = {
      success: false,
      error: triggerController.signal.aborted
        ? "Automatic question extraction request timed out. Check processing status before retrying."
        : "Automatic question extraction request or response failed.",
    };
    triggerFailed = true;
  } finally {
    clearTimeout(triggerTimer);
  }
  log(`parse-question-paper triggered — success=${!triggerFailed}, paper_id=${newPaper.id}`);

  // ── Dead-letter marking ────────────────────────────────────
  // The question_paper row is already committed at this point.
  // If the trigger fails, don't leave the row silently stuck at
  // "pending" forever — mark it so it's visible and eligible for retry.
  if (triggerFailed) {
    const { data: currentPaper } = await supabase
      .from("question_paper")
      .select("processing_status")
      .eq("id", newPaper.id)
      .maybeSingle();
    if (currentPaper?.processing_status === "completed") {
      triggerFailed = false;
    } else if (currentPaper?.processing_status !== "failed") {
    const triggerIssue = buildParseTriggerFailedIssue({
      storagePath: fullPath,
      questionPaperId: newPaper.id,
      folderSubjectName: subject.full_name,
      folderCanonicalName: subject.canonical_name,
      year,
      session,
      technicalDetail: safeText(triggerResult?.error ?? "Automatic question extraction could not start.", 1000),
    });
    await recordPaperIssue(supabase, triggerIssue);

    await markUploadPaperFailed(supabase, newPaper.id, safeText(triggerResult?.error ?? triggerIssue.message, 1000));
    }
  }

  if (bootstrapActions.length > 0) {
    log(`Bootstrap actions this run: ${bootstrapActions.length} — review via response.bootstrap_actions`);
  }

  return finishUpload({
    success: !triggerFailed,
    file_path: fullPath,
    paper_id: newPaper.id,
    extracted_metadata: metadata,
    resolved: {
      university_id: universityId,
      program_id: programId,
      branch_id: branchId,
      scheme_id: schemeId,
      scheme_name: schemeName,
      scheme_resolved_from_subject_code: schemeResolved,
      printed_subject_code: printedSubjectCode,
      subject_id: subject.id,
      subject_canonical_name: subject.canonical_name,
      subject_alias_id: activeAlias.id,
      year,
      session,
    },
    bootstrap_actions: bootstrapActions,
    parse_result: triggerResult,
    parse_trigger_failed: triggerFailed,
  });
}

// ============================================================
// Main handler: retry once on error, 5s gap after each paper.
// ============================================================
Deno.serve(async (req) => {
  const denied = requireServiceCaller(req);
  if (denied) return denied;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ success: false, error: "Server configuration is incomplete." }, 500);
  }
  const supabase = createClient(
    supabaseUrl,
    serviceKey,
    { global: { fetch: supabaseFetch } }
  );
  try {
    const header = resolveHeaderModels(await loadAiSettings(supabase));
    GEMINI_MODELS = header.models;
    GEMINI_MODEL = header.models[0];
    console.log(`[ai-settings] header read models (${header.mode}): ${header.models.join(" -> ")}`);
  } catch (err) {
    console.warn(`[ai-settings] header read model default kept: ${(err as Error).message}`);
  }

  let body: any;
  try {
    body = JSON.parse(await readBodyText(req, MAX_JSON_BYTES));
    validateStorageObject(body);
  } catch (error) {
    if (error instanceof UploadValidationError || error instanceof SyntaxError) {
      return jsonResponse({ success: false, error: "Invalid upload request body." }, 400);
    }
    log("FATAL: upload request body could not be read.");
    return jsonResponse({ success: false, error: "Could not read the upload request." }, 400);
  }

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      if (attempt > 1) {
        log(`Retrying paper upload (attempt ${attempt}/${MAX_ATTEMPTS}) after ${PAPER_GAP_MS}ms gap…`);
        await sleep(PAPER_GAP_MS);
      }

      const response = await processPaperUpload(supabase, body, req.headers.get("x-async-parse") === "1");

      // Pace sequential uploads: wait 5s after each paper is handled
      // (success or intentional skip) before returning to the caller.
      log(`Paper handled — waiting ${PAPER_GAP_MS}ms before responding`);
      await sleep(PAPER_GAP_MS);

      return response;
    } catch (err) {
      lastError = err as Error;
      log(`Attempt ${attempt}/${MAX_ATTEMPTS} failed: ${safeText(lastError.message, 1000)}`);
      if (lastError instanceof UploadValidationError) break;
      if (attempt >= MAX_ATTEMPTS) break;
    }
  }

  const msg = safeText(lastError?.message ?? "Upload processing failed.", 1000);
  log(`FATAL after ${MAX_ATTEMPTS} attempts: ${msg}`);

  const fullPath: string | undefined = typeof (body?.record?.name ?? body?.name) === "string"
    ? body.record?.name ?? body.name : undefined;
  if (fullPath) {
    await recordPaperIssue(
      supabase,
      mapUploadErrorToIssue({
        storagePath: fullPath,
        errorMessage: msg,
      }),
    );
  }

  return jsonResponse({
    success: false,
    error: msg,
    attempts: lastError instanceof UploadValidationError ? 1 : MAX_ATTEMPTS,
  }, lastError instanceof UploadValidationError ? 400 : 500);
});

// >>> vtu-normalize (generated, do not edit) >>>
// ============================================================
// VTU header normalizer — ONE source of truth for turning the many
// ways VTU papers/schemes print the same fact into a single value.
// handle-paper-upload/index.ts carries an identical copy (it is
// deployed as a self-contained file). Keep them byte-identical:
// run `node scripts/check-vtu-normalize.mjs` after editing either.
//
// Covered combinations (all tested in that script):
//   Semester: "3", "03", "3rd", "III", "iii", "Third", "thrid",
//     "Sem 3", "Sem-III", "Semester III", "Semester: III", "III SEMESTER",
//     "Vth", "IVth", "First/Second", "I/II", "1st/2nd", "1 & 2",
//     "VII and VIII", "3-4", "Semester - 5", "FIFTH SEM", "V Semester"
//   Code: "BCS402", "bcs402", "BCS 402", "BCS-402", "BCS_402",
//     "1BCS302", "IBCS302"/"lBCS302" (OCR 1 vs I vs l), "BCS306A",
//     "BCS306a", "BCS306 A", "BCS306x" (placeholder), "BME504L",
//     "18CS42", "21CS42", "1BMATDIP310"
//   Scheme: 1B… → 2025, B… → 2022, 2-digit prefix (17,18,21) → 20XX
//   Title: case, "&"/"and", punctuation, extra spaces
// ============================================================

type SemesterValue = number | "combined";

const ROMAN_MAP: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8,
};
const WORD_MAP: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8,
};
// OCR / scan typos seen on VTU headers ("Thrid Semester").
const SEMESTER_TYPO_MAP: Record<string, number> = {
  thrid: 3, tird: 3, therd: 3,
  fivth: 5, fith: 5,
  frst: 1, frist: 1,
  seond: 2, secnd: 2, secound: 2,
  forth: 4, fouth: 4, fouurth: 4,
  sicth: 6, sixt: 6, sixtth: 6,
  sevnth: 7, seveth: 7, severth: 7,
  eigth: 8, eitgh: 8, eiighth: 8,
};

/** One semester token → number. "3", "03", "3rd", "III", "Third", "thrid". */
function parseSemesterToken(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= 1 && raw <= 8 ? raw : null;
  const v = String(raw)
    .trim()
    .toLowerCase()
    .replace(/^0+(?=\d)/, "");
  if (!v) return null;
  if (WORD_MAP[v] !== undefined) return WORD_MAP[v];
  if (ROMAN_MAP[v] !== undefined) return ROMAN_MAP[v];
  if (SEMESTER_TYPO_MAP[v] !== undefined) return SEMESTER_TYPO_MAP[v];
  // "3rd", "2ND", "1st", "4 th", "Vth", "IIIrd"
  const ord = v.replace(/\s+/g, "").match(/^(\d{1,2}|i{1,3}|iv|v|vi{0,3}|viii)(?:st|nd|rd|th|rdth|h|d)$/);
  if (ord) {
    const base = ord[1];
    if (/^\d+$/.test(base)) {
      const n = parseInt(base, 10);
      return n >= 1 && n <= 8 ? n : null;
    }
    return ROMAN_MAP[base] ?? null;
  }
  if (/^\d{1,2}$/.test(v)) {
    const n = parseInt(v, 10);
    return n >= 1 && n <= 8 ? n : null;
  }
  return null;
}

/**
 * Full header semester → 1..8, or "combined" when the header lists two
 * semesters ("First/Second", "1 & 2", "VII and VIII"). Combined headers
 * are ambiguous by nature, so they are flagged rather than guessed; the
 * subject picker shows pairs (1&2, 3&4, 5&6, 7&8) for these.
 */
function parseSemester(raw: string | number | null | undefined): SemesterValue | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().toLowerCase();
  if (!text) return null;

  const direct = parseSemesterToken(text);
  if (direct !== null) return direct;

  // Strip wrapper words: "semester", "sem", "sem.", "sem-", "semester:", "no."
  const cleaned = text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\b(semester|semesters|sem|semester no\.?|no\.?)\b/g, " ")
    .replace(/[^a-z0-9\s&/,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-:,]+|[-:,]+$/g, "")
    .trim();
  if (!cleaned) return null;

  // Split on "&", "/", "-", ",", " and ", " to "
  const parts = cleaned
    .split(/\s*(?:&|,|\/| to | and )\s*|\s*-\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const nums = parts.map(parseSemesterToken);
    if (nums.every((n) => n !== null) && new Set(nums).size > 1) return "combined";
  }

  const whole = parseSemesterToken(cleaned);
  if (whole !== null) return whole;

  const first = parseSemesterToken(cleaned.split(/\s+/)[0]);
  if (first !== null) return first;

  const after = cleaned.match(/(?:semester|sem)\s*[^a-z0-9]*\s*([a-z0-9]+)/);
  if (after) return parseSemesterToken(after[1]);

  return null;
}

// ------------------------------------------------------------
// Subject code normalization
// ------------------------------------------------------------

/**
 * Canonical printed form: uppercase, no spaces/punctuation, OCR fixes
 * (leading I/l → 1 in "1B…" codes), trailing placeholder "x" upper-cased.
 * "bcs 402" → "BCS402", "IBCS302" → "1BCS302", "BCS306x" → "BCS306X".
 */
function normalizeSubjectCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let c = String(raw).replace(/\([^)]*\)/g, " ").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!c) return null;
  // OCR: "IBCS302" / "lBCS302" / "IBMATCS101" → "1B…"
  if (/^[IL]B[A-Z]/.test(c)) c = "1" + c.slice(1);
  // Placeholder "x" → "X" (already upper) — kept as-is for catalog matching.
  if (c.length < 4 || c.length > 16) return null;
  return c;
}

/**
 * All stored spellings a printed code may correspond to. Lookups should
 * try each variant in order (most specific first).
 *   BCS402   → [BCS402]
 *   1BCS302  → [1BCS302]            (2025 codes keep the 1)
 *   BCS306X  → [BCS306X, BCS306]    (placeholder family)
 *   BME504L  → [BME504L, BME504]    (lab suffix)
 *   BCS 402  → [BCS402]
 */
function codeVariants(raw: string | null | undefined): string[] {
  const c = normalizeSubjectCode(raw);
  if (!c) return [];
  const out = [c];
  if (c.endsWith("X") && c.length > 5) out.push(c.slice(0, -1));
  if (/[A-Z]L?$/.test(c) && c.length > 5 && /\d/.test(c.slice(-2, -1)) && c.endsWith("L")) {
    out.push(c.slice(0, -1));
  }
  return [...new Set(out)];
}

/**
 * Base family of a code: prefix letters + 3 digits, ignoring the option
 * letter/lab suffix. "BCS306A" → "BCS306", "BCSL305" → "BCSL305",
 * "BME504L" → "BME504". Used as a last-resort fallback for the catalog
 * (e.g. a paper printed "BCS306" when the scheme lists BCS306A..D).
 */
function codeFamily(raw: string | null | undefined): string | null {
  const c = normalizeSubjectCode(raw);
  if (!c) return null;
  const m = c.match(/^([1-8]?B[A-Z]{2,3}L?\d{3})/);
  return m ? m[1] : c;
}

/**
 * Scheme year from a printed subject code:
 *   1B… → 2025 scheme; B… (not 1B) → 2022 scheme;
 *   "17…", "18…", "21…" → 2017 / 2018 / 2021 scheme (older codes).
 */
function inferSchemeYearFromSubjectCode(raw: string | null | undefined): number | null {
  const code = normalizeSubjectCode(raw);
  if (!code) return null;
  if (code.startsWith("1B")) return 2025;
  if (code.startsWith("B")) return 2022;
  const m = code.match(/^(\d{2})/);
  if (m) {
    const two = parseInt(m[1], 10);
    if (two >= 10 && two <= 29) return 2000 + two;
  }
  return null;
}

// ------------------------------------------------------------
// Title normalization (for matching the printed name against aliases)
// ------------------------------------------------------------
const TITLE_STOP = new Set(["the", "of", "for", "and", "a", "an", "in", "on"]);

function normalizeTitle(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !TITLE_STOP.has(w))
    .join(" ");
}

/**
 * Header semester → 1..8 for storage. Combined headers ("First/Second")
 * cannot identify one semester from the text alone, so they return the
 * lower one and `wasCombinedSemester` tells the caller to double-check.
 */
function parseSemesterNumber(raw: string | number | null | undefined): number | null {
  const v = parseSemester(raw);
  if (v !== "combined") return v;
  const text = String(raw).toLowerCase().replace(/\b(sem|semester)\b\.?/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
  for (const t of text) {
    const n = parseSemesterToken(t);
    if (n !== null) return n;
  }
  return null;
}

function wasCombinedSemester(raw: string | number | null | undefined): boolean {
  return parseSemester(raw) === "combined";
}

/**
 * Folder/zip names often glue the scheme year onto the code, e.g.
 * "BCHES102-2022" → "BCHES102202". Such a code must never create a new
 * subject when the real catalog code (BCHES102) already exists. Returns
 * the shorter, catalog-shaped codes to try, longest first.
 */
function trimmedCodeCandidates(raw: string | null | undefined): string[] {
  const c = normalizeSubjectCode(raw);
  if (!c) return [];
  const out: string[] = [];
  for (const n of [2, 3, 4]) {
    if (c.length - n < 6) continue;
    const t = c.slice(0, c.length - n);
    if (/^1?B[A-Z]{2,6}\d{3}[A-Z]?$/.test(t)) out.push(t);
  }
  return out;
}
// <<< vtu-normalize <<<
