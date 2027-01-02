import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import {
  ADMIN_LIST_PAGE_SIZE,
  AdminDateFilter,
  AdminFilterChip,
  AdminStickyTableHeader,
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
import { useGetAdminCreditPaymentsQuery, useGetSearchCreditPacksQuery, useReviewCreditUpiRequestMutation } from "../../store/contentApi";
import { useToast } from "../../context/ToastContext";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatPaymentAmount } from "../../utils/currency";
import { formatDateOrDash } from "../../utils/date";

const PAGE_SIZE = ADMIN_LIST_PAGE_SIZE;
const HEADER_COLUMNS = ["Buyer", "Credits", "Amount", "Status", "Created", "UPI action"];

const TABLE_COLUMNS = (
  <colgroup>
    <col className="w-[28%]" />
    <col className="w-[16%]" />
    <col className="w-[18%]" />
    <col className="w-[18%]" />
    <col className="w-[14%]" />
    <col className="w-[14%]" />
  </colgroup>
);

// Admin console for syllabus-search credit pack purchases
// (search_credit_order), matching the subject payments page layout.
export default function AdminCreditPaymentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedCredits, setSelectedCredits] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const resetToFirstPage = useAdminPageReset(setPage);
  const { showToast } = useToast();
  const [reviewRequest, { isLoading: isReviewing }] = useReviewCreditUpiRequestMutation();
  const [reviewingId, setReviewingId] = useState(null);

  async function reviewUpi(order, approve) {
    if (!approve && !window.confirm("Reject this UPI request? The student won't get credits.")) return;
    setReviewingId(order.id);
    try {
      const result = await reviewRequest({ orderId: order.id, approve }).unwrap();
      showToast(
        approve
          ? `Added ${result?.credits ?? order.credits} credit(s) to ${order.user?.full_name || "the student"}.`
          : "UPI request rejected.",
      );
    } catch (err) {
      showToast(err?.data?.message || err?.message || "Could not update this request.", { type: "error" });
    } finally {
      setReviewingId(null);
    }
  }

  const { data: packs = [] } = useGetSearchCreditPacksQuery();

  const creditFilterOptions = useMemo(() => {
    const options = packs.map((pack) => ({
      value: String(pack.credits),
      label: `${pack.credits} credits`,
    }));
    return [...new Map(options.map((option) => [option.value, option])).values()];
  }, [packs]);

  const creditLabelById = useMemo(
    () => new Map(creditFilterOptions.map((option) => [option.value, option.label])),
    [creditFilterOptions],
  );

  const statusLabelById = useMemo(
    () => new Map(ADMIN_STATUS_FILTER_OPTIONS.map((option) => [option.value, option.label])),
    [],
  );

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
    for (const credits of selectedCredits) {
      chips.push({
        key: `credits-${credits}`,
        label: creditLabelById.get(credits) ?? `${credits} credits`,
        onRemove: () => {
          setSelectedCredits((current) => current.filter((value) => value !== credits));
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
  }, [search, selectedStatuses, selectedCredits, dateFrom, dateTo, statusLabelById, creditLabelById]);

  function clearAllFilters() {
    setSearch("");
    setSelectedStatuses([]);
    setSelectedCredits([]);
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load credit payments. Please refresh the page." : null}</Banner>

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

            {creditFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Credits"
                options={creditFilterOptions}
                selected={selectedCredits}
                onChange={resetToFirstPage(setSelectedCredits)}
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
            <Loader label="Loading credit payments…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No credit payments match your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-t-0 border-slate-200 bg-white shadow-sm ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <table className="w-full table-fixed text-left text-[12px]">
              {TABLE_COLUMNS}
              <tbody className="divide-y divide-slate-100">
                {rows.map((order) => (
                  <tr key={order.id} className="align-top">
                    <td className="px-3 py-2">
                      <p className="text-[12px] font-medium text-slate-900">{order.user?.full_name || "—"}</p>
                      <p className="text-[10px] text-slate-400">{order.user?.phone || "—"}</p>
                      {order.payment_method === "upi_qr" ? (
                        <p className="mt-0.5 text-[10px] font-semibold text-indigo-700">UPI QR</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-[12px] font-semibold text-slate-900">
                      {order.credits} credit{Number(order.credits) === 1 ? "" : "s"}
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
                    <td className="px-3 py-2">
                      <span
                        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                          ADMIN_ORDER_STATUS_BADGE[order.status] ?? BADGE_VARIANTS.neutral
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">
                      {formatDateOrDash(order.created_at)}
                      {order.upi_reference ? (
                        <p className="mt-0.5 break-all text-[10px] text-slate-600">UTR: {order.upi_reference}</p>
                      ) : null}
                      {order.student_note ? (
                        <p className="mt-0.5 text-[10px] text-slate-500">{order.student_note}</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      {order.payment_method === "upi_qr" && order.status === "pending" ? (
                        <div className="flex flex-wrap gap-1">
                          <AppButton
                            type="button"
                            size="xs"
                            disabled={isReviewing && reviewingId === order.id}
                            onClick={() => reviewUpi(order, true)}
                            data-testid="approve-credit-upi"
                          >
                            Add credits
                          </AppButton>
                          <AppButton
                            type="button"
                            size="xs"
                            variant="secondary"
                            disabled={isReviewing && reviewingId === order.id}
                            onClick={() => reviewUpi(order, false)}
                          >
                            Reject
                          </AppButton>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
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
