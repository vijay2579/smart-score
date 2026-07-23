import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import {
  ADMIN_LIST_PAGE_SIZE,
  AdminDateFilter,
  AdminFilterChip,
  AdminStickyTableHeader,
  TruncatedText,
} from "../../components/admin/adminListUi";
import AdminSearchInput, {
  ADMIN_ORDER_STATUS_BADGE,
  ADMIN_STATUS_FILTER_OPTIONS,
  useAdminPageReset,
} from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import {
  useGetAdminPaymentsQuery,
  useGetAdminSubjectOptionsQuery,
  useGetDiscountTiersQuery,
} from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatPaymentAmount } from "../../utils/currency";
import { formatDateOrDash } from "../../utils/date";
import { subjectPaymentLabel } from "../../utils/subjectDisplay";

const PAGE_SIZE = ADMIN_LIST_PAGE_SIZE;
const HEADER_COLUMNS = ["Buyer", "Subjects", "Amount", "Discount", "Status", "Created"];

const TABLE_COLUMNS = (
  <colgroup>
    <col className="w-[18%]" />
    <col className="w-[28%]" />
    <col className="w-[14%]" />
    <col className="w-[12%]" />
    <col className="w-[14%]" />
    <col className="w-[14%]" />
  </colgroup>
);

function subjectNames(order) {
  return (order.payment_order_item ?? []).map((item) => item.subject?.canonical_name).filter(Boolean);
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

  const subjectLabelById = useMemo(
    () => new Map(subjectFilterOptions.map((option) => [option.value, option.label])),
    [subjectFilterOptions],
  );

  const statusLabelById = useMemo(
    () => new Map(ADMIN_STATUS_FILTER_OPTIONS.map((option) => [option.value, option.label])),
    [],
  );

  const discountFilterOptions = useMemo(() => {
    const tierOptions = discountTiers.map((tier) => ({
      value: String(tier.discountPercent),
      label: `${tier.discountPercent}%`,
    }));
    const uniqueTiers = [...new Map(tierOptions.map((option) => [option.value, option])).values()];
    return [{ value: "0", label: "No discount (0%)" }, ...uniqueTiers.filter((option) => option.value !== "0")];
  }, [discountTiers]);

  const discountLabelById = useMemo(
    () => new Map(discountFilterOptions.map((option) => [option.value, option.label])),
    [discountFilterOptions],
  );

  const { data, isLoading, isFetching, isError } = useGetAdminPaymentsQuery({
    page,
    pageSize: PAGE_SIZE,
    search,
    statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
    discountPercents: selectedDiscounts.length > 0 ? selectedDiscounts : undefined,
    subjectIds: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  });

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;
  const showTableHeader = !isLoading && rows.length > 0;

  const activeChips = useMemo(() => {
    const chips = [];
    const trimmedSearch = search.trim();
    if (trimmedSearch) {
      chips.push({
        key: "search",
        label: `Buyer: ${trimmedSearch}`,
        onRemove: () => {
          setSearch("");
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
    for (const discount of selectedDiscounts) {
      chips.push({
        key: `discount-${discount}`,
        label: `Discount: ${discountLabelById.get(discount) ?? `${discount}%`}`,
        onRemove: () => {
          setSelectedDiscounts((current) => current.filter((value) => value !== discount));
          setPage(1);
        },
      });
    }
    for (const subjectId of selectedSubjectIds) {
      chips.push({
        key: `subject-${subjectId}`,
        label: `Subject: ${subjectLabelById.get(subjectId) ?? "Selected"}`,
        onRemove: () => {
          setSelectedSubjectIds((current) => current.filter((value) => value !== subjectId));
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
    selectedStatuses,
    selectedDiscounts,
    selectedSubjectIds,
    dateFrom,
    dateTo,
    statusLabelById,
    discountLabelById,
    subjectLabelById,
  ]);

  function clearAllFilters() {
    setSearch("");
    setSelectedStatuses([]);
    setSelectedDiscounts([]);
    setSelectedSubjectIds([]);
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load payments. Please refresh the page." : null}</Banner>

          <div className="flex flex-wrap items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="Buyer name or phone…"
              className="w-44"
              compact
            />

            {ADMIN_STATUS_FILTER_OPTIONS.length > 0 ? (
              <MultiSelectFilter
                label="Status"
                options={ADMIN_STATUS_FILTER_OPTIONS}
                selected={selectedStatuses}
                onChange={resetToFirstPage(setSelectedStatuses)}
                compact
              />
            ) : null}

            {discountTiers.length > 0 ? (
              <MultiSelectFilter
                label="Discount"
                options={discountFilterOptions}
                selected={selectedDiscounts}
                onChange={resetToFirstPage(setSelectedDiscounts)}
                compact
              />
            ) : null}

            {!subjectsLoading && subjectFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Subjects"
                options={subjectFilterOptions}
                selected={selectedSubjectIds}
                onChange={resetToFirstPage(setSelectedSubjectIds)}
                compact
              />
            ) : null}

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
          <AdminStickyTableHeader columns={HEADER_COLUMNS} colgroup={TABLE_COLUMNS} />
        ) : null}
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTableHeader ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading payments…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No payment orders match your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-t-0 border-slate-200 bg-white shadow-sm ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <table className="w-full table-fixed text-left text-[12px]">
              {TABLE_COLUMNS}
              <tbody className="divide-y divide-slate-100">
                {rows.map((order) => {
                  const names = subjectNames(order);
                  return (
                  <tr key={order.id} className="align-top">
                    <td className="px-3 py-2">
                      <p className="text-[12px] font-medium text-slate-900">{order.user?.full_name || "—"}</p>
                      <p className="text-[10px] text-slate-400">{order.user?.phone || "—"}</p>
                    </td>
                    <td className="min-w-0 px-3 py-2">
                      {names.length === 0 ? (
                        <span className="text-[11px] text-slate-400">—</span>
                      ) : (
                        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                          {names.map((name, index) => (
                            <li key={`${order.id}-${name}-${index}`} className="min-w-0">
                              <TruncatedText text={name} popoverTitle="Subject" />
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <p className="text-[12px] font-semibold text-slate-900">
                        {formatPaymentAmount(order.amount_paid, order.currency)}
                      </p>
                      {Number(order.amount_paid) !== Number(order.amount_total) ? (
                        <p className="text-[10px] text-slate-400 line-through">
                          {formatPaymentAmount(order.amount_total, order.currency)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-slate-600">
                      {Number(order.discount_percent) > 0 ? `${order.discount_percent}%` : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                          ADMIN_ORDER_STATUS_BADGE[order.status] ?? BADGE_VARIANTS.neutral
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">{formatDateOrDash(order.created_at)}</td>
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
          className="mt-0 text-[11px]"
        />
      </div>
    </div>
  );
}
