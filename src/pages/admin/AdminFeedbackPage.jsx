import { useCallback, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import { ADMIN_PAGE_SIZE } from "../../components/admin/adminTableUtils";
import Loader from "../../components/core/Loader";
import SearchableSelect from "../../components/core/SearchableSelect";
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
import { BADGE, BADGE_VARIANTS, FORM_INPUT, PAGE_SHELL } from "../../styles/ui";
import { formatDate } from "../../utils/date";
import "../../styles/component/AdminFeedbackPage.scss";

const STATUS_FILTER_OPTIONS = [
  { id: "all", label: "All statuses" },
  ...PAYMENT_QUERY_STATUSES_UI.map((item) => ({ id: item.id, label: item.label })),
];

const ISSUE_TYPE_FILTER_OPTIONS = [
  { id: "all", label: "All issue types" },
  ...PAYMENT_QUERY_CATEGORIES_UI.map((item) => ({ id: item.id, label: item.label })),
];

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

function filterOptionsByLabel(options, query) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return options;
  return options.filter((option) => option.label.toLowerCase().includes(trimmed));
}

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
    <label className="admin-feedback-page__status-control">
      <span className="admin-feedback-page__status-label">Status</span>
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
    </label>
  );
}

function ScrollPanel({ loading, loadingLabel, empty, children }) {
  return (
    <div className="admin-feedback-page__scroll">
      {loading ? (
        <div className="admin-feedback-page__scroll-state">
          <Loader label={loadingLabel} />
        </div>
      ) : empty ? (
        <div className="admin-feedback-page__scroll-state">{empty}</div>
      ) : (
        <div className="admin-feedback-page__scroll-inner">{children}</div>
      )}
    </div>
  );
}

export default function AdminFeedbackPage() {
  const [paymentPage, setPaymentPage] = useState(1);
  const [issueTypeFilter, setIssueTypeFilter] = useState("all");
  const [issueTypeDisplay, setIssueTypeDisplay] = useState(ISSUE_TYPE_FILTER_OPTIONS[0].label);
  const [statusFilter, setStatusFilter] = useState("all");
  const [statusDisplay, setStatusDisplay] = useState(STATUS_FILTER_OPTIONS[0].label);

  const fetchStatusOptions = useCallback(
    async (query) => filterOptionsByLabel(STATUS_FILTER_OPTIONS, query),
    [],
  );

  const fetchIssueTypeOptions = useCallback(
    async (query) => filterOptionsByLabel(ISSUE_TYPE_FILTER_OPTIONS, query),
    [],
  );

  const { data: paymentData, isFetching: paymentLoading } = useGetAdminPaymentQueriesQuery({
    page: paymentPage,
    pageSize: ADMIN_PAGE_SIZE,
    category: issueTypeFilter,
    status: statusFilter,
  });

  const paymentRows = paymentData?.rows ?? [];
  const paymentTotal = paymentData?.totalCount ?? 0;

  return (
    <div className={`admin-feedback-page ${PAGE_SHELL}`}>
      <header className="admin-feedback-page__hero">
        <h1 className="admin-feedback-page__title">Payment disputes</h1>
        <p className="admin-feedback-page__lead">
          Review billing disputes, activation issues, and refund requests. Mark each item as in progress or resolved
          when you finish handling it.
        </p>
      </header>

      <section className="admin-feedback-page__panel">
        <div className="admin-feedback-page__filters">
          <div className="admin-feedback-page__filter-field">
            <label className="admin-feedback-page__filter-label" htmlFor="dispute-status-filter">
              Status
            </label>
            <SearchableSelect
              id="dispute-status-filter"
              displayValue={statusDisplay}
              onChange={(option) => {
                if (!option) return;
                setStatusFilter(option.id);
                setStatusDisplay(option.label);
                setPaymentPage(1);
              }}
              fetchOptions={fetchStatusOptions}
              getOptionKey={(option) => option.id}
              getOptionLabel={(option) => option.label}
              placeholder="Search status…"
              selectionAsPlaceholder
            />
          </div>

          <div className="admin-feedback-page__filter-field">
            <label className="admin-feedback-page__filter-label" htmlFor="dispute-issue-type-filter">
              Issue type
            </label>
            <SearchableSelect
              id="dispute-issue-type-filter"
              displayValue={issueTypeDisplay}
              onChange={(option) => {
                if (!option) return;
                setIssueTypeFilter(option.id);
                setIssueTypeDisplay(option.label);
                setPaymentPage(1);
              }}
              fetchOptions={fetchIssueTypeOptions}
              getOptionKey={(option) => option.id}
              getOptionLabel={(option) => option.label}
              placeholder="Search issue type…"
              selectionAsPlaceholder
            />
          </div>
        </div>

        <ScrollPanel
          loading={paymentLoading}
          loadingLabel="Loading payment disputes…"
          empty={paymentRows.length === 0 ? "No payment disputes match these filters." : null}
        >
          {paymentRows.map((row) => {
            const rowStatus = paymentQueryStatusOrDefault(row.status);
            const isClosed = rowStatus === "resolved" || rowStatus === "dismissed";

            return (
              <article
                key={row.id}
                className={`admin-feedback-page__item admin-feedback-page__item--payment${
                  isClosed ? " admin-feedback-page__item--closed" : ""
                }`}
              >
                <div className="admin-feedback-page__item-top">
                  <div className="admin-feedback-page__item-meta">
                    <span className={`${BADGE} ${STATUS_BADGE_VARIANTS[rowStatus] ?? BADGE_VARIANTS.neutral}`}>
                      {STATUS_LABELS[rowStatus] ?? rowStatus}
                    </span>
                    <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>
                      {PAYMENT_CATEGORY_LABELS[row.category] ?? row.category}
                    </span>
                    <span className="admin-feedback-page__item-date">{formatDate(row.created_at)}</span>
                    {row.order_reference && (
                      <span className="admin-feedback-page__order-ref">Ref: {row.order_reference}</span>
                    )}
                  </div>
                  <div className="admin-feedback-page__item-meta">
                    <span className="admin-feedback-page__item-student">{userName(row.user)}</span>
                    {row.user?.phone && <span className="admin-feedback-page__item-phone">{row.user.phone}</span>}
                  </div>
                </div>
                <p className="admin-feedback-page__item-message">{row.message}</p>
                <div className="admin-feedback-page__item-footer">
                  <PaymentQueryStatusControl queryId={row.id} status={rowStatus} />
                  {(row.linked_payment_id || row.attachment_path) && (
                    <div className="admin-feedback-page__item-actions">
                      {row.linked_payment_id && (
                        <LinkedPaymentReceiptView
                          kind={row.linked_payment_kind}
                          paymentId={row.linked_payment_id}
                          student={row.user}
                        />
                      )}
                      {row.attachment_path && <PaymentAttachmentView path={row.attachment_path} />}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </ScrollPanel>

        <div className="admin-feedback-page__panel-foot">
          <AdminPagination
            page={paymentPage}
            pageSize={ADMIN_PAGE_SIZE}
            totalCount={paymentTotal}
            onPageChange={setPaymentPage}
          />
        </div>
      </section>
    </div>
  );
}
