import { useEffect } from "react";
import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import {
  isPaymentQueryAttachmentPdf,
  paymentQueryAttachmentFileName,
} from "../../utils/paymentQueryAttachment";
import "../../styles/component/PaymentQueryAttachmentViewModal.scss";

function DownloadIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 3v12m0 0l4-4m-4 4l-4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export default function PaymentQueryAttachmentViewModal({ signedUrl, path, onClose }) {
  const isPdf = isPaymentQueryAttachmentPdf(path);
  const fileName = paymentQueryAttachmentFileName(path);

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
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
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
