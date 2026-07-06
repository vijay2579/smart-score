import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import LecturerAnswerPartsEditor from "../core/LecturerAnswerPartsEditor";
import LecturerAnswerBody from "./LecturerAnswerBody";
import QuestionText from "../core/QuestionText";
import { answerHtmlFromParts } from "../../lib/lecturer/answerParts";
import { richTextHasContent } from "../../utils/richText";
import { BANNER_WARNING } from "../../styles/ui";
import "../../styles/component/LecturerAnswerModal.scss";

export default function LecturerAnswerModal({
  open,
  onClose,
  question,
  parts,
  onPartsChange,
  busy = false,
  canRevise = false,
  canSubmit = true,
  existingAnswer = null,
  approvalsRequired = 2,
  onSubmit,
  onImageError,
  onPreviewEmpty,
}) {
  const partsEditorRef = useRef(null);
  const [mode, setMode] = useState("edit");

  useEffect(() => {
    if (!open) {
      setMode("edit");
      return undefined;
    }

    function onKeyDown(event) {
      if (event.key === "Escape" && !busy) onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onClose]);

  const previewHtml = useMemo(() => answerHtmlFromParts(parts), [parts]);
  const hasPreviewContent = richTextHasContent(previewHtml);

  if (!open || !question) return null;

  const title = canRevise ? "Revise your answer" : "Write your answer";
  const readOnly = Boolean(existingAnswer && !canRevise);
  const submittingLabel = canRevise ? "Submitting revision…" : "Submitting your answer…";

  function syncLatestParts() {
    const latestParts = partsEditorRef.current?.getParts() ?? parts;
    onPartsChange(latestParts);
    return latestParts;
  }

  function handlePreviewClick() {
    const latestParts = syncLatestParts();
    const html = answerHtmlFromParts(latestParts);
    if (!richTextHasContent(html)) {
      onPreviewEmpty?.("Write an answer or add an image before previewing.");
      return;
    }
    setMode("preview");
  }

  function handleSubmitClick() {
    const latestParts = syncLatestParts();
    onSubmit(latestParts);
  }

  return createPortal(
    <div className="lecturer-answer-modal" role="dialog" aria-modal="true" aria-label={title} aria-busy={busy}>
      <button type="button" className="lecturer-answer-modal__backdrop" aria-label="Close" disabled={busy} onClick={onClose} />
      <div className="lecturer-answer-modal__panel">
        <header className="lecturer-answer-modal__head">
          <div>
            <h2 className="lecturer-answer-modal__title">{title}</h2>
            <p className="lecturer-answer-modal__hint">
              {mode === "preview"
                ? "This is how your answer will appear to students once published."
                : canRevise
                  ? `Revise your ${existingAnswer.status.replace(/_/g, " ")} submission.`
                  : `Submit your answer for peer review (${approvalsRequired} approvals to publish).`}
            </p>
          </div>
          <button type="button" className="lecturer-answer-modal__close" aria-label="Close" disabled={busy} onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="lecturer-answer-modal__body">
          <section className="lecturer-answer-modal__question" aria-label="Question">
            <QuestionText
              text={question.question_text}
              content={question.content}
              marks={question.marks}
              size="sm"
            />
          </section>

          {mode === "edit" ? (
            <LecturerAnswerPartsEditor
              ref={partsEditorRef}
              parts={parts}
              onChange={onPartsChange}
              disabled={busy || readOnly}
              onImageError={onImageError}
              editorVariant="document"
              editorMinHeight={260}
            />
          ) : (
            <section className="lecturer-answer-modal__preview" aria-label="Answer preview">
              <p className="lecturer-answer-modal__preview-label">Answer preview</p>
              <LecturerAnswerBody
                html={previewHtml}
                emptyMessage="Nothing to preview yet. Go back and write your answer."
              />
            </section>
          )}

          {readOnly ? (
            <p className={`${BANNER_WARNING} lecturer-answer-modal__notice`}>
              This question already has your answer in <strong>{existingAnswer.status.replace(/_/g, " ")}</strong> status.
            </p>
          ) : null}
        </div>

        <footer className="lecturer-answer-modal__foot">
          <div className="lecturer-answer-modal__actions">
            {mode === "preview" ? (
              <AppButton type="button" variant="outline" disabled={busy} onClick={() => setMode("edit")}>
                Back to editing
              </AppButton>
            ) : (
              <AppButton type="button" variant="outline" disabled={busy} onClick={onClose}>
                Cancel
              </AppButton>
            )}
            {canSubmit && !readOnly && mode === "edit" ? (
              <AppButton type="button" variant="secondary" disabled={busy} onClick={handlePreviewClick}>
                Preview
              </AppButton>
            ) : null}
            {canSubmit && !readOnly ? (
              <AppButton type="button" disabled={busy || (mode === "preview" && !hasPreviewContent)} onClick={handleSubmitClick}>
                {busy ? (
                  <Loader size="sm" label={submittingLabel} />
                ) : canRevise ? (
                  "Submit revision"
                ) : (
                  "Submit for review"
                )}
              </AppButton>
            ) : null}
          </div>
        </footer>

        {busy ? (
          <div className="lecturer-answer-modal__submitting" role="status" aria-live="assertive" aria-label={submittingLabel}>
            <div className="lecturer-answer-modal__submitting-card">
              <Loader size="lg" />
              <p className="lecturer-answer-modal__submitting-label">{submittingLabel}</p>
              <p className="lecturer-answer-modal__submitting-detail">Please wait while your answer is saved.</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
