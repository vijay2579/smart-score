import { usePaymentHelp } from "../../context/PaymentHelpContext";

export default function PaymentQueryWidget() {
  const { openPaymentHelp } = usePaymentHelp();

  return (
    <button
      type="button"
      className="app-header__text-btn"
      aria-controls="payment-query-widget-panel"
      onClick={() => openPaymentHelp()}
    >
      Payment help
    </button>
  );
}
