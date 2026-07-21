import { CheckIcon, CloseIcon } from "../icons";
import "../../styles/core/Toast.scss";

function AlertIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}

const ICONS = {
  success: CheckIcon,
  error: AlertIcon,
};

// Fixed-position stack rendered above all routed content (mounted once,
// at the ToastProvider level) so a toast fired right before navigating
// away — e.g. after saving a form — stays visible across the route
// change instead of unmounting with the page that triggered it.
export default function ToastViewport({ toasts, onDismiss }) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((toast) => {
        const type = toast.type === "error" ? "error" : "success";
        const Icon = ICONS[type];

        return (
          <div key={toast.id} role="status" className={`toast toast--${type}`}>
            <span className="toast__icon" aria-hidden="true">
              <Icon className="toast__icon-svg" />
            </span>
            <p className="toast__message">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="toast__close"
              aria-label="Dismiss notification"
            >
              <CloseIcon strokeWidth={2} className="toast__close-icon" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
