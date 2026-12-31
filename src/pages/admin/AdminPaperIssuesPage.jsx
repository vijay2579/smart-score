import { useEffect, useMemo, useState } from "react";
import SchemeChips from "../../components/core/SchemeChips";
import AdminPagination from "../../components/admin/AdminPagination";
import { AdminDateFilter, AdminFilterChip } from "../../components/admin/adminListUi";
import AdminSearchInput, { ADMIN_PAGE_SIZE, useAdminPageReset } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import ConfirmDialog from "../../components/core/ConfirmDialog";
import HoverPopover from "../../components/core/HoverPopover";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import PdfViewerModal from "../../components/core/PdfViewerModal";
import {
  useDeleteQuestionPaperMutation,
  useDeleteSubjectMutation,
  useFixQuestionPaperSchemeMutation,
  useGetAdminPaperIssuesQuery,
  useGetAdminSchemeOptionsQuery,
  useGetAdminSubjectOptionsQuery,
  useResetPaperForReprocessMutation,
  useResolvePaperIssueMutation,
  useRetryPaperProcessingMutation,
} from "../../store/contentApi";
import {
  PAPER_ISSUE_CODE_LABELS,
  PAPER_ISSUE_OUTCOME_LABELS,
  PAPER_ISSUE_RESOLUTION_OPTIONS,
  PAPER_ISSUE_STAGE_FILTER_OPTIONS,
  PAPER_ISSUE_STAGE_LABELS,
  paperIssueMetadataSummary,
  paperProcessingOutcomeFilterOptions,
  paperRowIsProcessing,
  paperRowSemester,
  SCHEME_REVIEW_ISSUE_CODES,
  SEMESTER_FILTER_OPTIONS,
  formatPaperCost,
  paperCostTitle,
} from "../../utils/paperProcessingIssues";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";
import { formatDate, formatDateTimeOrDash } from "../../utils/date";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import { examVariantLabelDetailed } from "../../utils/examVariant";
import { subjectPaymentLabel } from "../../utils/subjectDisplay";

const OUTCOME_BADGE_VARIANTS = {
  completed: BADGE_VARIANTS.green,
  pending: BADGE_VARIANTS.amber,
  processing: BADGE_VARIANTS.blue,
  rejected: BADGE_VARIANTS.amber,
  failed: BADGE_VARIANTS.red,
  skipped: BADGE_VARIANTS.neutral,
  flagged: BADGE_VARIANTS.amber,
};

function schemeOptionLabel(scheme) {
  const university = scheme.university?.short_name;
  const program = scheme.program?.code;
  const prefix = [university, program].filter(Boolean).join(" ");
  const yearRange = scheme.year_end ? `${scheme.year_start}–${scheme.year_end}` : `${scheme.year_start}+`;
  return `${prefix ? `${prefix} — ` : ""}${scheme.name} (${yearRange})`;
}

function FixSchemeAction({ row }) {
  const [open, setOpen] = useState(false);
  const [schemeId, setSchemeId] = useState("");
  const { data: schemes = [], isLoading: schemesLoading } = useGetAdminSchemeOptionsQuery(undefined, { skip: !open });
  const [fixScheme, { isLoading: isSaving, error: saveError }] = useFixQuestionPaperSchemeMutation();

  if (!SCHEME_REVIEW_ISSUE_CODES.has(row.issueCode) || !row.questionPaperId) return null;

  if (row.resolvedAt) {
    return <p className="text-xs font-medium text-green-700">Scheme fixed on {formatDate(row.resolvedAt)}</p>;
  }

  if (!open) {
    return (
      <AppButton variant="outline" size="xs" onClick={() => setOpen(true)}>
        Fix scheme
      </AppButton>
    );
  }

  async function handleApply() {
    if (!schemeId) return;
    const result = await fixScheme({ questionPaperId: row.questionPaperId, schemeId });
    if (!result.error) setOpen(false);
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <select
        value={schemeId}
        onChange={(e) => setSchemeId(e.target.value)}
        disabled={schemesLoading}
        className={`${FORM_INPUT} w-64 text-xs`}
      >
        <option value="">{schemesLoading ? "Loading schemes…" : "Select the correct scheme…"}</option>
        {schemes.map((scheme) => (
          <option key={scheme.id} value={scheme.id}>
            {schemeOptionLabel(scheme)}
          </option>
        ))}
      </select>
      <AppButton variant="primary" size="xs" onClick={handleApply} disabled={!schemeId || isSaving}>
        {isSaving ? "Saving…" : "Apply"}
      </AppButton>
      <AppButton variant="outline" size="xs" onClick={() => setOpen(false)} disabled={isSaving}>
        Cancel
      </AppButton>
      {saveError && <p className="w-full text-xs text-red-600">{saveError.message ?? "Could not update the scheme."}</p>}
    </div>
  );
}

