import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import Loader from "./Loader";
import "../../styles/core/PdfViewerModal.scss";

GlobalWorkerOptions.workerSrc = workerSrc;

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

// Renders every page of a PDF onto plain <canvas> elements (rather than
// handing the browser's own PDF plugin an <iframe src="...pdf">) so
// there's no native toolbar offering "download"/"print" buttons, and
// nothing a right-click can save as a standalone file. Combined with a
// tiled watermark and a print-time blackout (see PdfViewerModal.scss),
// this is a reasonable deterrent for a browser-based preview — a
// determined user could still screenshot the screen, which no web
// client can fully prevent.
export default function PdfViewerModal({ pdfUrl, title, onClose }) {
  const containerRef = useRef(null);
  const scrollRef = useRef(null);
  const [status, setStatus] = useState("loading");
  const [pageProgress, setPageProgress] = useState({ loaded: 0, total: 0 });

  useEffect(() => {
    document.body.classList.add("pdf-modal-open");
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;

    // Locking scroll removes the scrollbar, which shifts everything
    // behind the modal sideways by its width — including, e.g., a
    // question card a "View original paper" link was just clicked
    // from. That nudge can register as the cursor having left a
    // hover-only popover, closing (and unmounting) it out from under
    // this very modal. Padding the gap back in keeps the page still.
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    function handleKeyDown(event) {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === "p" || key === "s")) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.body.classList.remove("pdf-modal-open");
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask;

    async function renderPdf() {
      setStatus("loading");
      const container = containerRef.current;
      if (container) container.innerHTML = "";

      try {
        loadingTask = getDocument({ url: pdfUrl });
        const pdf = await loadingTask.promise;
        if (cancelled) return;

        setPageProgress({ loaded: 0, total: pdf.numPages });
        // Cap the render scale so very high-DPI screens don't blow up
        // canvas memory/render time on long papers.
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const measuredWidth = scrollRef.current?.clientWidth ?? 0;
        const maxDisplayWidth =
          measuredWidth > 0 ? measuredWidth : Math.min(window.innerWidth - 48, 1152);

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;

          const page = await pdf.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          // Fit each page to the scroll area width; cap upscale so we
          // don't rasterize wider than ~1.4× on large viewports.
          const fitScale = maxDisplayWidth / baseViewport.width;
          const displayScale = Math.min(1.4, fitScale);
          const viewport = page.getViewport({ scale: displayScale * pixelRatio });

          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = `${viewport.width / pixelRatio}px`;
          canvas.style.height = `${viewport.height / pixelRatio}px`;
          canvas.className = "mx-auto block rounded-lg border border-slate-200 shadow-sm";

          const pageWrapper = document.createElement("div");
          pageWrapper.className = "pdf-modal__page relative mb-4";
          pageWrapper.appendChild(canvas);

          const watermark = document.createElement("div");
          watermark.className = "pdf-modal__watermark";
          pageWrapper.appendChild(watermark);

          container?.appendChild(pageWrapper);

          await page.render({ canvasContext: canvas.getContext("2d"), viewport, canvas }).promise;
          if (cancelled) return;
          setPageProgress((prev) => ({ ...prev, loaded: pageNumber }));
        }

        if (!cancelled) setStatus("ready");
      } catch (err) {
        console.error("Failed to render PDF", err);
        if (!cancelled) setStatus("error");
      }
    }

    renderPdf();

    return () => {
      cancelled = true;
      loadingTask?.destroy?.();
    };
  }, [pdfUrl]);

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900">{title || "Original paper"}</h2>
              <p className="text-xs text-slate-500">Preview only — printing and downloading are disabled.</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="ml-3 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <CloseIcon className="h-4.5 w-4.5" />
            </button>
          </div>

          <div
            ref={scrollRef}
            className="min-h-0 flex-1 select-none overflow-x-hidden overflow-y-auto bg-slate-100 p-4"
          >
            {status === "loading" && (
              <div className="flex flex-col items-center justify-center gap-2 py-10">
                <Loader
                  label={`Loading paper…${
                    pageProgress.total > 0 ? ` (${pageProgress.loaded}/${pageProgress.total} pages)` : ""
                  }`}
                />
              </div>
            )}
            {status === "error" && (
              <p className="py-10 text-center text-sm text-red-600">
                Couldn&apos;t load this paper. Please try again in a moment.
              </p>
            )}
            <div ref={containerRef} />
          </div>
        </div>
      </div>

      <div className="pdf-modal-print-block fixed inset-0 hidden items-center justify-center bg-white text-lg font-medium text-slate-900 print:flex">
        Printing is disabled for this document.
      </div>
    </>,
    document.body,
  );
}
