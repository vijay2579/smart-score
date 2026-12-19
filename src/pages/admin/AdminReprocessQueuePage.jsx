import { useMemo, useState } from "react";
import Banner from "../../components/core/Banner";
import AppButton from "../../components/core/AppButton";
import Loader from "../../components/core/Loader";
import SchemeChips from "../../components/core/SchemeChips";
import AdminSearchInput from "../../components/admin/adminTableUtils";
import {
  useGetAdminReprocessQueueQuery,
  useResetPaperForReprocessMutation,
  useRetryPaperProcessingMutation,
} from "../../store/contentApi";
import { useToast } from "../../context/ToastContext";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateTimeOrDash } from "../../utils/date";
import {
  REPROCESS_REASON_LABELS,
  REPROCESS_REASON_OPTIONS,
  REPROCESS_STALE_MINUTES,
  formatPaperCost,
  paperCostTitle,
} from "../../utils/paperProcessingIssues";

const REASON_BADGE = {
  missing_questions: BADGE_VARIANTS.amber,
  low_quality: BADGE_VARIANTS.violet,
  timeout: BADGE_VARIANTS.amber,
  stuck: BADGE_VARIANTS.blue,
  subject_missing: BADGE_VARIANTS.red,
  failed: BADGE_VARIANTS.red,
};

const REASON_HINT = {
  missing_questions: "Extraction finished but skipped some question numbers. Reprocess re-reads the PDF.",
  low_quality: "Only the cheap model had time to read this paper, so wording may be shortened. Reprocess re-reads it with the stronger model.",
  timeout: "Took too long — heavy paper. Retry now, or after the staging plan is upgraded.",
  stuck: `No progress for ${REPROCESS_STALE_MINUTES}+ minutes — the worker stopped halfway.`,
  subject_missing: "The subject wasn't in the database. It is now created automatically; reprocess.",
  failed: "Question extraction failed. Reprocess to try again.",
};

function examLabel(row) {
  return [row.year, row.session].filter(Boolean).join(" ") || "—";
}

function paperSubtitle(row) {
  return row.canonicalName || row.printedSubjectCode || "";
}

