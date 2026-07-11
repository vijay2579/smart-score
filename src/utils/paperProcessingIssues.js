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
  subject_not_configured: "Subject not set up",
  upload_failed: "Upload failed",
  parse_trigger_failed: "Processing did not start",
  duplicate_pdf: "Duplicate PDF",
  pdf_download_failed: "PDF not found",
  extraction_failed: "Extraction failed",
  page_extraction_blocked: "Some pages missing questions",
  scheme_unresolved: "Scheme could not be confirmed",
  scheme_alias_unconfirmed: "First paper under this scheme",
  scheme_conflict: "Subject name doesn't match scheme",
  processing_completed: "Successfully processed",
  processing_pending: "Waiting to process",
  processing_in_progress: "Processing in progress",
  upload_completed: "Upload successful",
};

export const PAPER_ISSUE_STAGE_FILTER_OPTIONS = [
  { value: "upload", label: PAPER_ISSUE_STAGE_LABELS.upload },
  { value: "extraction", label: PAPER_ISSUE_STAGE_LABELS.extraction },
];

export const PAPER_ISSUE_OUTCOME_FILTER_OPTIONS = [
  { value: "completed", label: PAPER_ISSUE_OUTCOME_LABELS.completed },
  { value: "pending", label: PAPER_ISSUE_OUTCOME_LABELS.pending },
  { value: "processing", label: PAPER_ISSUE_OUTCOME_LABELS.processing },
  { value: "flagged", label: PAPER_ISSUE_OUTCOME_LABELS.flagged },
  { value: "rejected", label: PAPER_ISSUE_OUTCOME_LABELS.rejected },
  { value: "failed", label: PAPER_ISSUE_OUTCOME_LABELS.failed },
  { value: "skipped", label: PAPER_ISSUE_OUTCOME_LABELS.skipped },
];

export const PAPER_PROCESSING_OUTCOMES_BY_STAGE = {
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

export const PAPER_ISSUE_STAGE_OPTIONS = [
  { value: "all", label: "All stages" },
  ...PAPER_ISSUE_STAGE_FILTER_OPTIONS,
];

export const PAPER_ISSUE_OUTCOME_OPTIONS = [
  { value: "all", label: "All outcomes" },
  ...PAPER_ISSUE_OUTCOME_FILTER_OPTIONS,
];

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
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" • ") : "—";
}

function basePaperRowFields(paper) {
  const subject = paper.subject_alias?.subject;
  return {
    questionPaperId: paper.id,
    storagePath: paper.storage_path ?? paper.file_name ?? "—",
    fileName: paper.file_name ?? "—",
    extractedMetadata: null,
    folderSubjectCode: null,
    folderSubjectName: subject?.full_name ?? paper.subject_alias?.full_name ?? null,
    folderCanonicalName: subject?.canonical_name ?? null,
    subjectId: subject?.id ?? null,
    year: paper.year ?? null,
    session: paper.session ?? null,
    totalQuestions: paper.total_questions ?? null,
    processingStatus: paper.processing_status ?? null,
    resolvedAt: null,
    createdAt: paper.updated_at ?? paper.created_at,
    isLegacy: false,
  };
}

export function normalizePaperIssueRow(row) {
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
    year: row.year ?? null,
    session: row.session ?? null,
    totalQuestions: null,
    processingStatus: null,
    resolvedAt: row.resolved_at ?? null,
    createdAt: row.created_at,
    isLegacy: false,
  };
}

export function normalizeLegacyFailedPaperRow(paper) {
  const subject = paper.subject_alias?.subject;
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

export function normalizeUploadSuccessRow(paper) {
  const base = basePaperRowFields(paper);
  return {
    id: `upload-${paper.id}`,
    ...base,
    createdAt: paper.created_at ?? base.createdAt,
    stage: "upload",
    outcome: "completed",
    issueCode: "upload_completed",
    title: "Upload successful",
    message:
      "PDF accepted, metadata validated, and saved. Question extraction may still be pending or in progress.",
    technicalDetail: null,
  };
}

export function normalizeQuestionPaperRow(paper) {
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

export function paperProcessingRowMatchesFilters(row, { stages, outcomes } = {}) {
  const stageFilter = Array.isArray(stages) && stages.length > 0 ? stages : null;
  const outcomeFilter = Array.isArray(outcomes) && outcomes.length > 0 ? outcomes : null;
  if (!stageFilter && !outcomeFilter) return true;
  const stageOk = !stageFilter || stageFilter.includes(row.stage);
  const outcomeOk = !outcomeFilter || outcomeFilter.includes(row.outcome);
  return stageOk && outcomeOk;
}

export function paperProcessingRowMatchesSubject(row, subjectIds, subjectCanonicalNames = null) {
  if (!Array.isArray(subjectIds) || subjectIds.length === 0) return true;
  if (row.subjectId && subjectIds.includes(row.subjectId)) return true;
  if (row.folderCanonicalName && subjectCanonicalNames?.has(row.folderCanonicalName)) return true;
  return false;
}

export function paperProcessingRowMatchesDateRange(row, dateFrom, dateTo) {
  if (!row.createdAt) return !dateFrom && !dateTo;
  const when = new Date(row.createdAt).getTime();
  if (dateFrom && when < new Date(dateFrom).getTime()) return false;
  if (dateTo && when > new Date(dateTo).getTime()) return false;
  return true;
}
