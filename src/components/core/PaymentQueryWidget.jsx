import { usePaymentHelp } from "../../context/PaymentHelpContext";

function CreditCardIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

export default function PaymentQueryWidget({ variant = "header", onTriggerClick }) {
  const { openPaymentHelp } = usePaymentHelp();

  function handleClick() {
    openPaymentHelp();
    onTriggerClick?.();
  }

  if (variant === "menu") {
    return (
      <button
        type="button"
        role="menuitem"
        className="app-header__menu-item"
        aria-controls="payment-query-widget-panel"
        onClick={handleClick}
      >
        <CreditCardIcon className="app-header__menu-icon" aria-hidden="true" />
        Payment help
      </button>
    );
  }

  return (
    <button
      type="button"
      className="app-header__text-btn"
      aria-controls="payment-query-widget-panel"
      onClick={handleClick}
    >
      Payment help
    </button>
  );
}
