import { useEffect, useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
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
  useResolvePaperIssueMutation,
  useRetryPaperProcessingMutation,
} from "../../store/contentApi";
import {
  PAPER_ISSUE_CODE_LABELS,
  PAPER_ISSUE_OUTCOME_LABELS,
  PAPER_ISSUE_STAGE_FILTER_OPTIONS,
  PAPER_ISSUE_STAGE_LABELS,
  paperIssueMetadataSummary,
  paperProcessingOutcomeFilterOptions,
  paperRowIsProcessing,
  SCHEME_REVIEW_ISSUE_CODES,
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
]);

// Retrying won't help — wrong folder, duplicate, or path structure issue.
const NON_RETRYABLE_ISSUE_CODES = new Set([
  "duplicate_paper",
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
  const [retry, { isLoading }] = useRetryPaperProcessingMutation();
  const [errorMsg, setErrorMsg] = useState(null);
  const hasPaper = Boolean(row.questionPaperId);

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

function FilterChip({ label, onRemove }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
    >
      <span>{label}</span>
      <span aria-hidden="true" className="text-slate-400">×</span>
    </button>
  );
}

export default function AdminPaperIssuesPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedStages, setSelectedStages] = useState([]);
  const [selectedOutcomes, setSelectedOutcomes] = useState([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [selectedSchemeIds, setSelectedSchemeIds] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pdfPreview, setPdfPreview] = useState(null);

  const resetToFirstPage = useAdminPageReset(setPage);

  const { data: subjects = [], isLoading: subjectsLoading } = useGetAdminSubjectOptionsQuery();
  // Not skipped here (unlike FixSchemeAction's per-row use of this same
  // query) — loading it eagerly for the filter also means it's already
  // warm in cache by the time any row's Fix scheme dropdown opens.
  const { data: schemes = [], isLoading: schemesLoading } = useGetAdminSchemeOptionsQuery();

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

  const schemeFilterOptions = useMemo(
    () => schemes.map((scheme) => ({ value: scheme.id, label: schemeOptionLabel(scheme) })),
    [schemes],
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
    () => new Map(schemeFilterOptions.map((option) => [option.value, option.label])),
    [schemeFilterOptions],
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
    setDateFrom("");
    setDateTo("");
  }

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Paper processing</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Track every PDF upload — successful processing, in-progress papers, and failures — with
          clear details on what happened and what to fix.
        </p>
      </div>

      <Banner>
        {missingTable
          ? "The paper processing log is not available yet. Run the latest database schema update, then refresh."
          : isError
            ? "Couldn't load paper processing history. Please refresh the page."
            : null}
      </Banner>

      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
        <AdminSearchInput
          value={search}
          onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
          placeholder="Search file, subject, message…"
          className="w-full sm:w-64"
        />

        <MultiSelectFilter
          label="Stage"
          options={PAPER_ISSUE_STAGE_FILTER_OPTIONS}
          selected={selectedStages}
          onChange={resetToFirstPage(setSelectedStages)}
          alwaysSearchable
          showSelectedSummary
        />

        <MultiSelectFilter
          label="Outcome"
          options={outcomeFilterOptions}
          selected={selectedOutcomes}
          onChange={resetToFirstPage(setSelectedOutcomes)}
          alwaysSearchable
          showSelectedSummary
        />

        <MultiSelectFilter
          label="Subjects"
          options={subjectFilterOptions}
          selected={selectedSubjectIds}
          onChange={resetToFirstPage(setSelectedSubjectIds)}
          disabled={subjectsLoading}
          alwaysSearchable
          showSelectedSummary
        />

        {selectedSubjectIds.length === 1 && (
          <DeleteSubjectAction
            subjectId={selectedSubjectIds[0]}
            subjectLabel={
              subjectFilterOptions.find((option) => option.value === selectedSubjectIds[0])?.label ??
              "this subject"
            }
          />
        )}

        <MultiSelectFilter
          label="Scheme"
          options={schemeFilterOptions}
          selected={selectedSchemeIds}
          onChange={resetToFirstPage(setSelectedSchemeIds)}
          disabled={schemesLoading}
          alwaysSearchable
          showSelectedSummary
        />

        <label className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
          From
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => resetToFirstPage(setDateFrom)(e.target.value)}
            className={`${FORM_INPUT} w-40 text-sm`}
          />
        </label>

        <label className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
          To
          <input
            type="date"
            value={dateTo}
            onChange={(e) => resetToFirstPage(setDateTo)(e.target.value)}
            className={`${FORM_INPUT} w-40 text-sm`}
          />
        </label>
      </div>

      {activeFilterChips.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {activeFilterChips.map((chip) => (
            <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Clear all
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading paper processing history…" />
        </div>
      ) : rows.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-6`}>No paper uploads match your filters.</div>
      ) : (
        <div className={`mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
          <div className="overflow-x-hidden">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">File</th>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Exam</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Issue</th>
                  <th className="px-4 py-2.5">Qs</th>
                  <th className="px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  // basePaperRowFields falls back to the "—" placeholder when
                  // neither storage_path nor file_name is on record (rare
                  // legacy rows) — don't build a bogus preview for it.
                  const pdfUrl =
                    row.storagePath && row.storagePath !== "—"
                      ? resolveQuestionPaperPdfUrl({ storage_path: row.storagePath, id: row.questionPaperId })
                      : null;
                  return (
                    <tr key={row.id} className="align-top hover:bg-slate-50/70">
                      <td className="max-w-[7rem] truncate px-4 py-2.5 text-xs text-slate-500">
                        {formatDateTimeOrDash(row.createdAt)}
                      </td>
                      <td className="max-w-[10rem] px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {pdfUrl ? (
                            <button
                              type="button"
                              onClick={() => setPdfPreview({ url: pdfUrl, title: row.fileName })}
                              className="shrink-0 rounded-md p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                              aria-label={`View ${row.fileName}`}
                              title="View PDF"
                            >
                              <DocumentIcon className="h-4 w-4" />
                            </button>
                          ) : null}
                          <HoverPopover
                            className="min-w-0 flex-1 truncate"
                            content={
                              <div className="space-y-1.5">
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
                            <span className="truncate font-medium text-slate-900">{row.fileName}</span>
                          </HoverPopover>
                        </div>
                      </td>
                      <td className="max-w-[9rem] truncate px-4 py-2.5 text-slate-600" title={folderLabel(row)}>
                        {folderLabel(row)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{examLabel(row)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>
                            {PAPER_ISSUE_STAGE_LABELS[row.stage] ?? row.stage}
                          </span>
                          <span className={`${BADGE} ${OUTCOME_BADGE_VARIANTS[row.outcome] ?? BADGE_VARIANTS.neutral}`}>
                            {PAPER_ISSUE_OUTCOME_LABELS[row.outcome] ?? row.outcome}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[22rem] px-4 py-2.5">
                        {paperRowIsProcessing(row) ? (
                          <Loader
                            size="sm"
                            label={row.processingStatus === "pending" ? "Queued for extraction…" : "Extracting questions…"}
                          />
                        ) : (
                          <>
                            <div className="flex items-start gap-1.5">
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-slate-900">{row.title}</p>
                                <p className="truncate text-xs text-slate-500">{row.message}</p>
                              </div>
                              <HoverPopover
                                content={
                                  <div className="space-y-2.5">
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
                      <td className="px-4 py-2.5 text-slate-600">
                        {row.totalQuestions != null ? row.totalQuestions : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <DeletePaperAction row={row} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <AdminPagination page={page} pageSize={ADMIN_PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
          </div>
        </div>
      )}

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