export default function AdminReprocessQueuePage() {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("all");
  const [schemeYear, setSchemeYear] = useState("");
  const [runningIds, setRunningIds] = useState(() => new Set());
  const [batch, setBatch] = useState(null);

  const { data, isLoading, isFetching, isError, refetch } = useGetAdminReprocessQueueQuery(undefined, {
    // Poll while a paper is being parsed so the next one starts the moment
    // it finishes (one paper at a time, nothing waits in a server queue).
    pollingInterval: 5000,
  });
  const data_rows = useMemo(() => data?.rows ?? [], [data]);
  const active = useMemo(() => data?.active ?? [], [data]);
  const [retryPaper] = useRetryPaperProcessingMutation();
  const [resetPaper] = useResetPaperForReprocessMutation();

  /** Anything not already failed (completed/pending/stale): move back to failed, then retry. */
  async function startReprocess(row) {
    if (row.processingStatus !== "failed") {
      await resetPaper(row.id).unwrap();
    }
    await retryPaper({ paperId: row.id }).unwrap();
  }

  const schemeOptions = useMemo(() => {
    const years = [...new Set(data_rows.map((row) => row.schemeYear).filter(Boolean))].sort((a, b) => b - a);
    return years.map((year) => ({ value: String(year), label: `${year}` }));
  }, [data_rows]);

  const counts = useMemo(() => {
    const map = { all: data_rows.length };
    for (const row of data_rows) map[row.reason] = (map[row.reason] ?? 0) + 1;
    return map;
  }, [data_rows]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data_rows.filter((row) => {
      if (reason !== "all" && row.reason !== reason) return false;
      if (schemeYear && String(row.schemeYear) !== schemeYear) return false;
      if (!q) return true;
      return [row.fileName, row.subjectName, row.canonicalName, row.printedSubjectCode, row.processingError]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data_rows, reason, schemeYear, search]);

  const activeLabel = active[0]?.label ?? "";
  const processingNow = active.length > 0;
  const blocked = processingNow || Boolean(batch);

  /** Resolves once no paper is being parsed anymore (re-checks every few seconds). */
  async function waitForIdle() {
    for (let i = 0; i < 180; i += 1) {
      const result = await refetch();
      const stillActive = (result.data?.active ?? []).length > 0;
      if (!stillActive) return;
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }

  function markRunning(ids, on) {
    setRunningIds((current) => {
      const next = new Set(current);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });
  }

  async function reprocessOne(row) {
    if (runningIds.has(row.id) || blocked) return false;
    markRunning([row.id], true);
    try {
      await startReprocess(row);
      showToast(`Reprocessing started — ${row.subjectName || row.fileName}`);
      return true;
    } catch (error) {
      showToast(error?.message || "Couldn't reprocess this paper.", { type: "error" });
      return false;
    } finally {
      markRunning([row.id], false);
    }
  }

  async function reprocessAll() {
    const ids = rows.map((row) => row.id);
    if (!ids.length) return;
    setBatch({ done: 0, total: ids.length, failed: 0 });
    markRunning(ids, true);
    let done = 0;
    let failed = 0;
    for (const row of rows) {
      // One at a time: never start a paper while another is still parsing.
      await waitForIdle();
      markRunning([row.id], true);
      try {
        await startReprocess(row);
      } catch {
        failed += 1;
      }
      markRunning([row.id], false);
      done += 1;
      setBatch({ done, total: ids.length, failed });
    }
    markRunning(ids, false);
    setBatch(null);
    showToast(
      failed
        ? `Reprocessed ${done - failed} of ${ids.length} papers. ${failed} could not be started (the server may be busy) — try them again shortly.`
        : `Reprocessed all ${ids.length} papers.`,
      failed ? { type: "error" } : undefined,
    );
    refetch();
  }


  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="space-y-1.5 px-3 pt-2 pb-2 lg:px-5">
          <Banner>
            {isError ? "Couldn't load the reprocess queue. Please refresh the page." : null}
          </Banner>

          <p className="text-[11px] text-slate-500">
            Papers that stopped before question extraction finished. Hit <strong>Reprocess</strong> to run
            them again — one paper at a time, in this order. They stay here until questions are saved.
          </p>
          {processingNow ? (
            <div className="space-y-0.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px]">
              <Loader size="sm" label={<span className="line-clamp-1">Processing {activeLabel}</span>} />
              <p className="pl-6 text-[10px] text-blue-700">
                One at a time — the next paper starts automatically when this one finishes.
              </p>
            </div>
          ) : null}

          <div className="flex items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Subject, code, file…"
              className="min-w-0 flex-1 md:w-52 md:flex-none"
              compact
            />
            <AppButton
              type="button"
              size="xs"
              disabled={blocked || rows.length === 0}
              onClick={reprocessAll}
              className="h-8 shrink-0 whitespace-nowrap px-3"
            >
              {batch
                ? `Reprocessing ${batch.done}/${batch.total}…`
                : processingNow
                  ? "One paper in progress…"
                  : `Reprocess all (${rows.length})`}
            </AppButton>
          </div>

          <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5">
            {[{ value: "all", label: "All" }, ...REPROCESS_REASON_OPTIONS].map((option) => (
              <AppButton
                key={option.value}
                type="button"
                size="xs"
                variant="filter"
                active={reason === option.value}
                onClick={() => setReason(option.value)}
                className="shrink-0"
              >
                {option.label}
                <span className="ml-1 text-[10px] opacity-70">{counts[option.value] ?? 0}</span>
              </AppButton>
            ))}
          </div>

          <SchemeChips label="Scheme" value={schemeYear} onChange={setSchemeYear} options={schemeOptions} />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 lg:px-5">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading reprocess queue…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>
            Nothing to reprocess — every paper has finished.
          </div>
        ) : (
          <div className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-70" : ""}`}>
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((row) => {
                const running = runningIds.has(row.id);
                return (
                  <li key={row.id} className="space-y-2 px-3 py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">
                          {row.subjectName || row.fileName}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {[paperSubtitle(row), examLabel(row)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <span className={`${BADGE} shrink-0 px-1.5 py-0.5 text-[10px] ${REASON_BADGE[row.reason]}`}>
                        {REPROCESS_REASON_LABELS[row.reason]}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-500">{REASON_HINT[row.reason]}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[10px] text-slate-400">
                        Last update {formatDateTimeOrDash(row.updatedAt)}
                      </span>
                      <AppButton
                        type="button"
                        size="xs"
                        disabled={running || blocked}
                        onClick={() => reprocessOne(row)}
                        className="h-7 shrink-0 px-3"
                      >
                        {running ? "Reprocessing…" : blocked ? "Waiting…" : "Reprocess"}
                      </AppButton>
                    </div>
                  </li>
                );
              })}
            </ul>

            <table className="hidden w-full table-fixed text-left text-[12px] md:table">
              <colgroup>
                <col className="w-[26%]" />
                <col className="w-[12%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
                <col className="w-[28%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">Subject</th>
                  <th className="px-3 py-1.5">Exam</th>
                  <th className="px-3 py-1.5">Scheme</th>
                  <th className="px-3 py-1.5">Reason</th>
                  <th className="px-3 py-1.5">Detail</th>
                  <th className="px-3 py-1.5">AI cost</th>
                  <th className="px-3 py-1.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const running = runningIds.has(row.id);
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="min-w-0 px-3 py-2">
                        <p className="truncate font-medium text-slate-900" title={row.subjectName ?? ""}>
                          {row.subjectName || row.fileName}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">{paperSubtitle(row)}</p>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">{examLabel(row)}</td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">{row.schemeYear ?? "—"}</td>
                      <td className="px-3 py-2">
                        <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${REASON_BADGE[row.reason]}`}>
                          {REPROCESS_REASON_LABELS[row.reason]}
                        </span>
                      </td>
                      <td className="min-w-0 px-3 py-2 text-[11px] text-slate-500">
                        <p className="line-clamp-2" title={row.processingError ?? ""}>
                          {row.processingError || REASON_HINT[row.reason]}
                        </p>
                        <p className="text-[10px] text-slate-400">Last update {formatDateTimeOrDash(row.updatedAt)}</p>
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-600"
                        title={paperCostTitle(row.aiCost)}
                      >
                        {formatPaperCost(row.aiCost)}
                      </td>
                      <td className="px-3 py-2">
                        <AppButton
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={running || blocked}
                          onClick={() => reprocessOne(row)}
                          className="h-6 w-auto px-2 text-[10px]"
                        >
                          {running ? "Reprocessing…" : blocked ? "Waiting…" : "Reprocess"}
                        </AppButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