function DismissIssueAction({ row }) {
  const [resolveIssue, { isLoading: isSaving, error: saveError }] = useResolvePaperIssueMutation();

  // Scheme issues get the dedicated "Fix scheme" flow instead. This is a
  // plain acknowledgement for everything else that's flagged but has no
  // automatic fix (e.g. page_extraction_blocked) — the admin has read the
  // note and dealt with it outside the app (re-uploaded a page, decided to
  // leave it as-is, etc.) and just wants it off the outstanding list.
  if (row.outcome !== "flagged" || SCHEME_REVIEW_ISSUE_CODES.has(row.issueCode) || !row.id) return null;

  if (row.resolvedAt) {
    return <p className="text-xs font-medium text-green-700">Reviewed on {formatDate(row.resolvedAt)}</p>;
  }

  return (
    <div>
      <AppButton
        variant="outline"
        size="xs"
        onClick={() => resolveIssue({ issueId: row.id })}
        disabled={isSaving}
      >
        {isSaving ? "Saving…" : "Mark as reviewed"}
      </AppButton>
      {saveError && <p className="mt-1 text-xs text-red-600">{saveError.message ?? "Could not update this issue."}</p>}
    </div>
  );
}

function DocumentIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

function InfoIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" strokeLinecap="round" />
      <circle cx="12" cy="8" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Individual entries in a row's actionableIssues synthesized client-side
// from question_paper (not a real stored paper_processing_issue) use a
// "legacy-" prefixed id — there's no issue row to mark resolved for those
// (see normalizeLegacyFailedPaperRow vs normalizePaperIssueRow).
function isTrackedIssueRow(issue) {
  return typeof issue.id === "string" && !issue.id.startsWith("legacy-");
}

// Shown for outright failures, upload-stage rejections (header unreadable,
// etc.), and flagged extraction gaps where a re-run is the recommended step.
const RETRYABLE_FLAGGED_ISSUE_CODES = new Set([
  "question_numbers_missing",
  "page_extraction_blocked",
  "low_quality_extraction",
]);

// Retrying won't help — wrong folder, duplicate, or path structure issue.
const NON_RETRYABLE_ISSUE_CODES = new Set([
  "duplicate_paper",
  "duplicate_alternate_saved",
  "duplicate_pdf",
  "invalid_storage_path",
  "subject_mismatch",
]);

function canRetryProcessing(row) {
  if (paperRowIsProcessing(row)) return false;
  if (!row.storagePath || row.storagePath === "—") return false;
  if (row.outcome === "skipped" || NON_RETRYABLE_ISSUE_CODES.has(row.issueCode)) return false;

  // Upload-stage failures/rejections before a question_paper row exists
  // (header_unreadable, upload_failed, …) — re-run handle-paper-upload from
  // storage. These use outcome "rejected", not "failed", so they must be
  // handled explicitly (was the reason "Retry upload" never appeared).
  if (row.stage === "upload" && (row.outcome === "failed" || row.outcome === "rejected")) {
    return true;
  }

  const retryableFlagged =
    row.outcome === "flagged" && RETRYABLE_FLAGGED_ISSUE_CODES.has(row.issueCode);

  if (row.outcome !== "failed" && !retryableFlagged) return false;
  if (row.questionPaperId) return true;

  // Orphan extraction issues after paper delete — no retry.
  if (row.stage === "extraction") return false;

  return true;
}

