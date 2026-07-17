import { useEffect } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";

function WarningIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

// Lightweight replacement for window.confirm() on destructive admin
// actions (delete paper, delete subject, ...) — same createPortal-to-
// <body> pattern as PdfViewerModal, so it always renders above whatever
// triggered it regardless of surrounding layout/overflow.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !loading) onCancel();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, loading]);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          {danger && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
              <WarningIcon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 pt-0.5">
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            {message && <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{message}</p>}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <AppButton variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </AppButton>
          <AppButton variant={danger ? "danger" : "primary"} size="sm" onClick={onConfirm} disabled={loading}>
            {loading ? "Working…" : confirmLabel}
          </AppButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
