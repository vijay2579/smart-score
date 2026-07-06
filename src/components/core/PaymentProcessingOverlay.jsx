import { useEffect } from "react";
import { createPortal } from "react-dom";
import Loader from "./Loader";
import "../../styles/core/PaymentProcessingOverlay.scss";

export default function PaymentProcessingOverlay({
  label = "Confirming your payment…",
  detail = "Please wait — this usually takes a few seconds. Don't close this page.",
}) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return createPortal(
    <div
      className="payment-processing-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-live="assertive"
      aria-label={label}
    >
      <div className="payment-processing-overlay__card">
        <Loader size="lg" />
        <p className="payment-processing-overlay__label">{label}</p>
        <p className="payment-processing-overlay__detail">{detail}</p>
      </div>
    </div>,
    document.body,
  );
}