function RetryProcessingAction({ row }) {
  const [retry, { isLoading: retrying }] = useRetryPaperProcessingMutation();
  const [resetPaper, { isLoading: resetting }] = useResetPaperForReprocessMutation();
  const [errorMsg, setErrorMsg] = useState(null);
  const hasPaper = Boolean(row.questionPaperId);
  const isLoading = retrying || resetting;

  if (!canRetryProcessing(row)) return null;

  if (paperRowIsProcessing(row)) {
    return (
      <Loader
        size="sm"
        label={row.processingStatus === "pending" ? "Queued for extraction…" : "Extracting questions…"}
      />
    );
  }

  async function handleRetry() {
    setErrorMsg(null);
    // Completed paper with missing questions: retry only accepts failed
    // papers, so move it back to failed first.
    if (hasPaper && row.processingStatus && row.processingStatus !== "failed") {
      const reset = await resetPaper(row.questionPaperId);
      if (reset.error) {
        setErrorMsg(reset.error.message ?? "Could not reprocess this paper.");
        return;
      }
    }
    const { error } = await retry({
      paperId: row.questionPaperId ?? null,
      storagePath: hasPaper ? null : row.storagePath,
      issueId: row.trackedIssueId ?? (isTrackedIssueRow(row) ? row.id : null),
    });
    if (error) {
      setErrorMsg(error.message ?? "Could not retry this paper.");
    }
  }

  if (isLoading) {
    return <Loader size="sm" label="Starting re-processing…" />;
  }

  return (
    <div>
      <AppButton variant="outline" size="xs" onClick={handleRetry}>
        {hasPaper ? "Retry extraction" : "Retry upload"}
      </AppButton>
      {errorMsg && <p className="mt-1 text-xs text-red-600">{errorMsg}</p>}
    </div>
  );
}

