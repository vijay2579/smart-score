import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import { AdminFilterChip } from "../../components/admin/adminListUi";
import { ADMIN_PAGE_SIZE, useAdminPageReset } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import InvoiceViewModal from "../../components/subscriptions/InvoiceViewModal";
import PaymentQueryAttachmentViewModal from "../../components/subscriptions/PaymentQueryAttachmentViewModal";
import {
  useGetAdminPaymentQueriesQuery,
  useLazyGetAdminLinkedPaymentOrderQuery,
  useUpdateAdminPaymentQueryStatusMutation,
} from "../../store/contentApi";
import {
  PAYMENT_QUERY_CATEGORIES_UI,
  PAYMENT_QUERY_STATUSES_UI,
  paymentQueryStatusOrDefault,
} from "../../store/contentApi/endpoints/paymentQueries";
import { createPaymentQueryAttachmentUrl } from "../../utils/paymentQueryAttachment";
import { invoiceForPayment } from "../../utils/invoice";
import { BADGE, BADGE_VARIANTS, FORM_INPUT } from "../../styles/ui";
import { formatDate } from "../../utils/date";
import "../../styles/component/AdminFeedbackPage.scss";

const STATUS_FILTER_OPTIONS = PAYMENT_QUERY_STATUSES_UI.map((item) => ({
  value: item.id,
  label: item.label,
}));

const ISSUE_TYPE_FILTER_OPTIONS = PAYMENT_QUERY_CATEGORIES_UI.map((item) => ({
  value: item.id,
  label: item.label,
}));

const PAYMENT_CATEGORY_LABELS = Object.fromEntries(
  PAYMENT_QUERY_CATEGORIES_UI.map((item) => [item.id, item.label]),
);

const STATUS_LABELS = Object.fromEntries(PAYMENT_QUERY_STATUSES_UI.map((item) => [item.id, item.label]));

const STATUS_BADGE_VARIANTS = {
  pending: BADGE_VARIANTS.amber,
  in_progress: BADGE_VARIANTS.blue,
  resolved: BADGE_VARIANTS.green,
  dismissed: BADGE_VARIANTS.neutral,
};

function userName(user) {
  if (!user) return "—";
  return user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

function ViewIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AttachmentIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M14 3H8a4 4 0 0 0 0 8h8a4 4 0 0 1 0 8H8" />
      <path d="M10 7l4 4-4 4" />
    </svg>
  );
}

