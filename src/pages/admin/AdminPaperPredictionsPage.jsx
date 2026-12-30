import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import AdminPaperPredictionDetailModal from "../../components/admin/AdminPaperPredictionDetailModal";
import {
  ADMIN_LIST_PAGE_SIZE,
  AdminDateFilter,
  AdminFilterChip,
  AdminStickyTableHeader,
  TruncatedText,
} from "../../components/admin/adminListUi";
import AdminSearchInput, { useAdminPageReset } from "../../components/admin/adminTableUtils";
import { matchesAdminSubjectSearch } from "../../components/admin/adminBulkCardUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import { useGetAdminPredictionReportCandidatesQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateOrDash } from "../../utils/date";

const PAGE_SIZE = ADMIN_LIST_PAGE_SIZE;
/** Load every subject with at least one completed paper; paper-count filter narrows in the UI. */
const FETCH_MIN_PAPERS = 1;
const ELIGIBLE_PAPER_COUNT = 5;

const PAPER_COUNT_FILTER_OPTIONS = [
  { value: "gte5", label: "5 or more" },
  { value: "lte4", label: "4 or less" },
];

const HEADER_COLUMNS = [
  "Subject",
  "University",
  "Program",
  "Branch",
  "Papers",
  "Latest exam",
  "Marks covered",
  "Predicted",
  "Status",
  "Generated",
  "View",
];

const TABLE_COLUMNS = (
  <colgroup>
    <col className="w-[16%]" />
    <col className="w-[11%]" />
    <col className="w-[11%]" />
    <col className="w-[10%]" />
    <col className="w-[6%]" />
    <col className="w-[10%]" />
    <col className="w-[8%]" />
    <col className="w-[7%]" />
    <col className="w-[9%]" />
    <col className="w-[8%]" />
    <col className="w-[4%]" />
  </colgroup>
);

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

