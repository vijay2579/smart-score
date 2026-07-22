import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import { CloseIcon, DownloadIcon } from "../icons";
import useModalDismiss from "../../hooks/useModalDismiss";
import InvoicePreview from "./InvoicePreview";
import "../../styles/component/InvoiceViewModal.scss";

function handleDownload(invoice) {
  import("../../utils/invoicePdf").then(({ downloadInvoicePdf }) => {
    downloadInvoicePdf(invoice);
  });
}

export default function InvoiceViewModal({ invoice, onClose }) {
  useModalDismiss(onClose);

  if (!invoice) return null;

  return createPortal(
    <div className="invoice-view-modal invoice-view-modal--compact" role="dialog" aria-modal="true" aria-label="Invoice preview">
      <button type="button" className="invoice-view-modal__backdrop" aria-label="Close" onClick={onClose} />
      <div className="invoice-view-modal__panel">
        <header className="invoice-view-modal__head">
          <h2 className="invoice-view-modal__title">Invoice {invoice.invoiceNumber}</h2>
          <button type="button" className="invoice-view-modal__close" aria-label="Close" onClick={onClose}>
            <CloseIcon strokeWidth={2} />
          </button>
        </header>

        <div className="invoice-view-modal__body">
          <InvoicePreview invoice={invoice} compact />
        </div>

        <footer className="invoice-view-modal__foot">
          <AppButton type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </AppButton>
          <AppButton type="button" variant="secondary" size="sm" onClick={() => handleDownload(invoice)}>
            <DownloadIcon className="invoice-view-modal__download-icon" />
            Download PDF
          </AppButton>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
