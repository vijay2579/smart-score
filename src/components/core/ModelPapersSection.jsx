import { useEffect, useRef, useState } from "react";
import { useGetCachedModelPapersQuery, useGenerateModelPapersMutation } from "../../store/contentApi";
import PdfViewerModal from "./PdfViewerModal";
import "../../styles/core/ModelPapersSection.scss";

const PAPER_SLOTS = [1, 2, 3];
const POLL_INTERVAL_MS = 4000;

function statusMeta(status) {
  switch (status) {
    case "ready":
      return { label: "Ready", tone: "ready", action: "View" };
    case "generating":
      return { label: "Preparing", tone: "generating", action: "Wait…" };
    case "failed":
      return { label: "Failed", tone: "failed", action: "N/A" };
    default:
      return { label: "Queued", tone: "neutral", action: "Wait…" };
  }
}

function errorMessage(err) {
  return err?.data?.error || err?.message || err?.error || "Couldn't generate model papers. Please try again.";
}

export default function ModelPapersSection({ subjectId, className = "" }) {
  const [viewingPaper, setViewingPaper] = useState(null);
  const [generateError, setGenerateError] = useState(null);
  const [pollMs, setPollMs] = useState(0);
  const triggeredSubjectsRef = useRef(new Set());

  const { data: papers = [], isFetching } = useGetCachedModelPapersQuery(subjectId, {
    skip: !subjectId,
    pollingInterval: pollMs,
  });
  const [generateModelPapers, { isLoading: isInvoking }] = useGenerateModelPapersMutation();

  const slots = PAPER_SLOTS.map((n) => papers.find((p) => p.paper_number === n) ?? null);
  const anyGenerating = slots.some((s) => s?.status === "generating");
  const allReady = slots.every((s) => s?.status === "ready");

  const desiredPollMs = subjectId && anyGenerating ? POLL_INTERVAL_MS : 0;
  if (desiredPollMs !== pollMs) setPollMs(desiredPollMs);

  function trigger(id) {
    setGenerateError(null);
    generateModelPapers({ subjectId: id })
      .unwrap()
      .catch((err) => setGenerateError({ subjectId: id, message: errorMessage(err) }));
  }

  useEffect(() => {
    if (!subjectId || isFetching || anyGenerating || allReady) return;
    if (triggeredSubjectsRef.current.has(subjectId)) return;
    triggeredSubjectsRef.current.add(subjectId);
    trigger(subjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot kickoff per subject
  }, [subjectId, isFetching, anyGenerating, allReady]);

  if (!subjectId) return null;

  const currentError = generateError?.subjectId === subjectId ? generateError.message : null;

  return (
    <section className={`model-papers-section ${className}`.trim()} aria-label="Model question papers">
      {currentError && (
        <div className="model-papers-section__error">
          {currentError}
          <button
            type="button"
            onClick={() => trigger(subjectId)}
            disabled={isInvoking}
            className="model-papers-section__retry"
          >
            Try again
          </button>
        </div>
      )}

      <div className="model-papers-section__grid">
        {slots.map((paper, index) => {
          const number = index + 1;
          const meta = statusMeta(paper?.status);
          const isReady = paper?.status === "ready";

          return (
            <article
              key={number}
              className={`model-papers-section__card${
                isReady ? " model-papers-section__card--ready" : ""
              }${paper?.status === "generating" ? " model-papers-section__card--generating" : ""}${
                paper?.status === "failed" ? " model-papers-section__card--failed" : ""
              }`}
            >
              <span className="model-papers-section__number">{number}</span>

              <div className="model-papers-section__card-main">
                <h3 className="model-papers-section__card-title">Paper {number}</h3>
                <span className={`model-papers-section__status model-papers-section__status--${meta.tone}`}>
                  {meta.label}
                </span>
              </div>

              <button
                type="button"
                disabled={!isReady}
                onClick={() => setViewingPaper(paper)}
                className={`model-papers-section__action ${
                  isReady ? "model-papers-section__action--ready" : "model-papers-section__action--disabled"
                }`}
              >
                {meta.action}
              </button>
            </article>
          );
        })}
      </div>

      {viewingPaper && (
        <PdfViewerModal pdfUrl={viewingPaper.pdf_url} title={viewingPaper.title} onClose={() => setViewingPaper(null)} />
      )}
    </section>
  );
}
