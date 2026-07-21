import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import ConfirmDialog from "../core/ConfirmDialog";
import Loader from "../core/Loader";
import MultiSelectFilter from "../core/MultiSelectFilter";
import AdminNumberField from "./AdminNumberField";
import AdminSearchInput from "./adminTableUtils";
import AdminSettingsCard from "./AdminSettingsCard";
import { matchesAdminSubjectSearch, CompactCheckbox, BulkControlPanel, BulkControlRow, BulkProgressBanner, BulkRowDivider, BulkStatsRow, BulkSubjectTable, sleep, StatPill } from "./adminBulkCardUtils";
import { TargetIcon } from "../icons/sidebar";
import { useToast } from "../../context/ToastContext";
import {
  useClearAdminPredictionReportMutation,
  useClearAllAdminPredictionReportsMutation,
  useGeneratePredictionAnalysisMutation,
  useGetAdminPredictionReportCandidatesQuery,
} from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS } from "../../styles/ui";

const MIN_PAPERS_DEFAULT = 5;

const REPORT_STATUS_FILTER_OPTIONS = [
  { value: "ready", label: "Ready" },
  { value: "failed", label: "Failed" },
  { value: "none", label: "Not generated" },
  { value: "generating", label: "Generating" },
];

function normalizeReportStatus(status) {
  if (status === "ready" || status === "failed" || status === "generating") return status;
  return "none";
}

function reportStatusBadge(status) {
  const normalized = normalizeReportStatus(status);
  if (normalized === "ready") return { label: "Ready", variant: BADGE_VARIANTS.green };
  if (normalized === "generating") return { label: "Generating", variant: BADGE_VARIANTS.blue };
  if (normalized === "failed") return { label: "Failed", variant: BADGE_VARIANTS.red };
  return { label: "Not generated", variant: BADGE_VARIANTS.neutral };
}

function matchesSearch(row, query) {
  return matchesAdminSubjectSearch(row, query, [row.latest_paper_label]);
}

