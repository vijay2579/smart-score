import { TOAST_BASE, TOAST_VARIANTS } from "../../styles/ui";
import "../../styles/core/Toast.scss";

// Fixed-position stack rendered above all routed content (mounted once,
// at the ToastProvider level) so a toast fired right before navigating
// away — e.g. after saving a form — stays visible across the route
// change instead of unmounting with the page that triggered it.
export default function ToastViewport({ toasts, onDismiss }) {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`toast pointer-events-auto w-full max-w-sm ${TOAST_BASE} ${
            TOAST_VARIANTS[toast.type] ?? TOAST_VARIANTS.success
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="shrink-0 cursor-pointer text-white/70 transition-colors hover:text-white"
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
