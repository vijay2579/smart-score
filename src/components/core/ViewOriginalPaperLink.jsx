import { useState } from "react";
import PdfViewerModal from "./PdfViewerModal";

function DocumentIcon(props) {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

// Opens the read-only, non-downloadable PDF preview for a specific
// paper. Rendered wherever a student sees a claim tied to an exact
// paper (a question's appearance history, the paper browser, etc.) so
// they can cross-check it against the original scan themselves.
//
// By default this manages its own modal. If the trigger lives inside a
// tree that can unmount on its own (e.g. a hover-only popover), pass
// `onOpen` so the caller can mount the modal somewhere that survives
// that — otherwise the popover closing on click would tear the modal
// down with it before it's even seen.
export default function ViewOriginalPaperLink({ pdfUrl, title, label = "View original paper", className = "", onOpen }) {
  const [open, setOpen] = useState(false);

  if (!pdfUrl) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        className={`inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-600 hover:underline ${className}`}
      >
        <DocumentIcon className="h-3.5 w-3.5 shrink-0" />
        {label}
      </button>

      {!onOpen && open && <PdfViewerModal pdfUrl={pdfUrl} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}