function optionMapFromRows(rows, idKey, nameKey) {
  const map = new Map();
  rows.forEach((row) => {
    const id = row[idKey];
    const name = row[nameKey];
    if (!id || !name) return;
    map.set(id, { value: id, label: name });
  });
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function dayStartIso(dateValue) {
  return new Date(`${dateValue}T00:00:00`).getTime();
}

function dayEndIso(dateValue) {
  return new Date(`${dateValue}T23:59:59.999`).getTime();
}

export default function AdminPaperPredictionsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedUniversityIds, setSelectedUniversityIds] = useState([]);
  const [selectedProgramIds, setSelectedProgramIds] = useState([]);
  const [selectedBranches, setSelectedBranches] = useState([]);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedPaperCounts, setSelectedPaperCounts] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const resetToFirstPage = useAdminPageReset(setPage);

  const {
    data: candidates = [],
    isLoading,
    isFetching,
    isError,
  } = useGetAdminPredictionReportCandidatesQuery(FETCH_MIN_PAPERS);

  const universityFilterOptions = useMemo(
    () => optionMapFromRows(candidates, "university_id", "university_name"),
    [candidates],
  );

  const programFilterOptions = useMemo(() => {
    const scoped =
      selectedUniversityIds.length > 0
        ? candidates.filter((row) => selectedUniversityIds.includes(row.university_id))
        : candidates;
    return optionMapFromRows(scoped, "program_id", "program_name");
  }, [candidates, selectedUniversityIds]);

  const branchFilterOptions = useMemo(() => {
    const branches = new Map();
    candidates.forEach((row) => {
      if (!row.branch_name) return;
      branches.set(row.branch_name, { value: row.branch_name, label: row.branch_name });
    });
    return [...branches.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [candidates]);

  const universityLabelById = useMemo(
    () => new Map(universityFilterOptions.map((option) => [option.value, option.label])),
    [universityFilterOptions],
  );
  const programLabelById = useMemo(
    () => new Map(programFilterOptions.map((option) => [option.value, option.label])),
    [programFilterOptions],
  );
  const statusLabelById = useMemo(
    () => new Map(REPORT_STATUS_FILTER_OPTIONS.map((option) => [option.value, option.label])),
    [],
  );
  const paperCountLabelById = useMemo(
    () => new Map(PAPER_COUNT_FILTER_OPTIONS.map((option) => [option.value, option.label])),
    [],
  );

  const filteredCandidates = useMemo(() => {
    return candidates.filter((row) => {
      if (!matchesAdminSubjectSearch(row, search, [row.latest_paper_label, row.university_name, row.program_name])) {
        return false;
      }
      if (selectedUniversityIds.length > 0 && !selectedUniversityIds.includes(row.university_id)) {
        return false;
      }
      if (selectedProgramIds.length > 0 && !selectedProgramIds.includes(row.program_id)) {
        return false;
      }
      if (selectedBranches.length > 0 && !selectedBranches.includes(row.branch_name)) {
        return false;
      }
      const status = normalizeReportStatus(row.report_status);
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(status)) {
        return false;
      }
      if (selectedPaperCounts.length > 0) {
        const paperCount = Number(row.completed_paper_count ?? 0);
        const matchesGte = selectedPaperCounts.includes("gte5") && paperCount >= ELIGIBLE_PAPER_COUNT;
        const matchesLte = selectedPaperCounts.includes("lte4") && paperCount <= ELIGIBLE_PAPER_COUNT - 1;
        if (!matchesGte && !matchesLte) return false;
      }
      if (dateFrom || dateTo) {
        if (!row.report_generated_at) return false;
        const generatedAt = new Date(row.report_generated_at).getTime();
        if (dateFrom && generatedAt < dayStartIso(dateFrom)) return false;
        if (dateTo && generatedAt > dayEndIso(dateTo)) return false;
      }
      return true;
    });
  }, [
    candidates,
    search,
    selectedUniversityIds,
    selectedProgramIds,
    selectedBranches,
    selectedStatuses,
    selectedPaperCounts,
    dateFrom,
    dateTo,
  ]);

  const totalCount = filteredCandidates.length;
  const rows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredCandidates.slice(start, start + PAGE_SIZE);
  }, [filteredCandidates, page]);

  const showTableHeader = !isLoading && rows.length > 0;

  const activeChips = useMemo(() => {
    const chips = [];
    const trimmedSearch = search.trim();
    if (trimmedSearch) {
      chips.push({
        key: "search",
        label: `Search: ${trimmedSearch}`,
        onRemove: () => {
          setSearch("");
          setPage(1);
        },
      });
    }
    for (const universityId of selectedUniversityIds) {
      chips.push({
        key: `university-${universityId}`,
        label: `University: ${universityLabelById.get(universityId) ?? "Selected"}`,
        onRemove: () => {
          setSelectedUniversityIds((current) => current.filter((value) => value !== universityId));
          setPage(1);
        },
      });
    }
    for (const programId of selectedProgramIds) {
      chips.push({
        key: `program-${programId}`,
        label: `Program: ${programLabelById.get(programId) ?? "Selected"}`,
        onRemove: () => {
          setSelectedProgramIds((current) => current.filter((value) => value !== programId));
          setPage(1);
        },
      });
    }
    for (const branch of selectedBranches) {
      chips.push({
        key: `branch-${branch}`,
        label: `Branch: ${branch}`,
        onRemove: () => {
          setSelectedBranches((current) => current.filter((value) => value !== branch));
          setPage(1);
        },
      });
    }
    for (const status of selectedStatuses) {
      chips.push({
        key: `status-${status}`,
        label: `Status: ${statusLabelById.get(status) ?? status}`,
        onRemove: () => {
          setSelectedStatuses((current) => current.filter((value) => value !== status));
          setPage(1);
        },
      });
    }
    for (const paperCount of selectedPaperCounts) {
      chips.push({
        key: `papers-${paperCount}`,
        label: `Papers: ${paperCountLabelById.get(paperCount) ?? paperCount}`,
        onRemove: () => {
          setSelectedPaperCounts((current) => current.filter((value) => value !== paperCount));
          setPage(1);
        },
      });
    }
    if (dateFrom) {
      chips.push({
        key: "date-from",
        label: `From: ${dateFrom}`,
        onRemove: () => {
          setDateFrom("");
          setPage(1);
        },
      });
    }
    if (dateTo) {
      chips.push({
        key: "date-to",
        label: `To: ${dateTo}`,
        onRemove: () => {
          setDateTo("");
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    search,
    selectedUniversityIds,
    selectedProgramIds,
    selectedBranches,
    selectedStatuses,
    selectedPaperCounts,
    dateFrom,
    dateTo,
    universityLabelById,
    programLabelById,
    statusLabelById,
    paperCountLabelById,
  ]);

  const activeFilterCount =
    selectedUniversityIds.length +
    selectedProgramIds.length +
    selectedBranches.length +
    selectedStatuses.length +
    selectedPaperCounts.length +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  function clearAllFilters() {
    setSearch("");
    setSelectedUniversityIds([]);
    setSelectedProgramIds([]);
    setSelectedBranches([]);
    setSelectedStatuses([]);
    setSelectedPaperCounts([]);
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  function handleUniversityChange(next) {
    setSelectedUniversityIds(next);
    setSelectedProgramIds((current) => {
      if (next.length === 0) return current;
      const allowed = new Set(
        candidates
          .filter((row) => next.includes(row.university_id))
          .map((row) => row.program_id),
      );
      return current.filter((id) => allowed.has(id));
    });
    setPage(1);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>
            {isError
              ? "Couldn't load paper predictions. Please refresh the page."
              : null}
          </Banner>

          <div className="flex items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="Subject, code, exam…"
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
              filtersOpen ? "grid" : "hidden"
            } grid-cols-2 gap-1.5 pt-2 md:flex md:flex-row md:flex-wrap md:items-center md:gap-1.5 md:pt-1.5`}
          >
            {universityFilterOptions.length > 1 ? (
              <MultiSelectFilter
                label="University"
                options={universityFilterOptions}
                selected={selectedUniversityIds}
                onChange={handleUniversityChange}
                compact
                alwaysSearchable
              />
            ) : null}

            {programFilterOptions.length > 1 ? (
              <MultiSelectFilter
                label="Program"
                options={programFilterOptions}
                selected={selectedProgramIds}
                onChange={resetToFirstPage(setSelectedProgramIds)}
                compact
                alwaysSearchable
              />
            ) : null}

            {branchFilterOptions.length > 1 ? (
              <MultiSelectFilter
                label="Branch"
                options={branchFilterOptions}
                selected={selectedBranches}
                onChange={resetToFirstPage(setSelectedBranches)}
                compact
                alwaysSearchable
              />
            ) : null}

            <MultiSelectFilter
              label="Status"
              options={REPORT_STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={resetToFirstPage(setSelectedStatuses)}
              compact
            />

            <MultiSelectFilter
              label="Papers"
              options={PAPER_COUNT_FILTER_OPTIONS}
              selected={selectedPaperCounts}
              onChange={resetToFirstPage(setSelectedPaperCounts)}
              compact
            />

            <AdminDateFilter label="From" value={dateFrom} onChange={resetToFirstPage(setDateFrom)} />
            <AdminDateFilter label="To" value={dateTo} onChange={resetToFirstPage(setDateTo)} />
          </div>

          {activeChips.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {activeChips.map((chip) => (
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

        {showTableHeader ? (
          <div className="hidden md:block">
            <AdminStickyTableHeader columns={HEADER_COLUMNS} colgroup={TABLE_COLUMNS} />
          </div>
        ) : null}
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTableHeader ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading paper predictions…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>
            No subjects with completed papers match your filters.
          </div>
        ) : (
          <div
            className={`overflow-hidden border border-slate-200 bg-white shadow-sm md:border-t-0 ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((row) => {
                const status = reportStatusBadge(row.report_status);
                const meta = [row.university_name, row.program_name, row.branch_name].filter(Boolean).join(" · ");
                return (
                  <li key={row.subject_id} className="space-y-2 px-3 py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">
                          {row.subject_name || "—"}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">{row.canonical_name || ""}</p>
                      </div>
                      <span className={`${BADGE} shrink-0 px-1.5 py-0.5 text-[10px] ${status.variant}`}>
                        {status.label}
                      </span>
                    </div>

                    {meta ? <p className="text-[11px] text-slate-500">{meta}</p> : null}

                    <div className="grid grid-cols-3 gap-2 rounded-md bg-slate-50 px-2.5 py-2 text-[11px]">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Papers</p>
                        <p className="font-semibold text-slate-800">{row.completed_paper_count ?? "—"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Marks</p>
                        <p className="font-semibold text-slate-800">
                          {row.marks_rate == null ? "—" : `${row.marks_rate}%`}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Predicted</p>
                        <p className="font-semibold text-slate-800">
                          {row.predicted_question_count == null ? "—" : row.predicted_question_count}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span className="min-w-0 truncate">
                        {row.latest_paper_label ? `Latest: ${row.latest_paper_label}` : "No papers yet"}
                        {row.report_generated_at ? ` · ${formatDateOrDash(row.report_generated_at)}` : ""}
                      </span>
                      <AppButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        className="h-7 w-auto shrink-0 px-3 text-[11px]"
                        onClick={() => setSelectedSubject(row)}
                      >
                        View
                      </AppButton>
                    </div>
                  </li>
                );
              })}
            </ul>
            <table className="hidden w-full table-fixed text-left text-[12px] md:table">
              {TABLE_COLUMNS}
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const status = reportStatusBadge(row.report_status);
                  return (
                    <tr key={row.subject_id} className="align-top">
                      <td className="min-w-0 px-3 py-2">
                        <TruncatedText
                          text={row.subject_name || "—"}
                          popoverTitle="Subject"
                          className="text-[12px] font-medium leading-snug text-slate-900"
                        />
                        <p className="truncate text-[10px] text-slate-400">{row.canonical_name || ""}</p>
                      </td>
                      <td className="min-w-0 px-3 py-2">
                        <TruncatedText text={row.university_name ?? "—"} popoverTitle="University" />
                      </td>
                      <td className="min-w-0 px-3 py-2">
                        <TruncatedText text={row.program_name ?? "—"} popoverTitle="Program" />
                      </td>
                      <td className="min-w-0 px-3 py-2">
                        <TruncatedText text={row.branch_name ?? "—"} popoverTitle="Branch" />
                      </td>
                      <td className="px-3 py-2 text-[11px] font-semibold text-slate-700">
                        {row.completed_paper_count ?? "—"}
                      </td>
                      <td className="min-w-0 px-3 py-2">
                        <TruncatedText text={row.latest_paper_label ?? "—"} popoverTitle="Latest exam" />
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-700">
                        {row.marks_rate == null
                          ? "—"
                          : row.total_marks != null
                            ? `${row.marks_rate}% (${row.prepared_marks ?? 0}/${row.total_marks})`
                            : `${row.marks_rate}%`}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-700">
                        {row.predicted_question_count == null ? "—" : row.predicted_question_count}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${status.variant}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500">
                        {formatDateOrDash(row.report_generated_at)}
                      </td>
                      <td className="px-2 py-2">
                        <AppButton
                          type="button"
                          variant="secondary"
                          size="xs"
                          className="h-5 w-auto px-1.5 text-[9px]"
                          onClick={() => setSelectedSubject(row)}
                        >
                          View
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

      <div className="sticky bottom-0 z-20 shrink-0 border-t border-slate-200/90 bg-white/95 px-3 py-1.5 backdrop-blur-sm lg:px-5">
        <AdminPagination
          page={page}
          pageSize={PAGE_SIZE}
          totalCount={totalCount}
          onPageChange={setPage}
        />
      </div>

      {selectedSubject ? (
        <AdminPaperPredictionDetailModal
          subject={selectedSubject}
          onClose={() => setSelectedSubject(null)}
        />
      ) : null}
    </div>
  );
}
