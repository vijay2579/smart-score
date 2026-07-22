import { useState } from "react";
import AppButton from "../core/AppButton";
import HoverPopover from "../core/HoverPopover";
import { usePaymentHelp } from "../../context/PaymentHelpContext";
import { DownloadIcon } from "../icons";
import InvoiceViewModal from "./InvoiceViewModal";
import {
  formatPaymentAmount,
  formatPaymentDate,
  invoiceForPayment,
  paymentDisputePrefill,
  paymentTypeLabel,
} from "../../utils/invoice";
import {
  canRaisePaymentDispute,
  findPaymentQueryForPayment,
  studentDisputeStatusMeta,
} from "../../utils/paymentQueryStatus";
import { subjectDisplayName } from "../../utils/subjectDisplay";

function ViewIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function DisputeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <path d="M4 22v-7" />
    </svg>
  );
}

function handleDownload(invoice) {
  import("../../utils/invoicePdf").then(({ downloadInvoicePdf }) => {
    downloadInvoicePdf(invoice);
  });
}

function ActionTip({ label, children }) {
  return (
    <HoverPopover
      width={148}
      className="subs-billing__action-tip"
      content={<p className="subs-billing__action-tip-label">{label}</p>}
    >
      {children}
    </HoverPopover>
  );
}

function PaymentDescription({ payment }) {
  if (payment.kind === "credit") {
    const credits = payment.credits ?? 0;
    return `${credits} search credit${credits === 1 ? "" : "s"} purchased`;
  }

  const items = payment.payment_order_item ?? [];
  if (items.length === 0) {
    return "Subject unlock";
  }

  return (
    <div className="subs-billing__desc-stack">
      {items.map((item) => (
        <div key={item.id} className="subs-billing__desc-item">
          <span className="subs-billing__desc-name">{subjectDisplayName(item.subject)}</span>
        </div>
      ))}
    </div>
  );
}

function PaymentDisputeStatus({ query }) {
  if (!query) {
    return <span className="subs-billing__dispute-empty">—</span>;
  }

  const meta = studentDisputeStatusMeta(query.status);

  return (
    <div className="subs-billing__dispute-status">
      <span className={`subs-billing__status subs-billing__status--${meta.tone}`}>{meta.label}</span>
      <p className="subs-billing__dispute-message">{meta.message}</p>
    </div>
  );
}

function PaymentMobileSummary({ payment }) {
  if (payment.kind === "credit") {
    const credits = payment.credits ?? 0;
    return `${credits} credit${credits === 1 ? "" : "s"}`;
  }

  const items = payment.payment_order_item ?? [];
  if (items.length === 0) return "Subject unlock";
  if (items.length === 1) {
    return subjectDisplayName(items[0].subject);
  }
  return `${items.length} subjects unlocked`;
}

export default function PaymentHistoryTable({ payments, profile, user, paymentQueryLookup = null }) {
  const [viewInvoice, setViewInvoice] = useState(null);
  const { openPaymentHelp } = usePaymentHelp();

  if (payments.length === 0) {
    return <p className="subs-billing__empty">No successful payments yet. Completed unlocks and credit packs will appear here.</p>;
  }

  return (
    <>
      <div className="subs-billing__table-wrap">
        <table className="subs-billing__table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Dispute status</th>
              <th aria-label="Invoice" />
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const invoice = invoiceForPayment(payment, { profile, user });
              const dispute = findPaymentQueryForPayment(paymentQueryLookup, payment);
              const showRaiseDispute = canRaisePaymentDispute(dispute);

              return (
                <tr key={`${payment.kind}-${payment.id}`}>
                  <td data-label="Date">{formatPaymentDate(payment)}</td>
                  <td data-label="Type">
                    <span className={`subs-billing__type subs-billing__type--${payment.kind}`}>
                      {paymentTypeLabel(payment.kind)}
                    </span>
                  </td>
                  <td data-label="Description" className="subs-billing__desc">
                    <span className="subs-billing__desc-mobile">
                      <PaymentMobileSummary payment={payment} />
                    </span>
                    <div className="subs-billing__desc-desktop">
                      <PaymentDescription payment={payment} />
                    </div>
                  </td>
                  <td data-label="Amount" className="subs-billing__amount">
                    {formatPaymentAmount(payment)}
                  </td>
                  <td data-label="Dispute status" className="subs-billing__dispute">
                    <PaymentDisputeStatus query={dispute} />
                  </td>
                  <td data-label="Invoice" className="subs-billing__action">
                    <div className="subs-billing__row-actions">
                      {showRaiseDispute && (
                        <ActionTip label="Raise dispute">
                          <button
                            type="button"
                            className="subs-billing__dispute-link"
                            onClick={() => openPaymentHelp(paymentDisputePrefill(payment))}
                            aria-label="Raise dispute"
                          >
                            <DisputeIcon className="subs-billing__invoice-icon subs-billing__dispute-icon" />
                            <span className="subs-billing__dispute-text">Raise dispute</span>
                          </button>
                        </ActionTip>
                      )}
                      <ActionTip label="View invoice">
                        <AppButton
                          type="button"
                          variant="outline"
                          size="sm"
                          className="subs-billing__icon-btn subs-billing__icon-btn--view"
                          aria-label="View invoice"
                          onClick={() => setViewInvoice(invoice)}
                        >
                          <ViewIcon className="subs-billing__invoice-icon" />
                          <span className="subs-billing__action-text">View</span>
                        </AppButton>
                      </ActionTip>
                      <ActionTip label="Download invoice">
                        <AppButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="subs-billing__icon-btn subs-billing__icon-btn--download"
                          aria-label="Download invoice PDF"
                          onClick={() => handleDownload(invoice)}
                        >
                          <DownloadIcon className="subs-billing__invoice-icon" />
                          <span className="subs-billing__action-text">Download</span>
                        </AppButton>
                      </ActionTip>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <InvoiceViewModal invoice={viewInvoice} onClose={() => setViewInvoice(null)} />
    </>
  );
}