// Undo an accidental upload: deletes this one paper and every question
// occurrence it created (see admin_delete_question_paper()). Available
// on any row that's actually a stored question_paper — regardless of
// whether it has an open issue, unlike FixSchemeAction/RetryProcessingAction.
function DeletePaperAction({ row }) {
  const [deletePaper, { isLoading }] = useDeleteQuestionPaperMutation();
  const [deleted, setDeleted] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  if (!row.questionPaperId) return null;

  if (deleted) {
    return (
      <div>
        <p className="text-xs font-medium text-green-700">Paper deleted.</p>
        {storageWarning && (
          <p className="mt-1 max-w-[16rem] text-xs text-amber-700">
            Couldn&apos;t remove the PDF file itself from storage — delete it manually from the Storage dashboard
            before re-uploading a corrected file to this same path, or the old content may get served again.
          </p>
        )}
      </div>
    );
  }

  async function handleConfirm() {
    setError("");
    const result = await deletePaper({ questionPaperId: row.questionPaperId });
    if (result.error) {
      setError(result.error.message ?? "Could not delete this paper.");
      setConfirming(false);
    } else {
      setStorageWarning(Boolean(result.data?.storageRemovalFailed));
      setDeleted(true);
    }
  }

  return (
    <div>
      <AppButton variant="outline" size="xs" onClick={() => setConfirming(true)} disabled={isLoading}>
        {isLoading ? "Deleting…" : "Delete paper"}
      </AppButton>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {confirming && (
        <ConfirmDialog
          title="Delete this paper?"
          message={`"${row.fileName}" and every question occurrence it created will be removed. This can't be undone.`}
          confirmLabel="Delete paper"
          danger
          loading={isLoading}
          onConfirm={handleConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

// Undo an accidentally-created subject entirely — every paper/topic/
// question under it (see admin_delete_subject()). Only offered once a
// single subject is isolated via the Subjects filter, since this wipes
// everything under it; the RPC itself refuses to run if the subject has
// any payment/subscription history, as a last line of defense.
function DeleteSubjectAction({ subjectId, subjectLabel }) {
  const [deleteSubject, { isLoading }] = useDeleteSubjectMutation();
  const [deleted, setDeleted] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setDeleted(false);
    setStorageWarning(false);
    setError("");
    setConfirming(false);
  }, [subjectId]);

  if (deleted) {
    return (
      <div>
        <p className="text-xs font-medium text-green-700">Subject deleted.</p>
        {storageWarning && (
          <p className="mt-1 max-w-[16rem] text-xs text-amber-700">
            Couldn&apos;t remove one or more of its PDF files from storage — check the Storage dashboard before
            re-uploading corrected papers to the same paths.
          </p>
        )}
      </div>
    );
  }

  async function handleConfirm() {
    setError("");
    const result = await deleteSubject({ subjectId });
    if (result.error) {
      setError(result.error.message ?? "Could not delete this subject.");
      setConfirming(false);
    } else {
      setStorageWarning(Boolean(result.data?.storageRemovalFailed));
      setDeleted(true);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AppButton variant="outline" size="xs" onClick={() => setConfirming(true)} disabled={isLoading}>
        {isLoading ? "Deleting…" : `Delete subject "${subjectLabel}"`}
      </AppButton>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {confirming && (
        <ConfirmDialog
          title="Delete this subject?"
          message={`"${subjectLabel}" and every paper, question, and topic under it will be removed. This can't be undone.`}
          confirmLabel="Delete subject"
          danger
          loading={isLoading}
          onConfirm={handleConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}

function folderLabel(row) {
  if (row.folderCanonicalName && row.folderSubjectName) {
    return `${row.folderSubjectName} (${row.folderCanonicalName})`;
  }
  return row.folderCanonicalName || row.folderSubjectName || "—";
}

function examLabel(row) {
  if (row.year && row.session) {
    const variant = examVariantLabelDetailed(row.examVariant);
    return variant ? `${row.year} ${row.session} · ${variant}` : `${row.year} ${row.session}`;
  }
  return paperIssueMetadataSummary(row.extractedMetadata);
}

export default function AdminPaperIssuesPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedStages, setSelectedStages] = useState([]);
  const [selectedOutcomes, setSelectedOutcomes] = useState([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [selectedSchemeIds, setSelectedSchemeIds] = useState([]);
  const [selectedSemesters, setSelectedSemesters] = useState([]);
  const [selectedResolution, setSelectedResolution] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pdfPreview, setPdfPreview] = useState(null);

  const resetToFirstPage = useAdminPageReset(setPage);

  const { data: subjects = [], isLoading: subjectsLoading } = useGetAdminSubjectOptionsQuery();
  // Not skipped here (unlike FixSchemeAction's per-row use of this same
  // query) — loading it eagerly for the filter also means it's already
  // warm in cache by the time any row's Fix scheme dropdown opens.
  const { data: schemes = [] } = useGetAdminSchemeOptionsQuery();

  const subjectFilterOptions = useMemo(
    () =>
      subjects.map((subject) => ({
        value: subject.id,
        // Include the subject's full name (not just its code) so admins
        // can search this filter by name — MultiSelectFilter matches
        // against `label` text only.
        label: subjectPaymentLabel(subject),
      })),
    [subjects],
  );

  // Only schemes that actually have subjects seeded — 2014/2017-style
  // schemes with nothing in them can never match a paper.
  const usableSchemes = useMemo(
    () => schemes.filter((scheme) => (scheme.subjectCount ?? 0) > 0 || selectedSchemeIds.includes(scheme.id)),
    [schemes, selectedSchemeIds],
  );
  const outcomeFilterOptions = useMemo(
    () => paperProcessingOutcomeFilterOptions(selectedStages),
    [selectedStages],
  );


  useEffect(() => {
    const allowed = new Set(outcomeFilterOptions.map((option) => option.value));
    setSelectedOutcomes((current) => current.filter((value) => allowed.has(value)));
  }, [outcomeFilterOptions]);

  const subjectLabelById = useMemo(
    () => new Map(subjectFilterOptions.map((option) => [option.value, option.label])),
    [subjectFilterOptions],
  );

  const schemeLabelById = useMemo(
    () => new Map(usableSchemes.map((scheme) => [scheme.id, schemeOptionLabel(scheme)])),
    [usableSchemes],
  );

  const activeFilterChips = useMemo(() => {
    const chips = [];

    for (const value of selectedStages) {
      chips.push({
        key: `stage-${value}`,
        label: `Stage: ${PAPER_ISSUE_STAGE_LABELS[value] ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedStages)(selectedStages.filter((item) => item !== value)),
      });
    }

    for (const value of selectedOutcomes) {
      chips.push({
        key: `outcome-${value}`,
        label: `Outcome: ${PAPER_ISSUE_OUTCOME_LABELS[value] ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedOutcomes)(selectedOutcomes.filter((item) => item !== value)),
      });
    }

    for (const value of selectedSubjectIds) {
      chips.push({
        key: `subject-${value}`,
        label: `Subject: ${subjectLabelById.get(value) ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedSubjectIds)(selectedSubjectIds.filter((item) => item !== value)),
      });
    }

    for (const value of selectedSchemeIds) {
      chips.push({
        key: `scheme-${value}`,
        label: `Scheme: ${schemeLabelById.get(value) ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedSchemeIds)(selectedSchemeIds.filter((item) => item !== value)),
      });
    }

    for (const value of selectedSemesters) {
      chips.push({
        key: `sem-${value}`,
        label: `Semester: ${value}`,
        onRemove: () => resetToFirstPage(setSelectedSemesters)(selectedSemesters.filter((item) => item !== value)),
      });
    }

    for (const value of selectedResolution) {
      chips.push({
        key: `res-${value}`,
        label: `Issues: ${PAPER_ISSUE_RESOLUTION_OPTIONS.find((o) => o.value === value)?.label ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedResolution)(selectedResolution.filter((item) => item !== value)),
      });
    }

    if (dateFrom) {
      chips.push({
        key: "date-from",
        label: `From: ${formatDate(dateFrom)}`,
        onRemove: () => resetToFirstPage(setDateFrom)(""),
      });
    }

    if (dateTo) {
      chips.push({
        key: "date-to",
        label: `To: ${formatDate(dateTo)}`,
        onRemove: () => resetToFirstPage(setDateTo)(""),
      });
    }

    if (search.trim()) {
      chips.push({
        key: "search",
        label: `Search: ${search.trim()}`,
        onRemove: () => resetToFirstPage(setSearch)(""),
      });
    }

    return chips;
  }, [
    dateFrom,
    dateTo,
    resetToFirstPage,
    schemeLabelById,
    search,
    selectedOutcomes,
    selectedSchemeIds,
    selectedStages,
    selectedSubjectIds,
    selectedSemesters,
    selectedResolution,
    subjectLabelById,
  ]);

  const queryArgs = {
    page,
    pageSize: ADMIN_PAGE_SIZE,
    search,
    stages: selectedStages.length > 0 ? selectedStages : undefined,
    outcomes: selectedOutcomes.length > 0 ? selectedOutcomes : undefined,
    subjectIds: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
    schemeIds: selectedSchemeIds.length > 0 ? selectedSchemeIds : undefined,
    semesters: selectedSemesters.length > 0 ? selectedSemesters : undefined,
    resolution: selectedResolution.length > 0 ? selectedResolution : undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  };

  const [pollIntervalMs, setPollIntervalMs] = useState(0);
  const { data, isLoading, isFetching, isError, error } = useGetAdminPaperIssuesQuery(queryArgs, {
    pollingInterval: pollIntervalMs,
  });

  const rows = data?.rows ?? [];

  useEffect(() => {
    const processingActive = (data?.rows ?? []).some(paperRowIsProcessing);
    setPollIntervalMs((current) => {
      const next = processingActive ? 4000 : 0;
      return current === next ? current : next;
    });
  }, [data?.rows]);
  const totalCount = data?.totalCount ?? 0;
  const missingTable =
    isError &&
    (error?.code === "42P01" ||
      error?.message?.includes("paper_processing_issue") ||
      error?.message?.includes("does not exist"));

  function clearAllFilters() {
    setPage(1);
    setSearch("");
    setSelectedStages([]);
    setSelectedOutcomes([]);
    setSelectedSubjectIds([]);
    setSelectedSchemeIds([]);
    setSelectedSemesters([]);
    setSelectedResolution([]);
    setDateFrom("");
    setDateTo("");
  }

  const showTable = !isLoading && rows.length > 0;
  const activeFilterCount =
    selectedStages.length +
    selectedOutcomes.length +
    selectedSubjectIds.length +
    selectedSchemeIds.length +
    selectedSemesters.length +
    selectedResolution.length +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>
            {missingTable
              ? "The paper processing log is not available yet. Run the latest database schema update, then refresh."
              : isError
                ? "Couldn't load paper processing history. Please refresh the page."
                : null}
          </Banner>

          <div className="flex items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="File, subject…"
              className="min-w-0 flex-1 md:w-44 md:flex-none"
              compact
            />

            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs font-medium md:hidden ${
                filtersOpen || activeFilterCount > 0
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                <path d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              Filters
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 text-[10px] font-semibold leading-4 text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={`${
              filtersOpen ? "flex" : "hidden"
            } flex-col gap-2 pt-2 md:flex md:flex-row md:flex-wrap md:items-center md:gap-1.5 md:pt-1.5`}
          >
            <div className="grid grid-cols-2 gap-1.5">
              <MultiSelectFilter
                label="Stage"
                options={PAPER_ISSUE_STAGE_FILTER_OPTIONS}
                selected={selectedStages}
                onChange={resetToFirstPage(setSelectedStages)}
                compact
              />

              <MultiSelectFilter
                label="Outcome"
                options={outcomeFilterOptions}
                selected={selectedOutcomes}
                onChange={resetToFirstPage(setSelectedOutcomes)}
                compact
              />

              <MultiSelectFilter
                label="Subjects"
                options={subjectFilterOptions}
                selected={selectedSubjectIds}
                onChange={resetToFirstPage(setSelectedSubjectIds)}
                disabled={subjectsLoading}
                compact
                alwaysSearchable
              />

              <MultiSelectFilter
                label="Semester"
                options={SEMESTER_FILTER_OPTIONS}
                selected={selectedSemesters}
                onChange={resetToFirstPage(setSelectedSemesters)}
                compact
              />

              <MultiSelectFilter
                label="Issues"
                options={PAPER_ISSUE_RESOLUTION_OPTIONS}
                selected={selectedResolution}
                onChange={resetToFirstPage(setSelectedResolution)}
                compact
              />

              <AdminDateFilter label="From" value={dateFrom} onChange={resetToFirstPage(setDateFrom)} />
              <AdminDateFilter label="To" value={dateTo} onChange={resetToFirstPage(setDateTo)} />
            </div>

            {selectedSubjectIds.length === 1 ? (
              <DeleteSubjectAction
                subjectId={selectedSubjectIds[0]}
                subjectLabel={
                  subjectFilterOptions.find((option) => option.value === selectedSubjectIds[0])?.label ??
                  "this subject"
                }
              />
            ) : null}

            <div className="min-w-0 md:flex-1">
              <SchemeChips
                label="Scheme"
                value={selectedSchemeIds.length === 1 ? String(schemes.find((sc) => sc.id === selectedSchemeIds[0])?.year_start ?? "") : ""}
                onChange={(year) => resetToFirstPage(setSelectedSchemeIds)(year ? usableSchemes.filter((sc) => String(sc.year_start) === year).map((sc) => sc.id) : [])}
                options={[...new Set(usableSchemes.map((sc) => sc.year_start))].sort((a, b) => b - a).map((y) => ({ value: String(y), label: `${y}` }))}
              />
            </div>
          </div>

          {activeFilterChips.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {activeFilterChips.map((chip) => (
                <AdminFilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
              ))}
              <AppButton
                type="button"
                variant="secondary"
                size="xs"
                className="h-5 w-auto px-1.5 text-[9px]"
                onClick={clearAllFilters}
              >
                Clear all
              </AppButton>
            </div>
          ) : null}
        </div>
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTable ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading paper processing history…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No paper uploads match your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((row) => {
                const pdfUrl =
                  row.storagePath && row.storagePath !== "—"
                    ? resolveQuestionPaperPdfUrl({ storage_path: row.storagePath, id: row.questionPaperId })
                    : null;
                const semester = paperRowSemester(row);
                return (
                  <li key={row.id} className="space-y-2 px-3 py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="break-all text-[12px] font-semibold leading-snug text-slate-900">{row.fileName}</p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">{folderLabel(row)}</p>
                      </div>
                      {pdfUrl ? (
                        <button
                          type="button"
                          onClick={() => setPdfPreview({ url: pdfUrl, title: row.fileName })}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 active:bg-slate-50"
                        >
                          <DocumentIcon className="h-3.5 w-3.5" />
                          PDF
                        </button>
                      ) : null}
                      <DeletePaperAction row={row} />
                    </div>

                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.blue}`}>
                        {PAPER_ISSUE_STAGE_LABELS[row.stage] ?? row.stage}
                      </span>
                      <span
                        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                          OUTCOME_BADGE_VARIANTS[row.outcome] ?? BADGE_VARIANTS.neutral
                        }`}
                      >
                        {PAPER_ISSUE_OUTCOME_LABELS[row.outcome] ?? row.outcome}
                      </span>
                      {semester ? (
                        <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.neutral}`}>
                          Sem {semester}
                        </span>
                      ) : null}
                      <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.neutral}`}>
                        {examLabel(row)}
                      </span>
                    </div>

                    <div className="rounded-md bg-slate-50 px-2.5 py-2">
                      {paperRowIsProcessing(row) ? (
                        <Loader
                          size="sm"
                          label={row.processingStatus === "pending" ? "Queued for extraction…" : "Extracting questions…"}
                        />
                      ) : (
                        <>
                          <p className="text-[12px] font-medium text-slate-900">
                            {PAPER_ISSUE_CODE_LABELS[row.issueCode] ?? row.issueCode ?? row.title}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{row.message}</p>
                          {row.technicalDetail && row.technicalDetail !== row.message ? (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-[10px] font-medium text-blue-600">Details</summary>
                              <p className="mt-1 break-words text-[10px] text-slate-500">{row.technicalDetail}</p>
                            </details>
                          ) : null}
                        </>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {!paperRowIsProcessing(row) && canRetryProcessing(row) && <RetryProcessingAction row={row} />}
                        {!paperRowIsProcessing(row) &&
                          row.actionableIssues.map((issue) => (
                            <span key={issue.id} className="flex flex-wrap gap-1.5">
                              <FixSchemeAction row={issue} />
                              <DismissIssueAction row={issue} />
                            </span>
                          ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{formatDateTimeOrDash(row.createdAt)}</span>
                      <span>{row.totalQuestions != null ? `${row.totalQuestions} questions` : "No questions yet"}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <table className="hidden w-full md:table table-fixed text-left text-[12px]">
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">Date</th>
                  <th className="px-3 py-1.5">File</th>
                  <th className="px-3 py-1.5">Subject</th>
                  <th className="px-3 py-1.5">Exam</th>
                  <th className="px-3 py-1.5">Status</th>
                  <th className="px-3 py-1.5">Issue</th>
                  <th className="px-3 py-1.5">Qs</th>
                  <th className="px-3 py-1.5">AI cost</th>
                  <th className="px-3 py-1.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const pdfUrl =
                    row.storagePath && row.storagePath !== "—"
                      ? resolveQuestionPaperPdfUrl({ storage_path: row.storagePath, id: row.questionPaperId })
                      : null;
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="max-w-[7rem] truncate px-3 py-2 text-[11px] text-slate-500">
                        {formatDateTimeOrDash(row.createdAt)}
                      </td>
                      <td className="max-w-[10rem] px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          {pdfUrl ? (
                            <button
                              type="button"
                              onClick={() => setPdfPreview({ url: pdfUrl, title: row.fileName })}
                              className="shrink-0 rounded-md p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                              aria-label={`View ${row.fileName}`}
                              title="View PDF"
                            >
                              <DocumentIcon className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <HoverPopover
                            className="min-w-0 flex-1 truncate"
                            content={
                              <div className="space-y-1.5 text-[12px]">
                                <p className="font-semibold text-slate-800">{row.fileName}</p>
                                {row.schemeName && <p className="text-slate-500">Scheme: {row.schemeName}</p>}
                                {row.storagePath && row.storagePath !== "—" && (
                                  <p className="break-all text-slate-500">Path: {row.storagePath}</p>
                                )}
                                {row.questionPaperId && (
                                  <p className="break-all text-slate-500">Paper ID: {row.questionPaperId}</p>
                                )}
                              </div>
                            }
                          >
                            <span className="truncate text-[12px] font-medium text-slate-900">{row.fileName}</span>
                          </HoverPopover>
                        </div>
                      </td>
                      <td className="max-w-[9rem] truncate px-3 py-2 text-[11px] text-slate-600" title={folderLabel(row)}>
                        {folderLabel(row)}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">{examLabel(row)}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.blue}`}>
                            {PAPER_ISSUE_STAGE_LABELS[row.stage] ?? row.stage}
                          </span>
                          <span
                            className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                              OUTCOME_BADGE_VARIANTS[row.outcome] ?? BADGE_VARIANTS.neutral
                            }`}
                          >
                            {PAPER_ISSUE_OUTCOME_LABELS[row.outcome] ?? row.outcome}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[22rem] px-3 py-2">
                        {paperRowIsProcessing(row) ? (
                          <Loader
                            size="sm"
                            label={row.processingStatus === "pending" ? "Queued for extraction…" : "Extracting questions…"}
                          />
                        ) : (
                          <>
                            <div className="flex items-start gap-1.5">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[12px] font-medium text-slate-900">{row.title}</p>
                                <p className="truncate text-[10px] text-slate-500">{row.message}</p>
                              </div>
                              <HoverPopover
                                content={
                                  <div className="space-y-2.5 text-[12px]">
                                    <div>
                                      <p className="font-semibold text-slate-800">
                                        {PAPER_ISSUE_CODE_LABELS[row.issueCode] ?? row.issueCode}
                                        {row.isLegacy ? " • recorded before issue tracking" : ""}
                                      </p>
                                      <p>{row.message}</p>
                                      {row.technicalDetail && row.technicalDetail !== row.message && (
                                        <p className="mt-1 text-slate-500">{row.technicalDetail}</p>
                                      )}
                                    </div>
                                    {row.history.length > 1 && (
                                      <div className="border-t border-slate-100 pt-1.5">
                                        <p className="mb-1 font-medium text-slate-600">History</p>
                                        <ul className="space-y-1">
                                          {row.history.map((event) => (
                                            <li key={event.id} className="text-slate-500">
                                              <span className="text-slate-400">{formatDateTimeOrDash(event.createdAt)}</span>{" "}
                                              — {event.title}
                                              {event.resolvedAt ? " (reviewed)" : ""}
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                  </div>
                                }
                              >
                                <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-help text-slate-400" />
                              </HoverPopover>
                            </div>
                            {canRetryProcessing(row) && (
                              <div className="mt-1.5">
                                <RetryProcessingAction row={row} />
                              </div>
                            )}
                            {row.actionableIssues.length > 0 && (
                              <div className="mt-1.5 flex flex-col gap-2">
                                {row.actionableIssues.map((issue) => (
                                  <div key={issue.id} className="flex flex-wrap gap-1.5">
                                    <FixSchemeAction row={issue} />
                                    <DismissIssueAction row={issue} />
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">
                        {row.totalQuestions != null ? row.totalQuestions : "—"}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-600"
                        title={paperCostTitle(row.aiCost)}
                      >
                        {formatPaperCost(row.aiCost)}
                      </td>
                      <td className="px-3 py-2">
                        <DeletePaperAction row={row} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="border-t border-slate-100 px-3 py-2">
              <AdminPagination page={page} pageSize={ADMIN_PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
            </div>
          </div>
        )}
      </div>

      {pdfPreview && (
        <PdfViewerModal
          pdfUrl={pdfPreview.url}
          title={pdfPreview.title}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
}
