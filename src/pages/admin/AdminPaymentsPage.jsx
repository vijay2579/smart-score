import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import AdminSearchInput, {
  ADMIN_ORDER_STATUS_BADGE,
  ADMIN_PAGE_SIZE,
  ADMIN_STATUS_FILTER_OPTIONS,
  useAdminPageReset,
} from "../../components/admin/adminTableUtils";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import {
  useGetAdminPaymentsQuery,
  useGetAdminSubjectOptionsQuery,
  useGetDiscountTiersQuery,
} from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";
import { formatPaymentAmount } from "../../utils/currency";
import { formatDateOrDash } from "../../utils/date";
import { subjectPaymentLabel } from "../../utils/subjectDisplay";

function subjectsLabel(order) {
  const names = (order.payment_order_item ?? []).map((item) => item.subject?.canonical_name).filter(Boolean);
  return names.length > 0 ? names.join(", ") : "—";
}

// Search matches the buyer's name/phone via a two-step lookup done
// inside getAdminPayments (resolve app_user ids first, then filter
// payment_order.user_id IN (...)) — PostgREST can't filter a top-level
// query by a column on an embedded/joined resource in one request, so
// searching by gateway_order_id/gateway_payment_id directly on this
// same input was skipped to keep one simple search box rather than two.
export default function AdminPaymentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedDiscounts, setSelectedDiscounts] = useState([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const resetToFirstPage = useAdminPageReset(setPage);

  const { data: subjects = [], isLoading: subjectsLoading } = useGetAdminSubjectOptionsQuery();
  const { data: discountTiers = [] } = useGetDiscountTiersQuery();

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

  const discountFilterOptions = useMemo(() => {
    const tierOptions = discountTiers.map((tier) => ({
      value: String(tier.discountPercent),
      label: `${tier.discountPercent}%`,
    }));
    const uniqueTiers = [...new Map(tierOptions.map((option) => [option.value, option])).values()];
    return [{ value: "0", label: "No discount (0%)" }, ...uniqueTiers.filter((option) => option.value !== "0")];
  }, [discountTiers]);

  const { data, isLoading, isFetching, isError } = useGetAdminPaymentsQuery({
    page,
    pageSize: ADMIN_PAGE_SIZE,
    search,
    statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
    discountPercents: selectedDiscounts.length > 0 ? selectedDiscounts : undefined,
    subjectIds: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  });

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <Banner>{isError ? "Couldn't load payments. Please refresh the page." : null}</Banner>

      <div className="flex flex-wrap items-center gap-3 overflow-x-hidden pb-2">
        <AdminSearchInput
          value={search}
          onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
          placeholder="Search by buyer name or phone…"
        />

        <MultiSelectFilter
          label="Status"
          options={ADMIN_STATUS_FILTER_OPTIONS}
          selected={selectedStatuses}
          onChange={resetToFirstPage(setSelectedStatuses)}
        />

        <MultiSelectFilter
          label="Discount"
          options={discountFilterOptions}
          selected={selectedDiscounts}
          onChange={resetToFirstPage(setSelectedDiscounts)}
        />

        <MultiSelectFilter
          label="Subjects"
          options={subjectFilterOptions}
          selected={selectedSubjectIds}
          onChange={resetToFirstPage(setSelectedSubjectIds)}
          disabled={subjectsLoading}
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
          <Loader label="Loading payments…" />
        </div>
      ) : rows.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-6`}>No payment orders match your filters.</div>
      ) : (
        <div className={`mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
          <div className="overflow-x-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Subjects</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Discount</th>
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
                    <td className="max-w-xs px-4 py-3 text-slate-600">{subjectsLabel(order)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{formatPaymentAmount(order.amount_paid, order.currency)}</p>
                      {Number(order.amount_paid) !== Number(order.amount_total) && (
                        <p className="text-xs text-slate-400 line-through">{formatPaymentAmount(order.amount_total, order.currency)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{Number(order.discount_percent) > 0 ? `${order.discount_percent}%` : "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`${BADGE} ${ADMIN_ORDER_STATUS_BADGE[order.status] ?? BADGE_VARIANTS.neutral}`}>{order.status}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateOrDash(order.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <AdminPagination page={page} pageSize={ADMIN_PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
