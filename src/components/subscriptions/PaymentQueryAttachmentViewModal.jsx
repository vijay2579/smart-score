import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import { CloseIcon, DownloadIcon } from "../icons";
import useModalDismiss from "../../hooks/useModalDismiss";
import {
  isPaymentQueryAttachmentPdf,
  paymentQueryAttachmentFileName,
} from "../../utils/paymentQueryAttachment";
import "../../styles/component/PaymentQueryAttachmentViewModal.scss";

export default function PaymentQueryAttachmentViewModal({ signedUrl, path, onClose }) {
  const isPdf = isPaymentQueryAttachmentPdf(path);
  const fileName = paymentQueryAttachmentFileName(path);

  useModalDismiss(onClose);

  if (!signedUrl) return null;

  function handleDownload() {
    const link = document.createElement("a");
    link.href = signedUrl;
    link.download = fileName;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return createPortal(
    <div className="invoice-view-modal payment-attachment-view-modal" role="dialog" aria-modal="true" aria-label="Payment attachment preview">
      <button type="button" className="invoice-view-modal__backdrop" aria-label="Close" onClick={onClose} />
      <div className={`invoice-view-modal__panel${isPdf ? " payment-attachment-view-modal__panel--pdf" : ""}`}>
        <header className="invoice-view-modal__head">
          <h2 className="invoice-view-modal__title">Payment attachment</h2>
          <button type="button" className="invoice-view-modal__close" aria-label="Close" onClick={onClose}>
            <CloseIcon strokeWidth={2} />
          </button>
        </header>

        <div className="invoice-view-modal__body payment-attachment-view-modal__body">
          {isPdf ? (
            <iframe
              src={signedUrl}
              title={fileName}
              className="payment-attachment-view-modal__pdf"
            />
          ) : (
            <img src={signedUrl} alt={fileName} className="payment-attachment-view-modal__image" />
          )}
        </div>

        <footer className="invoice-view-modal__foot">
          <AppButton type="button" variant="outline" onClick={onClose}>
            Close
          </AppButton>
          <AppButton type="button" variant="secondary" onClick={handleDownload}>
            <DownloadIcon className="invoice-view-modal__download-icon" />
            Download
          </AppButton>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
