import { useEffect } from "react";
import { createPortal } from "react-dom";
import PredictionPaperModal from "../predictionAnalysis/PredictionPaperModal";
import Loader from "../core/Loader";
import { CloseIcon } from "../icons";
import { useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import "../../styles/component/PredictionAnalysisPage.scss";

function AdminPredictionModalShell({ title, subtitle, onClose, children }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.body.classList.add("pred-paper-modal-open");
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("pred-paper-modal-open");
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="pred-paper-modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pred-paper-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="admin-pred-paper-modal-title">
        <header className="pred-paper-modal__header">
          <div className="pred-paper-modal__header-text">
            <h2 id="admin-pred-paper-modal-title" className="pred-paper-modal__title">
              <span className="pred-paper-modal__subject">{title}</span>
              {subtitle ? (
                <>
                  <span className="pred-paper-modal__title-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="pred-paper-modal__exam">{subtitle}</span>
                </>
              ) : null}
            </h2>
          </div>
          <button type="button" className="pred-paper-modal__close" onClick={onClose} aria-label="Close">
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </header>
        <div className="pred-paper-modal__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export default function AdminPaperPredictionDetailModal({ subject, onClose }) {
  const subjectId = subject?.subject_id;
  const subjectName = subject?.subject_name || subject?.canonical_name || "Subject";
  const examLabel = subject?.latest_paper_label || "";

  const {
    data: analysis,
    isLoading,
    isError,
    error,
  } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId },
    { skip: !subjectId },
  );

  if (isLoading) {
    return (
      <AdminPredictionModalShell title={subjectName} subtitle={examLabel} onClose={onClose}>
        <div className="pred-paper-modal__loading">
          <Loader label="Loading paper…" />
        </div>
      </AdminPredictionModalShell>
    );
  }

  if (isError) {
    return (
      <AdminPredictionModalShell title={subjectName} subtitle={examLabel} onClose={onClose}>
        <p className="pred-paper-modal__empty">
          {error?.message || "Couldn't load this subject's paper prediction."}
        </p>
      </AdminPredictionModalShell>
    );
  }

  if (!analysis?.latest_paper?.id) {
    return (
      <AdminPredictionModalShell title={subjectName} subtitle={examLabel} onClose={onClose}>
        <p className="pred-paper-modal__empty">
          Not enough completed past papers to open the prediction analysis paper for this subject yet.
        </p>
      </AdminPredictionModalShell>
    );
  }

  return (
    <PredictionPaperModal
      open
      onClose={onClose}
      analysis={analysis}
      subjectId={subjectId}
      subject={{
        full_name: subject?.subject_name,
        canonical_name: subject?.canonical_name,
      }}
      examLabel={examLabel || undefined}
      latestPaper={analysis.latest_paper}
    />
  );
}
