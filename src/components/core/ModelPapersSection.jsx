import { useEffect, useRef, useState } from "react";
import { useGetCachedModelPapersQuery, useGenerateModelPapersMutation } from "../../store/contentApi";
import PdfViewerModal from "./PdfViewerModal";
import { BADGE, BADGE_VARIANTS, BTN_PRIMARY, CARD } from "../../styles/ui";

const PAPER_SLOTS = [1, 2, 3];
const POLL_INTERVAL_MS = 4000;

function statusMeta(status) {
  switch (status) {
    case "ready":
      return { label: "Ready", variant: "green" };
    case "generating":
      return { label: "Generating…", variant: "amber" };
    case "failed":
      return { label: "Couldn't generate", variant: "red" };
    default:
      return { label: "Not generated yet", variant: "neutral" };
  }
}

function errorMessage(err) {
  return err?.data?.error || err?.message || err?.error || "Couldn't generate model papers. Please try again.";
}

// AI-generated VTU-format model papers for a subject, analysed from
// its historical question bank by Gemini via the `generate-model-
// papers` Edge Function and cached in `model_question_paper` — the
// first student to open a subject triggers the (one-time) generation,
// every student after that just reads the cached PDFs from here.
export default function ModelPapersSection({ subjectId, className = "" }) {
  const [viewingPaper, setViewingPaper] = useState(null);
  // Tagged with the subjectId it belongs to, so switching subjects
  // never shows a stale error from a different one.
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

  // Derived directly during render (rather than via an effect) so
  // there's no one-render lag before polling starts once a paper
  // flips to "generating" — see https://react.dev/learn/you-might-not-need-an-effect.
  const desiredPollMs = subjectId && anyGenerating ? POLL_INTERVAL_MS : 0;
  if (desiredPollMs !== pollMs) setPollMs(desiredPollMs);

  function trigger(id) {
    setGenerateError(null);
    generateModelPapers(id)
      .unwrap()
      .catch((err) => setGenerateError({ subjectId: id, message: errorMessage(err) }));
  }

  useEffect(() => {
    if (!subjectId || isFetching || anyGenerating || allReady) return;
    if (triggeredSubjectsRef.current.has(subjectId)) return;
    triggeredSubjectsRef.current.add(subjectId);
    trigger(subjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trigger is stable enough for this one-shot kickoff
  }, [subjectId, isFetching, anyGenerating, allReady]);

  if (!subjectId) return null;

  const currentError = generateError?.subjectId === subjectId ? generateError.message : null;

  return (
    <div className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">AI-generated model papers</h2>
        {currentError && (
          <button
            type="button"
            onClick={() => trigger(subjectId)}
            disabled={isInvoking}
            className="cursor-pointer text-xs font-semibold text-blue-600 hover:underline disabled:cursor-not-allowed disabled:opacity-60"
          >
            Try again
          </button>
        )}
      </div>

      {currentError && <p className="mb-3 text-xs text-red-600">{currentError}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        {slots.map((paper, index) => {
          const number = index + 1;
          const meta = statusMeta(paper?.status);
          return (
            <div key={number} className={`${CARD} flex flex-col gap-2 p-4`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Model Paper {number}</span>
                <span className={`${BADGE} ${BADGE_VARIANTS[meta.variant]} shrink-0`}>{meta.label}</span>
              </div>
              <p className="text-xs text-slate-500">
                Built from the highest-yield questions across previous papers for this subject, in VTU format.
              </p>
              <button
                type="button"
                disabled={paper?.status !== "ready"}
                onClick={() => setViewingPaper(paper)}
                className={`${BTN_PRIMARY} mt-auto py-2 text-sm`}
              >
                {paper?.status === "ready" ? "View paper" : "Preparing…"}
              </button>
            </div>
          );
        })}
      </div>

      {viewingPaper && (
        <PdfViewerModal pdfUrl={viewingPaper.pdf_url} title={viewingPaper.title} onClose={() => setViewingPaper(null)} />
      )}
    </div>
  );
}
