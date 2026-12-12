import { useEffect, useMemo, useState } from "react";
import {
  AdminDateFilter,
  AdminFilterChip,
} from "../../components/admin/adminListUi";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import {
  useGetAdminInsightsOverviewQuery,
  useGetAdminSubjectOptionsQuery,
} from "../../store/contentApi";
import { formatCurrency } from "../../utils/currency";
import { subjectPaymentLabel } from "../../utils/subjectDisplay";
import { DASHBOARD_CHART_COLORS } from "../../utils/dashboardOverview";
import { supabase } from "../../utils/supabase";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/component/AdminInsightsPage.scss";

const SEMESTER_OPTIONS = Array.from({ length: 8 }, (_, index) => ({
  value: String(index + 1),
  label: `Semester ${index + 1}`,
}));

const STATUS_COLORS = {
  completed: "#059669",
  pending: "#d97706",
  failed: "#dc2626",
  expired: "#94a3b8",
  ready: "#059669",
  generating: "#2563eb",
  none: "#94a3b8",
  verified: "#059669",
  unverified: "#94a3b8",
  thin: "#d97706",
  in_progress: "#2563eb",
  resolved: "#059669",
  dismissed: "#94a3b8",
  suggestion: "#2563eb",
  complaint: "#dc2626",
  other: "#94a3b8",
  dispute: "#dc2626",
  not_activated: "#d97706",
  wrong_amount: "#ea580c",
  refund: "#7c3aed",
  viewed: "#94a3b8",
  practiced: "#2563eb",
  mastered: "#059669",
  "0-20": "#fca5a5",
  "21-40": "#fdba74",
  "41-60": "#fbbf24",
  "61-80": "#34d399",
  "81-100": "#059669",
  unknown: "#94a3b8",
  "rating-1": "#fca5a5",
  "rating-2": "#fdba74",
  "rating-3": "#fbbf24",
  "rating-4": "#34d399",
  "rating-5": "#059669",
};

const EMPTY_INSIGHTS = {
  kpis: {},
  revenue_trend: [],
  hot_subjects: [],
  unlocks_by_branch: [],
  signups_trend: [],
  order_status_mix: [],
  discount_mix: [],
  users_by_semester: [],
  verification_mix: [],
  papers_by_semester: [],
  paper_depth_mix: [],
  prediction_coverage: [],
  ratings_mix: [],
  ai_cost_trend: [],
  marks_covered_histogram: [],
  model_paper_coverage: [],
  feedback_by_category: [],
  feedback_trend: [],
  payment_query_status_mix: [],
  payment_query_category_mix: [],
  bookmarks_trend: [],
  bookmarks_by_branch: [],
  search_trend: [],
  credit_pack_trend: [],
  progress_status_mix: [],
};

function formatUsdCost(amount) {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return "$0.00";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
      maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
    }).format(value);
  } catch {
    return `$ ${value.toFixed(2)}`;
  }
}

function formatTokenCount(value) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return n.toLocaleString("en-IN");
}

function defaultDateFrom() {
  const date = new Date();
  date.setDate(date.getDate() - 90);
  return date.toISOString().slice(0, 10);
}

function toDayStartIso(dateValue) {
  if (!dateValue) return undefined;
  return new Date(`${dateValue}T00:00:00`).toISOString();
}

function toDayEndIso(dateValue) {
  if (!dateValue) return undefined;
  return new Date(`${dateValue}T23:59:59.999`).toISOString();
}

function ChartPanel({ title, description, children, empty = false, emptyLabel = "No data for this range." }) {
  return (
    <article className="dashboard-chart">
      <header className="dashboard-chart__head">
        <h2 className="dashboard-chart__title">{title}</h2>
        {description ? <p className="dashboard-chart__desc">{description}</p> : null}
      </header>
      <div className="dashboard-chart__body">
        {empty ? <p className="dashboard-chart__empty">{emptyLabel}</p> : children}
      </div>
    </article>
  );
}

function MoneyTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="dashboard-chart__tooltip-row">
          <span className="dashboard-chart__tooltip-dot" style={{ background: entry.color }} />
          {entry.name}: <strong>{formatCurrency(Number(entry.value ?? 0))}</strong>
        </p>
      ))}
    </div>
  );
}

function AiCostTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload ?? {};
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{label || row.label || row.model_name}</p>
      <p className="dashboard-chart__tooltip-row">
        Cost: <strong>{formatUsdCost(row.cost)}</strong>
      </p>
      {row.extractions != null ? (
        <p className="dashboard-chart__tooltip-row">
          Extractions: <strong>{Number(row.extractions).toLocaleString("en-IN")}</strong>
        </p>
      ) : null}
      {row.input_tokens != null || row.output_tokens != null ? (
        <p className="dashboard-chart__tooltip-row">
          Tokens:{" "}
          <strong>
            {formatTokenCount(row.input_tokens)} in / {formatTokenCount(row.output_tokens)} out
          </strong>
        </p>
      ) : null}
      {row.provider ? (
        <p className="dashboard-chart__tooltip-row">
          Provider: <strong>{row.provider}</strong>
        </p>
      ) : null}
    </div>
  );
}

function HotSubjectTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{row?.subject_name || row?.name}</p>
      {row?.branch_name ? (
        <p className="dashboard-chart__tooltip-row text-slate-500">{row.branch_name}</p>
      ) : null}
      <p className="dashboard-chart__tooltip-row">
        Unlocks: <strong>{Number(row?.unlock_count ?? 0).toLocaleString("en-IN")}</strong>
      </p>
      <p className="dashboard-chart__tooltip-row">
        Revenue: <strong>{formatCurrency(Number(row?.revenue ?? 0))}</strong>
      </p>
    </div>
  );
}

function dayAxisInterval(length) {
  if (length <= 14) return 0;
  if (length <= 31) return 1;
  if (length <= 60) return 3;
  return Math.max(6, Math.ceil(length / 12) - 1);
}

function CountTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="dashboard-chart__tooltip-row">
          <span className="dashboard-chart__tooltip-dot" style={{ background: entry.color }} />
          {entry.name}: <strong>{Number(entry.value ?? 0).toLocaleString("en-IN")}</strong>
        </p>
      ))}
    </div>
  );
}

function KpiCard({ label, value, hint }) {
  return (
    <div className="admin-insights__kpi">
      <p className="admin-insights__kpi-label">{label}</p>
      <p className="admin-insights__kpi-value">{value}</p>
      {hint ? <p className="admin-insights__kpi-hint">{hint}</p> : null}
    </div>
  );
}

function PieTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const count = Number(row?.value ?? row?.count ?? row?.unlock_count ?? row?.order_count ?? 0);
  return (
    <div className="dashboard-chart__tooltip">
      <p className="dashboard-chart__tooltip-title">{row?.label ?? row?.name}</p>
      <p className="dashboard-chart__tooltip-row">
        Count: <strong>{count.toLocaleString("en-IN")}</strong>
      </p>
      {row?.revenue != null ? (
        <p className="dashboard-chart__tooltip-row">
          Revenue: <strong>{formatCurrency(Number(row.revenue))}</strong>
        </p>
      ) : null}
    </div>
  );
}

function MixLegend({ items }) {
  if (!items.length) return null;
  return (
    <ul className="dashboard-chart__legend">
      {items.map((item) => (
        <li key={item.key} className="dashboard-chart__legend-item">
          <span className="dashboard-chart__legend-dot" style={{ background: item.color }} />
          {item.label}
          <span className="text-slate-400">({item.value})</span>
        </li>
      ))}
    </ul>
  );
}

function MixPieChart({ rows, colorKey = "key" }) {
  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie data={rows} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
            {rows.map((row, index) => (
              <Cell
                key={row[colorKey] ?? row.key ?? row.status ?? row.name ?? index}
                fill={pieColor(row[colorKey] ?? row.key ?? row.status, index)}
              />
            ))}
          </Pie>
          <Tooltip content={<PieTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <MixLegend
        items={rows.map((row, index) => ({
          key: String(row[colorKey] ?? row.key ?? row.status ?? row.name ?? index),
          label: row.name,
          value: row.value,
          color: pieColor(row[colorKey] ?? row.key ?? row.status, index),
        }))}
      />
    </>
  );
}

function pieColor(key, index) {
  return STATUS_COLORS[key] ?? DASHBOARD_CHART_COLORS.pie[index % DASHBOARD_CHART_COLORS.pie.length];
}

function toCountRows(rows, valueKey = "count") {
  return (rows ?? [])
    .map((row) => ({
      ...row,
      name: row.label ?? row.name ?? row.key ?? row.status,
      value: Number(row[valueKey] ?? row.count ?? row.students ?? 0),
    }))
    .filter((row) => row.value > 0);
}

