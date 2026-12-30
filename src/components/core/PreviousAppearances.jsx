import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronIcon } from "../icons";
import { RepeatIcon } from "../icons/sidebar";
import Loader from "./Loader";
import QuestionText from "./QuestionText";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import { formatPaperLabel } from "../../utils/examVariant";
import { getAppearanceMatchScore } from "../../utils/appearanceMatch";
import "../../styles/core/QuestionCard.scss";

const paperLabel = formatPaperLabel;

function HistoryChevron({ open }) {
  return <ChevronIcon className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />;
}

function HistoryLabel({ open }) {
  return (
    <>
      <RepeatIcon className="previous-appearances__history-icon" />
      <span className="previous-appearances__history-label">Previous appearances</span>
      <HistoryChevron open={open} />
    </>
  );
}

function metadataValue(value) {
  if (value == null || value === "") return null;
  return String(value);
}

function appearanceMetadata(appearance, question) {
  const paper = appearance.question_paper;
  const exam = metadataValue(paperLabel(paper));
  const date = metadataValue(paper?.exam_date ?? paper?.examDate ?? paper?.date);
  const questionNumber = metadataValue(appearance.question_number);
  const scheme = metadataValue(appearance.scheme_year);
  const marks = metadataValue(question.marks);
  const matchScore = getAppearanceMatchScore(appearance, question);
  const match = matchScore == null
    ? null
    : `${Math.round(matchScore * 100)}%`;

  return [
    exam && { label: "Exam", value: exam },
    date && { label: "Date", value: date },
    questionNumber && { label: "Question", value: questionNumber },
    scheme && { label: "Scheme", value: `${scheme} scheme` },
    marks && { label: "Marks", value: marks },
    match && { label: "Match", value: match },
  ].filter(Boolean);
}

function AppearanceHistory({ question, appearances, isFetching, isError, onRetry }) {
  if (isFetching) {
    return (
      <div className="previous-appearances__state" role="status" aria-live="polite">
        <Loader size="sm" label="Loading exam history…" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="previous-appearances__state previous-appearances__state--error" role="alert">
        <strong>We couldn’t load previous appearances.</strong>
        <p>Please try again. Your question access has not changed.</p>
        <button type="button" className="previous-appearances__retry" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (appearances.length === 0) {
    return (
      <p className="previous-appearances__state question-card__history-empty">
        No paper-level history recorded yet.
      </p>
    );
  }

  return (
    <div className="previous-appearances__list">
      {appearances.map((appearance, index) => {
        const metadata = appearanceMetadata(appearance, question);
        return (
          <article key={appearance.id ?? `${appearance.question_paper_id ?? "appearance"}-${index}`} className="question-card__history-item">
            {metadata.length > 0 && (
              <dl className="question-card__history-meta" aria-label={`Appearance ${index + 1} metadata`}>
                {metadata.map((item) => (
                  <div className="question-card__history-field" key={`${item.label}-${item.value}`}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="question-card__history-wording">
              <span className="question-card__history-wording-label">Question wording</span>
              <QuestionText
                text={appearance.question_text || question.question_text}
                content={appearance.content}
                marks={question.marks}
                size="xs"
                showFigures
                className="question-card__history-text"
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

function focusableElements(container) {
  return [...container.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )];
}

export default function PreviousAppearances({
  question,
  showOccurrenceCount = true,
  chipClassName = "question-card__chip",
  historyChipClassName = "question-card__chip question-card__chip--interactive question-card__chip--history",
  schemeIds,
}) {
  const { subject } = useSelectedSubject();
  const { openUpgradeModal } = useUpgradeModal();
  const subjectId = question?.subject_id ?? subject?.id;
  const { hasAccess, isPaidSubject } = useSubjectAccess(subjectId);
  const previewLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();
  const dialogId = useId();
  const dialogOpen = open && !previewLocked;

  const { data, isFetching, isError, refetch } = useGetQuestionAppearancesQuery(
    { questionId: question?.id, schemeIds },
    { skip: !question?.id || !dialogOpen },
  );
  const appearances = Array.isArray(data) ? data : [];
  const historyTriggerClassName = `${historyChipClassName} previous-appearances__trigger`;

  const closeHistory = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const openHistory = useCallback(() => {
    wasOpenRef.current = true;
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!dialogOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = requestAnimationFrame(() => closeButtonRef.current?.focus());

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHistory();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = focusableElements(dialogRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [closeHistory, dialogOpen]);

  useEffect(() => {
    if (!open && wasOpenRef.current) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, [open]);

  if (!question?.id) return null;

  const dialog = dialogOpen && typeof document !== "undefined"
    ? createPortal(
        <div
          className="previous-appearances__overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeHistory();
          }}
        >
          <section
            ref={dialogRef}
            id={dialogId}
            className="previous-appearances__dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="previous-appearances__dialog-header">
              <div className="previous-appearances__dialog-heading">
                <p className="previous-appearances__eyebrow">Exam history</p>
                <h2 id={titleId}>Previous appearances</h2>
                <p>See when this question appeared, with its exam, scheme and marks.</p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                className="previous-appearances__close"
                aria-label="Close previous appearances"
                onClick={closeHistory}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </header>

            <div className="previous-appearances__question">
              <span className="previous-appearances__question-label">Question</span>
              <QuestionText
                text={question.question_text}
                content={question.content}
                marks={question.marks}
                size="sm"
                showFigures={false}
                className="previous-appearances__question-text"
              />
            </div>

            <div className="previous-appearances__body">
              <AppearanceHistory
                question={question}
                appearances={appearances}
                isFetching={isFetching}
                isError={isError}
                onRetry={refetch}
              />
            </div>
          </section>
        </div>,
        document.body,
      )
    : null;

  return (
    <Fragment>
      <span className="previous-appearances__chips previous-appearances__chips--history">
        {showOccurrenceCount && question.occurrence_count != null && (
          <span className={chipClassName}>
            <span className="previous-appearances__occurrence-full">
              Appeared {question.occurrence_count}×
            </span>
            <span className="previous-appearances__occurrence-compact">{question.occurrence_count}×</span>
          </span>
        )}

        {previewLocked ? (
          <button
            type="button"
            onClick={() => subject && openUpgradeModal(subject)}
            className={historyTriggerClassName}
            aria-label="Unlock to view previous appearances"
          >
            <HistoryLabel open={false} />
            <span className="previous-appearances__unlock-label">Unlock</span>
          </button>
        ) : (
          <button
            ref={triggerRef}
            type="button"
            onClick={dialogOpen ? closeHistory : openHistory}
            aria-expanded={dialogOpen}
            aria-controls={dialogId}
            aria-label={dialogOpen ? "Hide previous appearances" : "Show previous appearances"}
            className={`${historyTriggerClassName}${dialogOpen ? " previous-appearances__trigger--open" : ""}`}
          >
            <HistoryLabel open={dialogOpen} />
          </button>
        )}
      </span>
      {dialog}
    </Fragment>
  );
}
