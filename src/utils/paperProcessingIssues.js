export const PAPER_ISSUE_STAGE_LABELS = {
  upload: "Upload",
  extraction: "Question extraction",
};

export const PAPER_ISSUE_OUTCOME_LABELS = {
  rejected: "Rejected",
  failed: "Failed",
  skipped: "Skipped",
  completed: "Successful",
  pending: "Pending",
  processing: "Processing",
  flagged: "Needs review",
};

export const PAPER_ISSUE_CODE_LABELS = {
  subject_mismatch: "Wrong subject folder",
  header_unreadable: "Header not readable",
  invalid_storage_path: "Invalid folder path",
  duplicate_paper: "Duplicate paper",
  duplicate_alternate_saved: "Alternate copy saved (possible duplicate)",
  subject_not_configured: "Subject not set up",
  upload_failed: "Upload failed",
  parse_trigger_failed: "Processing did not start",
  duplicate_pdf: "Duplicate PDF",
  pdf_download_failed: "PDF not found",
  extraction_failed: "Extraction failed",
  page_extraction_blocked: "Some pages missing questions",
  question_numbers_missing: "Some questions missing",
  low_quality_extraction: "Cheap-model wording",
  scheme_unresolved: "Scheme could not be confirmed",
  scheme_alias_unconfirmed: "First paper under this scheme",
  scheme_conflict: "Subject name doesn't match scheme",
  processing_completed: "Successfully processed",
  processing_pending: "Waiting to process",
  processing_in_progress: "Processing in progress",
};

export const PAPER_ISSUE_RESOLUTION_OPTIONS = [
  { value: "open", label: "Needs action" },
  { value: "resolved", label: "Reviewed" },
];

export const SEMESTER_FILTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
  value: String(n),
  label: `Sem ${n}`,
}));

