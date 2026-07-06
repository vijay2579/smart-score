import { useEffect } from "react";
import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import InvoicePreview from "./InvoicePreview";
import "../../styles/component/InvoiceViewModal.scss";

function DownloadIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 3v12m0 0l4-4m-4 4l-4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

function handleDownload(invoice) {
  import("../../utils/invoicePdf").then(({ downloadInvoicePdf }) => {
    downloadInvoicePdf(invoice);
  });
}

export default function InvoiceViewModal({ invoice, onClose }) {
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape") onClose();
    }

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  if (!invoice) return null;

  return createPortal(
    <div className="invoice-view-modal" role="dialog" aria-modal="true" aria-label="Invoice preview">
      <button type="button" className="invoice-view-modal__backdrop" aria-label="Close" onClick={onClose} />
      <div className="invoice-view-modal__panel">
        <header className="invoice-view-modal__head">
          <h2 className="invoice-view-modal__title">Invoice {invoice.invoiceNumber}</h2>
          <button type="button" className="invoice-view-modal__close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="invoice-view-modal__body">
          <InvoicePreview invoice={invoice} />
        </div>

        <footer className="invoice-view-modal__foot">
          <AppButton type="button" variant="outline" onClick={onClose}>
            Close
          </AppButton>
          <AppButton type="button" variant="secondary" onClick={() => handleDownload(invoice)}>
            <DownloadIcon className="invoice-view-modal__download-icon" />
            Download PDF
          </AppButton>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