export default function PredictionReportsBulkCard() {
  const { showToast } = useToast();
  const [minPapers, setMinPapers] = useState(String(MIN_PAPERS_DEFAULT));
  const [skipReady, setSkipReady] = useState(true);
  const [forceRegenerate, setForceRegenerate] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedBranches, setSelectedBranches] = useState([]);
  const [running, setRunning] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [clearingId, setClearingId] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [progress, setProgress] = useState(null);

  const minCompletedPapers = Math.max(1, Number(minPapers) || MIN_PAPERS_DEFAULT);
  const {
    data: candidates = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetAdminPredictionReportCandidatesQuery(minCompletedPapers);
  const [generatePredictionAnalysis] = useGeneratePredictionAnalysisMutation();
  const [clearPredictionReport] = useClearAdminPredictionReportMutation();
  const [clearAllPredictionReports, { isLoading: clearingAll }] = useClearAllAdminPredictionReportsMutation();

  const branchOptions = useMemo(() => {
    const branches = new Map();
    candidates.forEach((row) => {
      if (!row.branch_name) return;
      branches.set(row.branch_name, { value: row.branch_name, label: row.branch_name });
    });
    return [...branches.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((row) => {
      if (!matchesSearch(row, searchQuery)) return false;
      const status = normalizeReportStatus(row.report_status);
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(status)) return false;
      if (selectedBranches.length > 0 && !selectedBranches.includes(row.branch_name)) return false;
      return true;
    });
  }, [candidates, searchQuery, selectedBranches, selectedStatuses]);

  const statusCounts = useMemo(() => {
    const counts = { ready: 0, failed: 0, none: 0, generating: 0 };
    filteredCandidates.forEach((row) => {
      counts[normalizeReportStatus(row.report_status)] += 1;
    });
    return counts;
  }, [filteredCandidates]);

  const queue = useMemo(() => {
    const base = filteredCandidates;
    if (forceRegenerate) return base;
    if (!skipReady) return base;
    return base.filter((row) => normalizeReportStatus(row.report_status) !== "ready");
  }, [filteredCandidates, forceRegenerate, skipReady]);

  const failedInView = useMemo(
    () => filteredCandidates.filter((row) => normalizeReportStatus(row.report_status) === "failed"),
    [filteredCandidates],
  );

  const totalReportsCached = useMemo(
    () => candidates.filter((row) => normalizeReportStatus(row.report_status) !== "none").length,
    [candidates],
  );

  async function runSubjects(subjects, { forceRegenerateAll = false, label = "Bulk run" } = {}) {
    if (running || subjects.length === 0) return { failed: 0, skipped: 0 };

    setRunning(true);
    setProgress({ done: 0, total: subjects.length, current: null, failed: 0, skipped: 0 });

    let done = 0;
    let failed = 0;
    let skipped = 0;

    for (const row of subjects) {
      setProgress({ done, total: subjects.length, current: row, failed, skipped });

      if (!forceRegenerateAll && skipReady && normalizeReportStatus(row.report_status) === "ready") {
        skipped += 1;
        done += 1;
        continue;
      }

      try {
        const result = await generatePredictionAnalysis({
          subjectId: row.subject_id,
          schemeIds: [],
          forceRegenerate:
            forceRegenerateAll
            || forceRegenerate
            || normalizeReportStatus(row.report_status) === "failed",
        }).unwrap();

        if (result?.status === "failed" || result?.analysis?.ai_status === "failed") {
          failed += 1;
        }
      } catch {
        failed += 1;
      }

      done += 1;
      await sleep(400);
    }

    setProgress({ done: subjects.length, total: subjects.length, current: null, failed, skipped });
    setRunning(false);
    await refetch();

    if (failed > 0) {
      showToast(`${label} finished with ${failed} failure${failed === 1 ? "" : "s"}.`, { type: "error" });
    } else {
      const generated = subjects.length - skipped;
      showToast(`${label} complete — ${generated} report${generated === 1 ? "" : "s"} processed.`);
    }

    return { failed, skipped };
  }

  async function handleBulkGenerate() {
    await runSubjects(queue, { forceRegenerateAll: forceRegenerate, label: "Bulk generate" });
  }

  async function handleRetryFailed() {
    await runSubjects(failedInView, { forceRegenerateAll: true, label: "Retry failed" });
  }

  async function handleRetryOne(row) {
    if (running || retryingId) return;

    setRetryingId(row.subject_id);
    try {
      const result = await generatePredictionAnalysis({
        subjectId: row.subject_id,
        schemeIds: [],
        forceRegenerate: true,
      }).unwrap();

      if (result?.status === "failed" || result?.analysis?.ai_status === "failed") {
        showToast(`Retry failed for ${row.subject_name}.`, { type: "error" });
      } else {
        showToast(`Retried ${row.subject_name}.`);
      }
      refetch();
    } catch {
      showToast(`Retry failed for ${row.subject_name}.`, { type: "error" });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleClearOne(row) {
    if (running || clearingId || !row.latest_paper_id) return;

    setClearingId(row.subject_id);
    try {
      const result = await clearPredictionReport({
        subjectId: row.subject_id,
        latestPaperId: row.latest_paper_id,
      }).unwrap();

      const deleted = Number(result?.deleted_count ?? 0);
      if (deleted > 0) {
        showToast(`Cleared report for ${row.subject_name}.`);
      } else {
        showToast(`No cached report to clear for ${row.subject_name}.`);
      }
      refetch();
    } catch {
      showToast(`Could not clear report for ${row.subject_name}.`, { type: "error" });
    } finally {
      setClearingId(null);
    }
  }

  async function handleClearAll() {
    if (running || clearingAll || totalReportsCached === 0) return;

    try {
      const result = await clearAllPredictionReports().unwrap();
      const deleted = Number(result?.deleted_count ?? 0);
      showToast(`Cleared ${deleted} prediction report${deleted === 1 ? "" : "s"}.`);
      refetch();
    } catch {
      showToast("Could not clear prediction reports.", { type: "error" });
    } finally {
      setConfirmClearAll(false);
    }
  }

  const filtersActive =
    searchQuery.trim().length > 0 || selectedStatuses.length > 0 || selectedBranches.length > 0;

  const minimizedDescription = running && progress
    ? `Generating ${progress.done + (progress.current ? 1 : 0)}/${progress.total}…`
    : `${queue.length} queued · ${statusCounts.ready} ready · ${statusCounts.failed} failed`;

  return (
    <AdminSettingsCard
      icon={TargetIcon}
      tone="emerald"
      compact
      forceExpanded={running}
      minimizedDescription={minimizedDescription}
      title="Prediction Analysis — bulk generate"
      description="~15–30s per subject · keep tab open"
      className="mt-6"
    >
      <div className="space-y-2 px-4 py-3">
        <BulkControlPanel>
          <BulkControlRow>
            <AdminNumberField
              id="pred-bulk-min-papers"
              compact
              label="Min papers"
              min={1}
              max={50}
              value={minPapers}
              disabled={running}
              onChange={(event) => setMinPapers(event.target.value)}
            />
            <BulkRowDivider />
            <CompactCheckbox
              checked={skipReady}
              disabled={running || forceRegenerate}
              onChange={(event) => setSkipReady(event.target.checked)}
              label="Skip ready"
              title="Leave subjects that already have a cached AI report"
            />
            <CompactCheckbox
              checked={forceRegenerate}
              disabled={running}
              onChange={(event) => setForceRegenerate(event.target.checked)}
              label="Force regen"
              title="Rebuild every subject in the filtered table"
            />
            <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
              <AppButton
                variant="primary"
                size="sm"
                className="w-auto px-4"
                disabled={running || queue.length === 0 || isLoading}
                onClick={handleBulkGenerate}
              >
                {running ? "Generating…" : `Generate ${queue.length}`}
              </AppButton>
              <AppButton
                variant="outline"
                size="sm"
                className="w-auto px-3"
                disabled={running || failedInView.length === 0 || isLoading}
                onClick={handleRetryFailed}
              >
                Retry {failedInView.length}
              </AppButton>
              <AppButton
                variant="outline"
                size="sm"
                className="w-auto px-3 text-red-700 hover:border-red-200 hover:bg-red-50"
                disabled={running || clearingAll || totalReportsCached === 0 || isLoading}
                onClick={() => setConfirmClearAll(true)}
              >
                {clearingAll ? "Clearing…" : `Clear all (${totalReportsCached})`}
              </AppButton>
            </div>
          </BulkControlRow>

          <BulkControlRow>
            <AdminSearchInput
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search…"
              className="w-full min-w-[10rem] flex-1 sm:max-w-[11rem]"
            />
            <MultiSelectFilter
              label="Status"
              options={REPORT_STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={setSelectedStatuses}
              disabled={running}
            />
            {branchOptions.length > 1 ? (
              <MultiSelectFilter
                label="Branch"
                options={branchOptions}
                selected={selectedBranches}
                onChange={setSelectedBranches}
                disabled={running}
                alwaysSearchable
              />
            ) : null}
            {filtersActive ? (
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  setSearchQuery("");
                  setSelectedStatuses([]);
                  setSelectedBranches([]);
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                Clear
              </button>
            ) : null}
          </BulkControlRow>
        </BulkControlPanel>

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
            Run <code className="font-mono">admin_list_prediction_report_candidates</code> from{" "}
            <code className="font-mono">02_permissions.sql</code> on live Supabase.
          </p>
        ) : null}

        {isLoading || isFetching ? (
          <div className="flex justify-center py-4">
            <Loader label="Loading subjects…" size="sm" />
          </div>
        ) : null}

        {!isLoading && !error ? (
          <>
            <BulkStatsRow>
              <StatPill
                label={filtersActive ? `/ ${candidates.length}` : "subjects"}
                value={filteredCandidates.length}
              />
              <StatPill label="ready" value={statusCounts.ready} tone="green" />
              <StatPill label="failed" value={statusCounts.failed} tone="red" />
              <StatPill label="pending" value={statusCounts.none} tone="amber" />
              <StatPill label="queued" value={queue.length} tone="blue" />
            </BulkStatsRow>

            {progress ? (
              <BulkProgressBanner tone="emerald">
                {running && progress.current ? (
                  <>
                    <strong>{progress.current.subject_name}</strong> ({progress.done + 1}/{progress.total})
                  </>
                ) : (
                  <>
                    Done {progress.done}/{progress.total}
                    {progress.failed ? ` · ${progress.failed} failed` : ""}
                    {progress.skipped ? ` · ${progress.skipped} skipped` : ""}
                  </>
                )}
              </BulkProgressBanner>
            ) : null}

            {filteredCandidates.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-500">
                {candidates.length === 0
                  ? `No subjects with ${minCompletedPapers}+ papers.`
                  : "No matches for current filters."}
              </p>
            ) : (
              <BulkSubjectTable>
                <table className="min-w-full text-left text-[11px]">
                  <thead className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Papers</th>
                      <th className="px-3 py-2">Latest</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredCandidates.map((row) => {
                      const status = normalizeReportStatus(row.report_status);
                      const badge = reportStatusBadge(row.report_status);
                      const isRetrying = retryingId === row.subject_id;
                      const isClearing = clearingId === row.subject_id;
                      const hasReport = status !== "none";

                      return (
                        <tr key={row.subject_id} className="text-slate-700">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">{row.subject_name}</div>
                            <div className="truncate text-[10px] text-slate-500">
                              {row.canonical_name}
                              {row.branch_name ? ` · ${row.branch_name}` : ""}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-semibold tabular-nums">{row.completed_paper_count}</td>
                          <td className="px-3 py-2">{row.latest_paper_label || "—"}</td>
                          <td className="px-3 py-2">
                            <span className={`${BADGE} ${badge.variant}`}>{badge.label}</span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {status === "failed" || status === "none" ? (
                                <AppButton
                                  variant="outline"
                                  size="xs"
                                  className="w-auto"
                                  disabled={running || isRetrying || isClearing}
                                  onClick={() => handleRetryOne(row)}
                                >
                                  {isRetrying ? "…" : status === "failed" ? "Retry" : "Go"}
                                </AppButton>
                              ) : null}
                              {hasReport ? (
                                <AppButton
                                  variant="outline"
                                  size="xs"
                                  className="w-auto text-red-700 hover:border-red-200 hover:bg-red-50"
                                  disabled={running || isRetrying || isClearing || !row.latest_paper_id}
                                  onClick={() => handleClearOne(row)}
                                >
                                  {isClearing ? "…" : "Clear"}
                                </AppButton>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </BulkSubjectTable>
            )}
          </>
        ) : null}
      </div>

      {confirmClearAll ? (
        <ConfirmDialog
          title="Clear all prediction reports?"
          message={`This removes every cached prediction analysis report (${totalReportsCached} on this list). Students will need a fresh generate run.`}
          confirmLabel={clearingAll ? "Clearing…" : "Clear all"}
          danger
          loading={clearingAll}
          onConfirm={handleClearAll}
          onCancel={() => setConfirmClearAll(false)}
        />
      ) : null}
    </AdminSettingsCard>
  );
}
