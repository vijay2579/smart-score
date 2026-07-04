import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import { useGetAdminCreditPaymentsQuery, useGetSearchCreditPacksQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, BANNER_ERROR, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";
import { formatCurrency } from "../../utils/currency";

const PAGE_SIZE = 15;

const STATUS_BADGE = {
  pending: BADGE_VARIANTS.amber,
  completed: BADGE_VARIANTS.green,
  failed: BADGE_VARIANTS.red,
  expired: BADGE_VARIANTS.neutral,
};

const STATUS_FILTER_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "expired", label: "Expired" },
];

function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// Admin console for syllabus-search credit pack purchases
// (search_credit_order), matching the subject payments page layout.
export default function AdminCreditPaymentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedCredits, setSelectedCredits] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  function resetToFirstPage(setter) {
    return (value) => {
      setter(value);
      setPage(1);
    };
  }

  const { data: packs = [] } = useGetSearchCreditPacksQuery();

  const creditFilterOptions = useMemo(() => {
    const options = packs.map((pack) => ({
      value: String(pack.credits),
      label: `${pack.credits} credits`,
    }));
    return [...new Map(options.map((option) => [option.value, option])).values()];
  }, [packs]);

  const { data, isLoading, isFetching, isError } = useGetAdminCreditPaymentsQuery({
    page,
    pageSize: PAGE_SIZE,
    search,
    statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
    credits: selectedCredits.length > 0 ? selectedCredits : undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  });

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {isError && <p className={BANNER_ERROR}>Couldn't load credit payments. Please refresh the page.</p>}

      <div className="flex flex-nowrap items-center gap-3 overflow-x-auto pb-2">
        <div className="relative w-64 shrink-0">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
            placeholder="Search by buyer name or phone…"
            className={`${FORM_INPUT} pl-9 text-sm`}
          />
        </div>

        <MultiSelectFilter
          label="Status"
          options={STATUS_FILTER_OPTIONS}
          selected={selectedStatuses}
          onChange={resetToFirstPage(setSelectedStatuses)}
        />

        <MultiSelectFilter
          label="Credits"
          options={creditFilterOptions}
          selected={selectedCredits}
          onChange={resetToFirstPage(setSelectedCredits)}
          disabled={creditFilterOptions.length === 0}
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

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading credit payments…" />
        </div>
      ) : rows.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-6`}>No credit payments match your filters.</div>
      ) : (
        <div className={`mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Credits</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((order) => (
                  <tr key={order.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{order.user?.full_name || "—"}</p>
                      <p className="text-xs text-slate-400">{order.user?.phone || "—"}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {order.credits} credit{Number(order.credits) === 1 ? "" : "s"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{formatCurrency(order.amount_paid, order.currency)}</p>
                      {Number(order.amount_paid) !== Number(order.amount_total) && (
                        <p className="text-xs text-slate-400 line-through">
                          {formatCurrency(order.amount_total, order.currency)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`${BADGE} ${STATUS_BADGE[order.status] ?? BADGE_VARIANTS.neutral}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(order.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <AdminPagination page={page} pageSize={PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
