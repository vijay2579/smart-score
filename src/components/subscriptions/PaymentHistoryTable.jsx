import { useState } from "react";
import AppButton from "../core/AppButton";
import SubjectLines from "../core/SubjectLines";
import { usePaymentHelp } from "../../context/PaymentHelpContext";
import InvoiceViewModal from "./InvoiceViewModal";
import {
  formatPaymentAmount,
  formatPaymentDate,
  invoiceForPayment,
  paymentDisputePrefill,
  paymentTypeLabel,
  subjectUnlockCreditLine,
} from "../../utils/invoice";
import {
  canRaisePaymentDispute,
  findPaymentQueryForPayment,
  studentDisputeStatusMeta,
} from "../../utils/paymentQueryStatus";

function DownloadIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 3v12m0 0l4-4m-4 4l-4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

function ViewIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function handleDownload(invoice) {
  import("../../utils/invoicePdf").then(({ downloadInvoicePdf }) => {
    downloadInvoicePdf(invoice);
  });
}

function PaymentDescription({ payment, creditsPerSubject = 0 }) {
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
      {items.map((item) => {
        const creditLine = subjectUnlockCreditLine(creditsPerSubject, item.subject);

        return (
          <div key={item.id} className="subs-billing__desc-item">
            <SubjectLines subject={item.subject} nameClassName="subs-billing__desc-name" />
            {creditLine && <p className="subs-billing__credit-note">{creditLine}</p>}
          </div>
        );
      })}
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

export default function PaymentHistoryTable({ payments, profile, user, paymentQueryLookup = null, creditsPerSubject = 0 }) {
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
                    <PaymentDescription payment={payment} creditsPerSubject={creditsPerSubject} />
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
                        <button
                          type="button"
                          className="subs-billing__dispute-link"
                          onClick={() => openPaymentHelp(paymentDisputePrefill(payment))}
                        >
                          Raise dispute
                        </button>
                      )}
                      <AppButton
                        type="button"
                        variant="outline"
                        size="sm"
                        className="subs-billing__icon-btn subs-billing__icon-btn--view"
                        aria-label="View invoice PDF"
                        title="View invoice PDF"
                        onClick={() => setViewInvoice(invoice)}
                      >
                        <ViewIcon className="subs-billing__invoice-icon" />
                        <span className="subs-billing__action-text">View</span>
                      </AppButton>
                      <AppButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="subs-billing__icon-btn subs-billing__icon-btn--download"
                        aria-label="Download invoice PDF"
                        title="Download invoice PDF"
                        onClick={() => handleDownload(invoice)}
                      >
                        <DownloadIcon className="subs-billing__invoice-icon" />
                        <span className="subs-billing__action-text">Download</span>
                      </AppButton>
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