export default function AdminInsightsPage() {
  const [dateFrom, setDateFrom] = useState(defaultDateFrom);
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedUniversityIds, setSelectedUniversityIds] = useState([]);
  const [selectedProgramIds, setSelectedProgramIds] = useState([]);
  const [selectedBranchIds, setSelectedBranchIds] = useState([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [selectedSemesters, setSelectedSemesters] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [branches, setBranches] = useState([]);

  const { data: subjects = [] } = useGetAdminSubjectOptionsQuery();

  useEffect(() => {
    let mounted = true;
    Promise.all([
      supabase.from("university").select("id, name").eq("is_active", true).order("name"),
      supabase.from("program").select("id, name, university_id").eq("is_active", true).order("name"),
      supabase.from("branch").select("id, name, program_id").eq("is_active", true).order("name"),
    ]).then(([uniRes, progRes, branchRes]) => {
      if (!mounted) return;
      setUniversities(uniRes.data ?? []);
      setPrograms(progRes.data ?? []);
      setBranches(branchRes.data ?? []);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const universityFilterOptions = useMemo(
    () => universities.map((row) => ({ value: row.id, label: row.name })),
    [universities],
  );

  const programFilterOptions = useMemo(() => {
    const scoped =
      selectedUniversityIds.length > 0
        ? programs.filter((row) => selectedUniversityIds.includes(row.university_id))
        : programs;
    return scoped.map((row) => ({ value: row.id, label: row.name }));
  }, [programs, selectedUniversityIds]);

  const branchFilterOptions = useMemo(() => {
    const allowedProgramIds =
      selectedProgramIds.length > 0
        ? new Set(selectedProgramIds)
        : selectedUniversityIds.length > 0
          ? new Set(
              programs
                .filter((row) => selectedUniversityIds.includes(row.university_id))
                .map((row) => row.id),
            )
          : null;
    const scoped = allowedProgramIds
      ? branches.filter((row) => allowedProgramIds.has(row.program_id))
      : branches;
    return scoped.map((row) => ({ value: row.id, label: row.name }));
  }, [branches, programs, selectedProgramIds, selectedUniversityIds]);

  const subjectFilterOptions = useMemo(
    () =>
      subjects.map((subject) => ({
        value: subject.id,
        label: subjectPaymentLabel(subject),
      })),
    [subjects],
  );

  const universityLabelById = useMemo(
    () => new Map(universityFilterOptions.map((option) => [option.value, option.label])),
    [universityFilterOptions],
  );
  const programLabelById = useMemo(
    () => new Map(programFilterOptions.map((option) => [option.value, option.label])),
    [programFilterOptions],
  );
  const branchLabelById = useMemo(
    () => new Map(branchFilterOptions.map((option) => [option.value, option.label])),
    [branchFilterOptions],
  );
  const subjectLabelById = useMemo(
    () => new Map(subjectFilterOptions.map((option) => [option.value, option.label])),
    [subjectFilterOptions],
  );

  const queryArgs = useMemo(
    () => ({
      universityIds: selectedUniversityIds,
      programIds: selectedProgramIds,
      branchIds: selectedBranchIds,
      subjectIds: selectedSubjectIds,
      semesters: selectedSemesters.map(Number),
      dateFrom: toDayStartIso(dateFrom),
      dateTo: toDayEndIso(dateTo),
      hotLimit: 10,
    }),
    [
      selectedUniversityIds,
      selectedProgramIds,
      selectedBranchIds,
      selectedSubjectIds,
      selectedSemesters,
      dateFrom,
      dateTo,
    ],
  );

  const { data, isLoading, isFetching, isError } = useGetAdminInsightsOverviewQuery(queryArgs);
  const insights = data ?? EMPTY_INSIGHTS;
  const kpis = insights.kpis ?? {};

  const revenueTrend = useMemo(
    () =>
      (insights.revenue_trend ?? []).map((row) => ({
        ...row,
        unlock_revenue: Number(row.unlock_revenue ?? 0),
        credit_revenue: Number(row.credit_revenue ?? 0),
        total: Number(row.total ?? 0),
      })),
    [insights.revenue_trend],
  );

  const hotSubjects = useMemo(
    () =>
      (insights.hot_subjects ?? [])
        .map((row) => ({
          ...row,
          name: row.canonical_name || row.subject_name || "Subject",
          revenue: Number(row.revenue ?? 0),
          unlock_count: Number(row.unlock_count ?? 0),
        }))
        .sort((a, b) => b.unlock_count - a.unlock_count || b.revenue - a.revenue),
    [insights.hot_subjects],
  );

  const unlocksByBranch = useMemo(
    () =>
      (insights.unlocks_by_branch ?? []).map((row) => ({
        ...row,
        name: row.branch_name || "Branch",
        label: row.branch_name || "Branch",
        revenue: Number(row.revenue ?? 0),
        unlock_count: Number(row.unlock_count ?? 0),
        value: Number(row.unlock_count ?? 0),
      })),
    [insights.unlocks_by_branch],
  );

  const signupsTrend = useMemo(
    () =>
      (insights.signups_trend ?? []).map((row) => ({
        ...row,
        signups: Number(row.signups ?? 0),
      })),
    [insights.signups_trend],
  );

  const orderStatusMix = useMemo(() => toCountRows(insights.order_status_mix), [insights.order_status_mix]);
  const discountMix = useMemo(
    () =>
      (insights.discount_mix ?? []).map((row) => ({
        ...row,
        name: row.label,
        order_count: Number(row.order_count ?? 0),
        revenue: Number(row.revenue ?? 0),
        value: Number(row.order_count ?? 0),
      })),
    [insights.discount_mix],
  );
  const usersBySemester = useMemo(
    () =>
      (insights.users_by_semester ?? []).map((row) => ({
        ...row,
        name: Number(row.semester) === 0 ? "Unknown" : row.label,
        students: Number(row.students ?? 0),
      })),
    [insights.users_by_semester],
  );
  const verificationMix = useMemo(() => toCountRows(insights.verification_mix), [insights.verification_mix]);
  const papersBySemester = useMemo(
    () =>
      (insights.papers_by_semester ?? []).map((row) => ({
        ...row,
        name: row.label,
        papers: Number(row.papers ?? 0),
        subjects: Number(row.subjects ?? 0),
      })),
    [insights.papers_by_semester],
  );
  const paperDepthMix = useMemo(() => toCountRows(insights.paper_depth_mix), [insights.paper_depth_mix]);
  const predictionCoverage = useMemo(
    () => toCountRows(insights.prediction_coverage),
    [insights.prediction_coverage],
  );
  const ratingsMix = useMemo(() => toCountRows(insights.ratings_mix), [insights.ratings_mix]);
  const aiCostTrend = useMemo(
    () =>
      (insights.ai_cost_trend ?? []).map((row) => ({
        ...row,
        cost: Number(row.cost ?? 0),
        extractions: Number(row.extractions ?? 0),
        input_tokens: Number(row.input_tokens ?? 0),
        output_tokens: Number(row.output_tokens ?? 0),
      })),
    [insights.ai_cost_trend],
  );
  const marksCoveredHistogram = useMemo(
    () => toCountRows(insights.marks_covered_histogram),
    [insights.marks_covered_histogram],
  );
  const modelPaperCoverage = useMemo(
    () => toCountRows(insights.model_paper_coverage),
    [insights.model_paper_coverage],
  );
  const feedbackByCategory = useMemo(
    () => toCountRows(insights.feedback_by_category),
    [insights.feedback_by_category],
  );
  const feedbackTrend = useMemo(
    () =>
      (insights.feedback_trend ?? []).map((row) => ({
        ...row,
        count: Number(row.count ?? 0),
      })),
    [insights.feedback_trend],
  );
  const paymentQueryStatusMix = useMemo(
    () => toCountRows(insights.payment_query_status_mix),
    [insights.payment_query_status_mix],
  );
  const paymentQueryCategoryMix = useMemo(
    () => toCountRows(insights.payment_query_category_mix),
    [insights.payment_query_category_mix],
  );
  const bookmarksTrend = useMemo(
    () =>
      (insights.bookmarks_trend ?? []).map((row) => ({
        ...row,
        count: Number(row.count ?? 0),
      })),
    [insights.bookmarks_trend],
  );
  const bookmarksByBranch = useMemo(
    () =>
      (insights.bookmarks_by_branch ?? []).map((row) => ({
        ...row,
        name: row.branch_name || row.label || "Branch",
        label: row.branch_name || row.label || "Branch",
        value: Number(row.count ?? 0),
        count: Number(row.count ?? 0),
      })),
    [insights.bookmarks_by_branch],
  );
  const searchTrend = useMemo(
    () =>
      (insights.search_trend ?? []).map((row) => ({
        ...row,
        searches: Number(row.searches ?? 0),
      })),
    [insights.search_trend],
  );
  const creditPackTrend = useMemo(
    () =>
      (insights.credit_pack_trend ?? []).map((row) => ({
        ...row,
        packs: Number(row.packs ?? 0),
        credits_sold: Number(row.credits_sold ?? 0),
        revenue: Number(row.revenue ?? 0),
      })),
    [insights.credit_pack_trend],
  );
  const progressStatusMix = useMemo(
    () => toCountRows(insights.progress_status_mix),
    [insights.progress_status_mix],
  );

  const predictionReadyPct = useMemo(() => {
    const eligible = Number(kpis.prediction_eligible ?? 0);
    const ready = Number(kpis.prediction_ready ?? 0);
    if (!eligible) return null;
    return Math.round((ready / eligible) * 100);
  }, [kpis.prediction_eligible, kpis.prediction_ready]);

  const activeChips = useMemo(() => {
    const chips = [];
    for (const id of selectedUniversityIds) {
      chips.push({
        key: `uni-${id}`,
        label: `University: ${universityLabelById.get(id) ?? "Selected"}`,
        onRemove: () => setSelectedUniversityIds((current) => current.filter((value) => value !== id)),
      });
    }
    for (const id of selectedProgramIds) {
      chips.push({
        key: `prog-${id}`,
        label: `Program: ${programLabelById.get(id) ?? "Selected"}`,
        onRemove: () => setSelectedProgramIds((current) => current.filter((value) => value !== id)),
      });
    }
    for (const id of selectedBranchIds) {
      chips.push({
        key: `branch-${id}`,
        label: `Branch: ${branchLabelById.get(id) ?? "Selected"}`,
        onRemove: () => setSelectedBranchIds((current) => current.filter((value) => value !== id)),
      });
    }
    for (const id of selectedSubjectIds) {
      chips.push({
        key: `subject-${id}`,
        label: `Subject: ${subjectLabelById.get(id) ?? "Selected"}`,
        onRemove: () => setSelectedSubjectIds((current) => current.filter((value) => value !== id)),
      });
    }
    for (const semester of selectedSemesters) {
      chips.push({
        key: `sem-${semester}`,
        label: `Semester ${semester}`,
        onRemove: () => setSelectedSemesters((current) => current.filter((value) => value !== semester)),
      });
    }
    if (dateFrom) {
      chips.push({
        key: "from",
        label: `From: ${dateFrom}`,
        onRemove: () => setDateFrom(""),
      });
    }
    if (dateTo) {
      chips.push({
        key: "to",
        label: `To: ${dateTo}`,
        onRemove: () => setDateTo(""),
      });
    }
    return chips;
  }, [
    selectedUniversityIds,
    selectedProgramIds,
    selectedBranchIds,
    selectedSubjectIds,
    selectedSemesters,
    dateFrom,
    dateTo,
    universityLabelById,
    programLabelById,
    branchLabelById,
    subjectLabelById,
  ]);

  function clearAllFilters() {
    setSelectedUniversityIds([]);
    setSelectedProgramIds([]);
    setSelectedBranchIds([]);
    setSelectedSubjectIds([]);
    setSelectedSemesters([]);
    setDateFrom(defaultDateFrom());
    setDateTo(new Date().toISOString().slice(0, 10));
  }

  function handleUniversityChange(next) {
    setSelectedUniversityIds(next);
    setSelectedProgramIds((current) => {
      if (next.length === 0) return current;
      const allowed = new Set(
        programs.filter((row) => next.includes(row.university_id)).map((row) => row.id),
      );
      return current.filter((id) => allowed.has(id));
    });
    setSelectedBranchIds((current) => {
      if (next.length === 0) return current;
      const allowedPrograms = new Set(
        programs.filter((row) => next.includes(row.university_id)).map((row) => row.id),
      );
      const allowedBranches = new Set(
        branches.filter((row) => allowedPrograms.has(row.program_id)).map((row) => row.id),
      );
      return current.filter((id) => allowedBranches.has(id));
    });
  }

  function handleProgramChange(next) {
    setSelectedProgramIds(next);
    setSelectedBranchIds((current) => {
      if (next.length === 0) return current;
      const allowed = new Set(
        branches.filter((row) => next.includes(row.program_id)).map((row) => row.id),
      );
      return current.filter((id) => allowed.has(id));
    });
  }

  return (
    <div className="admin-insights">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load insights. Please refresh the page." : null}</Banner>

          <div className="flex flex-wrap items-center gap-1.5">
            {universityFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="University"
                options={universityFilterOptions}
                selected={selectedUniversityIds}
                onChange={handleUniversityChange}
                compact
                alwaysSearchable
              />
            ) : null}

            {programFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Program"
                options={programFilterOptions}
                selected={selectedProgramIds}
                onChange={handleProgramChange}
                compact
                alwaysSearchable
              />
            ) : null}

            {branchFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Branch"
                options={branchFilterOptions}
                selected={selectedBranchIds}
                onChange={setSelectedBranchIds}
                compact
                alwaysSearchable
              />
            ) : null}

            <MultiSelectFilter
              label="Semester"
              options={SEMESTER_OPTIONS}
              selected={selectedSemesters}
              onChange={setSelectedSemesters}
              compact
            />

            {subjectFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Subject"
                options={subjectFilterOptions}
                selected={selectedSubjectIds}
                onChange={setSelectedSubjectIds}
                compact
                alwaysSearchable
              />
            ) : null}

            <AdminDateFilter label="From" value={dateFrom} onChange={setDateFrom} />
            <AdminDateFilter label="To" value={dateTo} onChange={setDateTo} />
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
                Reset filters
              </AppButton>
            </div>
          ) : null}
        </div>
      </div>

      <div className={`admin-insights__scroll${isFetching ? " opacity-70" : ""}`}>
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader label="Loading insights…" />
          </div>
        ) : (
          <>
            <div className="admin-insights__kpis">
              <KpiCard
                label="Revenue"
                value={formatCurrency(Number(kpis.revenue ?? 0))}
                hint="Unlocks + credit packs"
              />
              <KpiCard
                label="Paying users"
                value={Number(kpis.paying_users ?? 0).toLocaleString("en-IN")}
                hint={`${Number(kpis.unlocks_sold ?? 0).toLocaleString("en-IN")} subjects sold`}
              />
              <KpiCard
                label="Signups"
                value={Number(kpis.signups ?? 0).toLocaleString("en-IN")}
                hint={`${Number(kpis.students ?? 0).toLocaleString("en-IN")} students total`}
              />
              <KpiCard
                label="Completed papers"
                value={Number(kpis.completed_papers ?? 0).toLocaleString("en-IN")}
                hint={`${Number(kpis.subjects ?? 0).toLocaleString("en-IN")} subjects in filter`}
              />
              <KpiCard
                label="Prediction ready"
                value={
                  predictionReadyPct == null
                    ? "—"
                    : `${predictionReadyPct}%`
                }
                hint={`${Number(kpis.prediction_ready ?? 0)} / ${Number(kpis.prediction_eligible ?? 0)} eligible`}
              />
              <KpiCard
                label="AI extraction cost"
                value={formatUsdCost(kpis.ai_cost_total)}
                hint={`${Number(kpis.ai_extractions ?? 0).toLocaleString("en-IN")} runs · ${formatTokenCount(kpis.ai_input_tokens)} / ${formatTokenCount(kpis.ai_output_tokens)} tokens (catalog filter)`}
              />
              <KpiCard
                label="Open payment tickets"
                value={Number(kpis.payment_queries_open ?? 0).toLocaleString("en-IN")}
                hint={`${Number(kpis.feedback_count ?? 0).toLocaleString("en-IN")} feedback notes`}
              />
              <KpiCard
                label="Engagement"
                value={Number(kpis.searches ?? 0).toLocaleString("en-IN")}
                hint={`${Number(kpis.bookmarks ?? 0).toLocaleString("en-IN")} bookmarks · ${Number(kpis.credits_sold ?? 0).toLocaleString("en-IN")} credits sold`}
              />
            </div>

            <div className="admin-insights__grid">
              <ChartPanel
                title="Revenue by day"
                description="Unlock vs credit pack revenue, plus daily total."
                empty={revenueTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={revenueTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(revenueTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      tickFormatter={(value) =>
                        value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
                      }
                    />
                    <Tooltip content={<MoneyTooltip />} />
                    <Legend
                      wrapperStyle={{ fontSize: 11, fontWeight: 600, color: "#475569" }}
                      iconType="circle"
                    />
                    <Line
                      type="monotone"
                      dataKey="unlock_revenue"
                      name="Unlocks"
                      stroke={DASHBOARD_CHART_COLORS.papers}
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="credit_revenue"
                      name="Credits"
                      stroke={DASHBOARD_CHART_COLORS.questions}
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Total"
                      stroke="#0f172a"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Signups by day"
                description="New student accounts created each day in this range."
                empty={signupsTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={signupsTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(signupsTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="signups"
                      name="Signups"
                      stroke={DASHBOARD_CHART_COLORS.questions}
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Hot subjects"
                description="Top subjects by unlock count (labels show exact unlocks)."
                empty={hotSubjects.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={hotSubjects} margin={{ top: 18, right: 12, left: -8, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="name"
                      interval={0}
                      angle={-28}
                      textAnchor="end"
                      height={52}
                      tick={{ fontSize: 9, fill: "#475569", fontWeight: 600 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      label={{
                        value: "Unlocks",
                        angle: -90,
                        position: "insideLeft",
                        style: { fontSize: 10, fill: "#94a3b8" },
                      }}
                    />
                    <Tooltip content={<HotSubjectTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="unlock_count"
                      name="Unlocks"
                      stroke={DASHBOARD_CHART_COLORS.papers}
                      strokeWidth={2.25}
                      dot={{ r: 4, fill: DASHBOARD_CHART_COLORS.papers }}
                      activeDot={{ r: 6 }}
                    >
                      <LabelList
                        dataKey="unlock_count"
                        position="top"
                        offset={8}
                        style={{ fontSize: 10, fontWeight: 700, fill: "#0f172a" }}
                      />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Unlocks by branch"
                description="Subject unlock volume by branch."
                empty={unlocksByBranch.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={unlocksByBranch}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {unlocksByBranch.map((row, index) => (
                        <Cell
                          key={row.branch_id ?? row.name}
                          fill={pieColor(row.branch_id ?? row.name, index)}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={unlocksByBranch.map((row, index) => ({
                    key: row.branch_id ?? row.name,
                    label: row.name,
                    value: row.value,
                    color: pieColor(row.branch_id ?? row.name, index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="Discount mix"
                description="Completed unlock orders by discount tier."
                empty={discountMix.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={discountMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {discountMix.map((row, index) => (
                        <Cell
                          key={row.discount_percent ?? row.name}
                          fill={pieColor(String(row.discount_percent ?? row.name), index)}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={discountMix.map((row, index) => ({
                    key: String(row.discount_percent ?? row.name),
                    label: row.name,
                    value: row.value,
                    color: pieColor(String(row.discount_percent ?? row.name), index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="App ratings"
                description="Student star ratings submitted in this date range."
                empty={ratingsMix.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={ratingsMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {ratingsMix.map((row, index) => (
                        <Cell
                          key={row.rating ?? row.name}
                          fill={pieColor(`rating-${row.rating ?? row.name}`, index)}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={ratingsMix.map((row, index) => ({
                    key: String(row.rating ?? row.name),
                    label: row.name,
                    value: row.value,
                    color: pieColor(`rating-${row.rating ?? row.name}`, index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="AI cost by day"
                description="Paper extraction spend for filtered subjects (all extraction dates; not limited by revenue From/To)."
                empty={aiCostTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={aiCostTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(aiCostTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      tickFormatter={(value) => formatUsdCost(value)}
                      width={64}
                    />
                    <Tooltip content={<AiCostTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="cost"
                      name="Cost"
                      stroke="#0f766e"
                      strokeWidth={2.25}
                      dot={{ r: 3, fill: "#0f766e" }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Unlock order status"
                description="Checkout outcomes for subject unlock orders in range."
                empty={orderStatusMix.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={orderStatusMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {orderStatusMix.map((row, index) => (
                        <Cell key={row.status ?? row.key ?? index} fill={pieColor(row.status ?? row.key, index)} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={orderStatusMix.map((row, index) => ({
                    key: row.status ?? row.key ?? row.name,
                    label: row.name,
                    value: row.value,
                    color: pieColor(row.status ?? row.key, index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="Students by semester"
                description="Current student base (profile semester), matching catalog filters."
                empty={usersBySemester.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={usersBySemester} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Bar dataKey="students" name="Students" fill={DASHBOARD_CHART_COLORS.questions} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Verification mix"
                description="Verified vs unverified students in the filtered base."
                empty={verificationMix.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={verificationMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {verificationMix.map((row, index) => (
                        <Cell key={row.key ?? index} fill={pieColor(row.key, index)} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={verificationMix.map((row, index) => ({
                    key: row.key ?? row.name,
                    label: row.name,
                    value: row.value,
                    color: pieColor(row.key, index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="Papers by semester"
                description="Completed past papers across filtered subjects."
                empty={papersBySemester.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={papersBySemester} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Bar dataKey="papers" name="Papers" fill={DASHBOARD_CHART_COLORS.papers} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="subjects" name="Subjects" fill={DASHBOARD_CHART_COLORS.subjects} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Subject paper depth"
                description="How many subjects are prediction-ready (5+ completed papers)."
                empty={paperDepthMix.length === 0}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={paperDepthMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {paperDepthMix.map((row, index) => (
                        <Cell key={row.key ?? index} fill={pieColor(row.key, index)} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <MixLegend
                  items={paperDepthMix.map((row, index) => ({
                    key: row.key ?? row.name,
                    label: row.name,
                    value: row.value,
                    color: pieColor(row.key, index),
                  }))}
                />
              </ChartPanel>

              <ChartPanel
                title="Previous Paper Prediction coverage"
                description="Report status for subjects with at least 5 completed papers."
                empty={predictionCoverage.length === 0}
              >
                <MixPieChart rows={predictionCoverage} colorKey="status" />
              </ChartPanel>

              <ChartPanel
                title="Marks covered"
                description="Study-depth top-40 marks hit % for ready Previous Paper Prediction reports."
                empty={marksCoveredHistogram.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={marksCoveredHistogram} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Bar dataKey="value" name="Subjects" radius={[4, 4, 0, 0]}>
                      {marksCoveredHistogram.map((row, index) => (
                        <Cell key={row.key ?? row.name} fill={pieColor(row.key, index)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Model paper readiness"
                description="At least one ready model paper among subjects with 5+ completed papers."
                empty={modelPaperCoverage.length === 0}
              >
                <MixPieChart rows={modelPaperCoverage} colorKey="status" />
              </ChartPanel>

              <ChartPanel
                title="Feedback by category"
                description="Student feedback notes in this date range."
                empty={feedbackByCategory.length === 0}
              >
                <MixPieChart rows={feedbackByCategory} />
              </ChartPanel>

              <ChartPanel
                title="Feedback by day"
                description="Feedback volume over time."
                empty={feedbackTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={feedbackTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(feedbackTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="count"
                      name="Feedback"
                      stroke="#2563eb"
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Payment tickets by status"
                description="Payment help queries in this date range."
                empty={paymentQueryStatusMix.length === 0}
              >
                <MixPieChart rows={paymentQueryStatusMix} colorKey="status" />
              </ChartPanel>

              <ChartPanel
                title="Payment tickets by category"
                description="Dispute, activation, refund, and related ticket types."
                empty={paymentQueryCategoryMix.length === 0}
              >
                <MixPieChart rows={paymentQueryCategoryMix} />
              </ChartPanel>

              <ChartPanel
                title="Bookmarks by day"
                description="Questions saved by students in this date range."
                empty={bookmarksTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={bookmarksTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(bookmarksTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="count"
                      name="Bookmarks"
                      stroke={DASHBOARD_CHART_COLORS.questions}
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Bookmarks by branch"
                description="Saved questions grouped by branch."
                empty={bookmarksByBranch.length === 0}
              >
                <MixPieChart rows={bookmarksByBranch} colorKey="branch_id" />
              </ChartPanel>

              <ChartPanel
                title="Syllabus searches by day"
                description="Predicted Questions searches (one row per search report)."
                empty={searchTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={searchTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(searchTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="searches"
                      name="Searches"
                      stroke="#0f766e"
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Credit packs by day"
                description="Completed search-credit pack purchases."
                empty={creditPackTrend.length === 0}
              >
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={creditPackTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="label"
                      interval={dayAxisInterval(creditPackTrend.length)}
                      tick={{ fontSize: 9, fill: "#64748b" }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip content={<CountTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="credits_sold"
                      name="Credits sold"
                      stroke="#7c3aed"
                      strokeWidth={2.25}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="packs"
                      name="Packs"
                      stroke="#94a3b8"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartPanel>

              <ChartPanel
                title="Study progress mix"
                description="Question progress statuses (may be empty if progress tracking is unused)."
                empty={progressStatusMix.length === 0}
              >
                <MixPieChart rows={progressStatusMix} colorKey="status" />
              </ChartPanel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