function PaymentAttachmentView({ path }) {
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);

  async function handleView() {
    setLoading(true);
    try {
      const url = await createPaymentQueryAttachmentUrl(path);
      if (url) setPreview({ signedUrl: url, path });
    } catch (err) {
      console.error("Could not load payment attachment", err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="admin-feedback-page__icon-btn"
        onClick={handleView}
        disabled={loading}
        aria-label={loading ? "Loading attachment" : "View attachment"}
        title={loading ? "Loading attachment" : "View attachment"}
      >
        <AttachmentIcon className="admin-feedback-page__icon-btn-svg" />
      </button>
      {preview && (
        <PaymentQueryAttachmentViewModal
          signedUrl={preview.signedUrl}
          path={preview.path}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

function LinkedPaymentReceiptView({ kind, paymentId, student }) {
  const [loading, setLoading] = useState(false);
  const [invoice, setInvoice] = useState(null);
  const [fetchLinkedPayment] = useLazyGetAdminLinkedPaymentOrderQuery();

  async function handleView() {
    setLoading(true);
    try {
      const { data, error } = await fetchLinkedPayment({ paymentId, kind });
      if (error) throw error;

      const payment = { kind: data.kind, ...data.order };
      setInvoice(invoiceForPayment(payment, { profile: student, user: null }));
    } catch (err) {
      console.error("Could not load linked payment receipt", err);
    } finally {
      setLoading(false);
    }
  }

  const label = kind === "credit" ? "View credit receipt" : "View payment receipt";

  return (
    <>
      <button
        type="button"
        className="admin-feedback-page__icon-btn"
        onClick={handleView}
        disabled={loading}
        aria-label={loading ? "Loading receipt" : label}
        title={loading ? "Loading receipt" : label}
      >
        <ViewIcon className="admin-feedback-page__icon-btn-svg" />
      </button>
      <InvoiceViewModal invoice={invoice} onClose={() => setInvoice(null)} />
    </>
  );
}

function PaymentQueryStatusControl({ queryId, status }) {
  const [updateStatus, { isLoading }] = useUpdateAdminPaymentQueryStatusMutation();
  const currentStatus = paymentQueryStatusOrDefault(status);

  async function handleChange(event) {
    const nextStatus = event.target.value;
    if (nextStatus === currentStatus) return;

    try {
      await updateStatus({ id: queryId, status: nextStatus }).unwrap();
    } catch (err) {
      console.error("Could not update dispute status", err);
    }
  }

  return (
    <select
      className={`admin-feedback-page__status-select ${FORM_INPUT}`}
      value={currentStatus}
      onChange={handleChange}
      disabled={isLoading}
      aria-label="Update dispute status"
    >
      {PAYMENT_QUERY_STATUSES_UI.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export default function AdminFeedbackPage() {
  const [paymentPage, setPaymentPage] = useState(1);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedIssueTypes, setSelectedIssueTypes] = useState([]);
  const resetToFirstPage = useAdminPageReset(setPaymentPage);

  const { data: paymentData, isFetching: paymentLoading } = useGetAdminPaymentQueriesQuery({
    page: paymentPage,
    pageSize: ADMIN_PAGE_SIZE,
    categories: selectedIssueTypes,
    statuses: selectedStatuses,
  });

  const paymentRows = paymentData?.rows ?? [];
  const paymentTotal = paymentData?.totalCount ?? 0;

  const activeFilterChips = useMemo(() => {
    const chips = [];
    for (const value of selectedStatuses) {
      chips.push({
        key: `status-${value}`,
        label: `Status: ${STATUS_LABELS[value] ?? value}`,
        onRemove: () =>
          resetToFirstPage(setSelectedStatuses)(selectedStatuses.filter((item) => item !== value)),
      });
    }
    for (const value of selectedIssueTypes) {
      chips.push({
        key: `type-${value}`,
        label: `Issue: ${PAYMENT_CATEGORY_LABELS[value] ?? value}`,
        onRemove: () =>
          resetToFirstPage(setSelectedIssueTypes)(selectedIssueTypes.filter((item) => item !== value)),
      });
    }
    return chips;
  }, [resetToFirstPage, selectedIssueTypes, selectedStatuses]);

  function clearAllFilters() {
    setPaymentPage(1);
    setSelectedStatuses([]);
    setSelectedIssueTypes([]);
  }

  return (
    <div className="admin-feedback-page flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <MultiSelectFilter
              label="Status"
              options={STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={resetToFirstPage(setSelectedStatuses)}
              compact
            />
            <MultiSelectFilter
              label="Issue type"
              options={ISSUE_TYPE_FILTER_OPTIONS}
              selected={selectedIssueTypes}
              onChange={resetToFirstPage(setSelectedIssueTypes)}
              compact
            />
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

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 lg:px-5">
        {paymentLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading payment disputes…" />
          </div>
        ) : paymentRows.length === 0 ? (
          <div className="admin-feedback-page__empty">No payment disputes match these filters.</div>
        ) : (
          <div className="admin-feedback-page__panel overflow-hidden border border-slate-200 bg-white shadow-sm">
            <table className="w-full table-fixed text-left text-[12px]">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[12%]" />
                <col className="w-[34%]" />
                <col className="w-[10%]" />
                <col className="w-[16%]" />
                <col className="w-[12%]" />
              </colgroup>
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">Student</th>
                  <th className="px-3 py-1.5">Issue</th>
                  <th className="px-3 py-1.5">Message</th>
                  <th className="px-3 py-1.5">Date</th>
                  <th className="px-3 py-1.5">Status</th>
                  <th className="px-3 py-1.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentRows.map((row) => {
                  const rowStatus = paymentQueryStatusOrDefault(row.status);
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="min-w-0 px-3 py-2">
                        <p className="truncate text-[12px] font-medium text-slate-900">{userName(row.user)}</p>
                        <p className="truncate text-[10px] text-slate-400">{row.user?.phone || "—"}</p>
                        {row.order_reference ? (
                          <p className="mt-0.5 truncate text-[10px] text-slate-400" title={row.order_reference}>
                            {row.order_reference}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.neutral}`}>
                          {PAYMENT_CATEGORY_LABELS[row.category] ?? row.category}
                        </span>
                      </td>
                      <td className="min-w-0 px-3 py-2">
                        <p className="line-clamp-2 text-[11px] leading-snug text-slate-700" title={row.message}>
                          {row.message}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500">{formatDate(row.created_at)}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`${BADGE} w-fit px-1.5 py-0.5 text-[10px] ${
                              STATUS_BADGE_VARIANTS[rowStatus] ?? BADGE_VARIANTS.neutral
                            }`}
                          >
                            {STATUS_LABELS[rowStatus] ?? rowStatus}
                          </span>
                          <PaymentQueryStatusControl queryId={row.id} status={rowStatus} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          {row.linked_payment_id ? (
                            <LinkedPaymentReceiptView
                              kind={row.linked_payment_kind}
                              paymentId={row.linked_payment_id}
                              student={row.user}
                            />
                          ) : null}
                          {row.attachment_path ? <PaymentAttachmentView path={row.attachment_path} /> : null}
                          {!row.linked_payment_id && !row.attachment_path ? (
                            <span className="text-[10px] text-slate-400">—</span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="border-t border-slate-100 px-3 py-2">
              <AdminPagination
                page={paymentPage}
                pageSize={ADMIN_PAGE_SIZE}
                totalCount={paymentTotal}
                onPageChange={setPaymentPage}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