// Semester of a paper, from the stored folder canonical name
// (BE-COMMON-SEM1-1BCS101), the storage path (1th_SEM / 3rd_SEM) or the
// semester Gemini read off the header.
export function paperRowSemester(row) {
  const sources = [row?.folderCanonicalName, row?.storagePath];
  for (const text of sources) {
    if (!text) continue;
    const m = String(text).match(/-SEM(\d)-|\/(\d)(?:st|nd|rd|th)_SEM\//i);
    if (m) return Number(m[1] ?? m[2]);
  }
  const meta = Number(row?.extractedMetadata?.semester);
  return Number.isInteger(meta) && meta >= 1 && meta <= 8 ? meta : null;
}

export const PAPER_ISSUE_STAGE_FILTER_OPTIONS = [
  { value: "upload", label: PAPER_ISSUE_STAGE_LABELS.upload },
  { value: "extraction", label: PAPER_ISSUE_STAGE_LABELS.extraction },
];

const PAPER_ISSUE_OUTCOME_FILTER_OPTIONS = [
  { value: "completed", label: PAPER_ISSUE_OUTCOME_LABELS.completed },
  { value: "pending", label: PAPER_ISSUE_OUTCOME_LABELS.pending },
  { value: "processing", label: PAPER_ISSUE_OUTCOME_LABELS.processing },
  { value: "flagged", label: PAPER_ISSUE_OUTCOME_LABELS.flagged },
  { value: "rejected", label: PAPER_ISSUE_OUTCOME_LABELS.rejected },
  { value: "failed", label: PAPER_ISSUE_OUTCOME_LABELS.failed },
  { value: "skipped", label: PAPER_ISSUE_OUTCOME_LABELS.skipped },
];

const PAPER_PROCESSING_OUTCOMES_BY_STAGE = {
  upload: ["completed", "rejected", "failed", "skipped", "flagged"],
  extraction: ["completed", "pending", "processing", "failed", "skipped", "flagged"],
};

export function paperProcessingOutcomeFilterOptions(selectedStages = []) {
  if (!Array.isArray(selectedStages) || selectedStages.length === 0) {
    return PAPER_ISSUE_OUTCOME_FILTER_OPTIONS;
  }

  const allowed = new Set();
  for (const stage of selectedStages) {
    for (const outcome of PAPER_PROCESSING_OUTCOMES_BY_STAGE[stage] ?? []) {
      allowed.add(outcome);
    }
  }

  return PAPER_ISSUE_OUTCOME_FILTER_OPTIONS.filter((option) => allowed.has(option.value));
}

// Issue codes that all resolve the same way — pick/confirm a scheme via
// the admin "Fix scheme" action (admin_fix_question_paper_scheme RPC).
// See handle-paper-upload's resolveSchemeForPaper/ensureSubjectAlias.
export const SCHEME_REVIEW_ISSUE_CODES = new Set([
  "scheme_unresolved",
  "scheme_alias_unconfirmed",
  "scheme_conflict",
]);

export function paperIssueMetadataSummary(metadata) {
  if (!metadata || typeof metadata !== "object") return "—";
  const parts = [
    metadata.subject_name ? `Subject: ${metadata.subject_name}` : null,
    metadata.year ? `Year: ${metadata.year}` : null,
    metadata.session ? `Session: ${metadata.session}` : null,
    metadata.semester ? `Semester: ${metadata.semester}` : null,
    metadata.exam_variant ? `Variant: ${metadata.exam_variant}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" • ") : "—";
}

function basePaperRowFields(paper) {
  const subject = paper.subject_alias?.subject;
  const scheme = paper.subject_alias?.scheme;
  return {
    questionPaperId: paper.id,
    storagePath: paper.storage_path ?? paper.file_name ?? "—",
    fileName: paper.file_name ?? "—",
    extractedMetadata: null,
    folderSubjectCode: null,
    folderSubjectName: subject?.full_name ?? paper.subject_alias?.full_name ?? null,
    folderCanonicalName: subject?.canonical_name ?? null,
    subjectId: subject?.id ?? null,
    schemeId: scheme?.id ?? null,
    schemeName: scheme?.name ?? null,
    year: paper.year ?? null,
    session: paper.session ?? null,
    examVariant: paper.exam_variant ?? null,
    totalQuestions: paper.total_questions ?? null,
    processingStatus: paper.processing_status ?? null,
    resolvedAt: null,
    createdAt: paper.updated_at ?? paper.created_at,
    isLegacy: false,
  };
}

function normalizePaperIssueRow(row) {
  return {
    id: row.id,
    questionPaperId: row.question_paper_id ?? null,
    storagePath: row.storage_path,
    fileName: row.file_name ?? "—",
    stage: row.stage,
    outcome: row.outcome,
    issueCode: row.issue_code,
    title: row.title,
    message: row.message,
    technicalDetail: row.technical_detail ?? null,
    extractedMetadata: row.extracted_metadata ?? null,
    folderSubjectCode: row.folder_subject_code ?? null,
    folderSubjectName: row.folder_subject_name ?? null,
    folderCanonicalName: row.folder_canonical_name ?? null,
    subjectId: null,
    // Issue-only rows (no linked question_paper yet, e.g. an upload-stage
    // failure) have no resolved scheme — they simply won't match a
    // Scheme filter, same as they don't match a Subject filter today.
    schemeId: null,
    schemeName: null,
    year: row.year ?? null,
    session: row.session ?? null,
    // paper_processing_issue has no exam_variant column — the
    // duplicate_paper message already spells out "(make-up)" etc.
    // inline (see buildDuplicatePaperIssue) for issue-only rows.
    examVariant: null,
    totalQuestions: null,
    processingStatus: null,
    resolvedAt: row.resolved_at ?? null,
    createdAt: row.created_at,
    isLegacy: false,
  };
}

function normalizeLegacyFailedPaperRow(paper) {
  const technicalDetail = paper.processing_error ?? "Question extraction failed.";
  const lower = technicalDetail.toLowerCase();
  let issueCode = "extraction_failed";
  let title = "Question extraction failed";
  let outcome = "failed";

  if (lower.includes("duplicate pdf detected")) {
    issueCode = "duplicate_pdf";
    title = PAPER_ISSUE_CODE_LABELS.duplicate_pdf;
    outcome = "skipped";
  } else if (lower.includes("parse-question-paper trigger failed")) {
    issueCode = "parse_trigger_failed";
    title = PAPER_ISSUE_CODE_LABELS.parse_trigger_failed;
  } else if (lower.includes("download failed") || lower.includes("object not found")) {
    issueCode = "pdf_download_failed";
    title = PAPER_ISSUE_CODE_LABELS.pdf_download_failed;
  }

  return {
    id: `legacy-${paper.id}`,
    ...basePaperRowFields(paper),
    stage: "extraction",
    outcome,
    issueCode,
    title,
    message: technicalDetail,
    technicalDetail,
    isLegacy: true,
  };
}

function normalizeQuestionPaperRow(paper) {
  const status = paper.processing_status;
  const base = basePaperRowFields(paper);
  const questionCount = paper.total_questions ?? 0;

  if (status === "completed") {
    return {
      id: `paper-${paper.id}`,
      ...base,
      stage: "extraction",
      outcome: "completed",
      issueCode: "processing_completed",
      title: "Successfully processed",
      message: `${questionCount} question${questionCount === 1 ? "" : "s"} extracted and saved to the database.`,
      technicalDetail: null,
    };
  }

  if (status === "processing") {
    return {
      id: `paper-${paper.id}`,
      ...base,
      stage: "extraction",
      outcome: "processing",
      issueCode: "processing_in_progress",
      title: "Processing in progress",
      message: "Question extraction is currently running for this paper.",
      technicalDetail: null,
    };
  }

  return {
    id: `paper-${paper.id}`,
    ...base,
    stage: "extraction",
    outcome: "pending",
    issueCode: "processing_pending",
    title: "Waiting to process",
    message: "The paper was uploaded and is queued for question extraction.",
    technicalDetail: null,
  };
}

// Stable grouping key for "one row per uploaded file" — storage_path is
// the one identifier present on every event across a paper's whole
// lifecycle (pre-paper upload issues, the question_paper row itself, and
// post-paper extraction issues all carry the same path), so it's used in
// preference to question_paper_id (which pre-paper issues don't have yet).
function paperGroupKey({ storagePath, questionPaperId, id }) {
  if (storagePath && storagePath !== "—") return `path:${storagePath}`;
  if (questionPaperId) return `paper:${questionPaperId}`;
  return `row:${id}`;
}

// An issue counts as something an admin still needs to act on if it's
// unresolved and its outcome means the pipeline didn't just cleanly
// finish (flagged = needs review, failed/rejected = needs a retry or a
// decision). "skipped" (e.g. duplicate_pdf) is informational only — the
// original paper is already there, nothing to action.
function isActionableIssue(issue) {
  return !issue.resolvedAt && (issue.outcome === "flagged" || issue.outcome === "failed" || issue.outcome === "rejected");
}

function isTrackedIssueRow(issue) {
  return typeof issue?.id === "string" && !issue.id.startsWith("legacy-");
}

export function paperRowIsProcessing(row) {
  return row?.processingStatus === "processing" || row?.processingStatus === "pending";
}

function dedupeActionableByIssueCode(issues) {
  const byCode = new Map();
  for (const issue of issues) {
    const existing = byCode.get(issue.issueCode);
    if (!existing || new Date(issue.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
      byCode.set(issue.issueCode, issue);
    }
  }
  return [...byCode.values()].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

// Collapses the raw question_paper rows + paper_processing_issue rows
// into exactly one display row per uploaded file, instead of a separate
// row for every event that ever happened to it (upload success,
// extraction status, each flagged/failed issue, ...). The row shown
// reflects whatever the admin most needs to see right now — an
// outstanding issue if there is one, otherwise the paper's current
// status — while `actionableIssues` carries every unresolved issue (there
// can legitimately be more than one, e.g. an unconfirmed scheme AND a
// blocked page on the same paper) so all of the relevant action buttons
// still render, and `history` keeps the full past-event list for the
// hover detail popover.
export function buildAdminPaperRows(paperRows, issueRows) {
  const groups = new Map();

  function group(key) {
    let entry = groups.get(key);
    if (!entry) {
      entry = { paper: null, paperStatusRow: null, issues: [] };
      groups.set(key, entry);
    }
    return entry;
  }

  for (const rawIssue of issueRows ?? []) {
    const issue = normalizePaperIssueRow(rawIssue);
    group(paperGroupKey(issue)).issues.push(issue);
  }

  for (const paper of paperRows ?? []) {
    const statusRow =
      paper.processing_status === "failed" ? normalizeLegacyFailedPaperRow(paper) : normalizeQuestionPaperRow(paper);
    const entry = group(paperGroupKey(statusRow));
    entry.paper = paper;
    entry.paperStatusRow = statusRow;
  }

  const rows = [];
  for (const entry of groups.values()) {
    let { paper, paperStatusRow, issues } = entry;

    // When a paper is deleted, extraction-stage issue rows used to
    // survive with question_paper_id cleared (old FK was ON DELETE SET
    // NULL). With no question_paper row in the merge set, those are
    // ghost entries — hide the whole group unless it still has upload-
    // stage events (duplicate_paper, upload_failed, …) that never
    // created a question_paper row and are still meaningful on their own.
    if (!paper) {
      issues = issues.filter((issue) => issue.stage === "upload");
      if (issues.length === 0) continue;
      paperStatusRow = null;
    }

    const processingStatus = paper?.processing_status ?? null;
    const isProcessing = processingStatus === "processing" || processingStatus === "pending";
    const isCompleted = processingStatus === "completed";

    // Once extraction has started or finished, old upload-stage rejections
    // (header unreadable, upload_failed, …) are no longer the current state.
    if (paper && (isCompleted || isProcessing)) {
      issues = issues.filter((issue) => !(issue.stage === "upload" && !issue.resolvedAt));
    }

    // A legacy failed-paper status row (no matching tracked issue row)
    // doubles as its own actionable "failed" item so Retry still shows;
    // once a tracked issue row exists for the same paper, defer to that
    // instead so there's only ever one retry button.
    const trackedByIssue = paper ? issues.some((issue) => issue.questionPaperId === paper.id) : false;
    const legacyActionable = paperStatusRow && paperStatusRow.outcome === "failed" && !trackedByIssue ? [paperStatusRow] : [];

    let actionableIssues = dedupeActionableByIssueCode([...issues.filter(isActionableIssue), ...legacyActionable]);
    const trackedIssueId = actionableIssues.find(isTrackedIssueRow)?.id ?? null;

    if (isProcessing) {
      actionableIssues = [];
    }

    const history = [...issues].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    let primary;
    let titleOverride = null;
    if (isProcessing && paperStatusRow) {
      primary = paperStatusRow;
    } else if (actionableIssues.length > 0) {
      primary = actionableIssues[0];
      if (actionableIssues.length > 1) {
        titleOverride = `${actionableIssues.length} issues need attention`;
      }
    } else if (paperStatusRow) {
      primary = paperStatusRow;
    } else {
      primary = history[0];
    }
    if (!primary) continue;

    const base = paper ? { ...paperStatusRow } : { ...primary };

    rows.push({
      ...base,
      id: paperGroupKey(primary),
      questionPaperId: paper?.id ?? primary.questionPaperId ?? null,
      createdAt: paper?.created_at ?? primary.createdAt,
      stage: primary.stage,
      outcome: primary.outcome,
      issueCode: primary.issueCode,
      title: titleOverride ?? primary.title,
      message: primary.message,
      technicalDetail: primary.technicalDetail,
      resolvedAt: primary.resolvedAt,
      isLegacy: primary.isLegacy,
      actionableIssues,
      trackedIssueId,
      history,
      // Broaden search recall to past (now-resolved/superseded) issues too,
      // since the visible row only shows the current primary one.
      searchText: [primary.message, primary.technicalDetail, ...history.map((h) => `${h.title} ${h.message}`)]
        .filter(Boolean)
        .join(" "),
    });
  }

  return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function paperProcessingRowMatchesFilters(row, { stages, outcomes, semesters, resolution } = {}) {
  const stageFilter = Array.isArray(stages) && stages.length > 0 ? stages : null;
  const outcomeFilter = Array.isArray(outcomes) && outcomes.length > 0 ? outcomes : null;
  const semesterFilter = Array.isArray(semesters) && semesters.length > 0 ? new Set(semesters.map(String)) : null;
  const resolutionFilter = Array.isArray(resolution) && resolution.length > 0 ? new Set(resolution) : null;
  if (!stageFilter && !outcomeFilter && !semesterFilter && !resolutionFilter) return true;
  const stageOk = !stageFilter || stageFilter.includes(row.stage);
  const outcomeOk = !outcomeFilter || outcomeFilter.includes(row.outcome);
  const semesterOk = !semesterFilter || semesterFilter.has(String(paperRowSemester(row)));
  // "Needs action" = an open flagged/failed/rejected issue on the row;
  // "Reviewed" = it had such an issue but an admin resolved it.
  const needsAction = (row.actionableIssues ?? []).length > 0;
  const reviewed = !needsAction && (row.history ?? []).some((event) => event.resolvedAt);
  const resolutionOk = !resolutionFilter || (resolutionFilter.has("open") && needsAction) || (resolutionFilter.has("resolved") && reviewed);
  return stageOk && outcomeOk && semesterOk && resolutionOk;
}

export function paperProcessingRowMatchesSubject(row, subjectIds, subjectCanonicalNames = null) {
  if (!Array.isArray(subjectIds) || subjectIds.length === 0) return true;
  if (row.subjectId && subjectIds.includes(row.subjectId)) return true;
  if (row.folderCanonicalName && subjectCanonicalNames?.has(row.folderCanonicalName)) return true;
  return false;
}

export function paperProcessingRowMatchesScheme(row, schemeIds) {
  if (!Array.isArray(schemeIds) || schemeIds.length === 0) return true;
  return Boolean(row.schemeId && schemeIds.includes(row.schemeId));
}

export function paperProcessingRowMatchesDateRange(row, dateFrom, dateTo) {
  if (!row.createdAt) return !dateFrom && !dateTo;
  const when = new Date(row.createdAt).getTime();
  if (dateFrom && when < new Date(dateFrom).getTime()) return false;
  if (dateTo && when > new Date(dateTo).getTime()) return false;
  return true;
}

// ── Reprocess queue ─────────────────────────────────────────────
// Papers that stopped before finishing (failed, or left pending/
// processing with no progress for a while) and can be sent through
// question extraction again from the admin "Reprocess queue" page.

export const REPROCESS_REASON_OPTIONS = [
  { value: "missing_questions", label: "Questions missing" },
  { value: "low_quality", label: "Cheap-model wording" },
  { value: "timeout", label: "Took too long" },
  { value: "stuck", label: "Stopped midway" },
  { value: "subject_missing", label: "Subject missing" },
  { value: "failed", label: "Extraction failed" },
];

export const REPROCESS_REASON_LABELS = Object.fromEntries(
  REPROCESS_REASON_OPTIONS.map((option) => [option.value, option.label]),
);

/** A paper counts as "not progressing" once it has sat pending/processing this long. */
export const REPROCESS_STALE_MINUTES = 15;

export function classifyReprocessReason({ processingStatus, processingError, totalQuestions, issueCodes } = {}) {
  if (Array.isArray(issueCodes) && issueCodes.includes("low_quality_extraction")) return "low_quality";
  const text = String(processingError ?? "").toLowerCase();
  if (/wall[- ]?clock|timeout|timed out|idle_timeout|resource|stopped before finishing|took too long/.test(text)) {
    return "timeout";
  }
  if (/no subject|not configured|canonical_name|seed this subject/.test(text)) return "subject_missing";
  if (/requeued|staging requeue/.test(text)) return "stuck";
  if (processingStatus === "pending" || processingStatus === "processing") return "stuck";
  if (totalQuestions === 0 && /partial/.test(text)) return "failed";
  // Completed paper flagged by the extractor (missing numbers/sub-parts or a blocked page).
  if (processingStatus === "completed") return "missing_questions";
  return "failed";
}

// ── Per-paper AI cost ───────────────────────────────────────────
// aiCost comes from loadPaperCosts() in the admin endpoints: the summed
// Gemini spend (USD) for every extraction run of this paper.
export const USD_TO_INR = 88;
export function formatPaperCost(aiCost) {
  if (!aiCost || !aiCost.usd) return "—";
  const usd = aiCost.usd < 0.01 ? aiCost.usd.toFixed(4) : aiCost.usd.toFixed(2);
  const inr = (aiCost.usd * USD_TO_INR).toFixed(usd.endsWith("0000") || aiCost.usd < 0.01 ? 2 : 1);
  return `$${usd} (₹${inr})`;
}
export function paperCostTitle(aiCost) {
  if (!aiCost) return "No AI cost recorded yet for this paper";
  const models = [...(aiCost.models ?? [])].join(", ") || "unknown model";
  const runs = aiCost.runs > 1 ? ` across ${aiCost.runs} runs` : "";
  return `${models}: ${aiCost.inputTokens.toLocaleString()} input / ${aiCost.outputTokens.toLocaleString()} output tokens (incl. thinking)${runs}`;
}
