import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RepeatIcon } from "../icons/sidebar";
import Loader from "./Loader";
import PdfViewerModal from "./PdfViewerModal";
import QuestionText from "./QuestionText";
import ViewOriginalPaperLink from "./ViewOriginalPaperLink";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import { formatPaperLabel } from "../../utils/examVariant";
import "../../styles/core/QuestionCard.scss";

const POPOVER_WIDTH = 512;
const POPOVER_GAP = 12;

const paperLabel = formatPaperLabel;

function HistoryLabel({ open, showChevron = true, iconOnly = false }) {
  if (iconOnly) {
    return (
      <>
        <RepeatIcon className="previous-appearances__history-icon" />
        {showChevron && <ChevronIcon open={open} />}
      </>
    );
  }

  return (
    <>
      <span className="previous-appearances__history-label">Previous appearances</span>
      {showChevron && <ChevronIcon open={open} />}
    </>
  );
}

function useIsMobile() {
  const query = "(max-width: 639px)";
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false,
  );

  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event) => setIsMobile(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}

function ChevronIcon({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function AppearanceHistory({ question, appearances, isFetching, onViewPaper, previewLocked = false }) {
  return (
    <>
      {isFetching && <Loader size="sm" label="Loading exam history…" />}
      {!isFetching && appearances.length === 0 && (
        <p className="question-card__history-empty">No paper-level history recorded yet.</p>
      )}
      {!isFetching &&
        appearances.map((appearance) => (
          <div key={appearance.id} className="question-card__history-item">
            <div className="question-card__history-meta">
              <div className="question-card__history-chips">
                {paperLabel(appearance.question_paper) && (
                  <span className="question-card__history-chip">{paperLabel(appearance.question_paper)}</span>
                )}
                {appearance.question_number && (
                  <span className="question-card__history-chip">Q. {appearance.question_number}</span>
                )}
                {appearance.scheme_year != null && (
                  <span className="question-card__history-chip">{appearance.scheme_year} scheme</span>
                )}
                {question.marks != null && (
                  <span className="question-card__history-chip">{question.marks} marks</span>
                )}
                {appearance.similarity_score != null && (
                  <span className="question-card__history-chip">
                    {Math.round(appearance.similarity_score * 100)}% match
                  </span>
                )}
              </div>
              {resolveQuestionPaperPdfUrl(appearance.question_paper) && !previewLocked && (
                <ViewOriginalPaperLink
                  pdfUrl={resolveQuestionPaperPdfUrl(appearance.question_paper)}
                  title={paperLabel(appearance.question_paper)}
                  onOpen={() =>
                    onViewPaper({
                      pdfUrl: resolveQuestionPaperPdfUrl(appearance.question_paper),
                      title: paperLabel(appearance.question_paper),
                    })
                  }
                  className="question-card__paper-link shrink-0"
                />
              )}
            </div>
            <QuestionText
              text={appearance.question_text || question.question_text}
              content={appearance.content}
              marks={question.marks}
              size="xs"
              showFigures={false}
              className="question-card__history-text"
            />
          </div>
        ))}
    </>
  );
}

export default function PreviousAppearances({
  question,
  showOccurrenceCount = true,
  chipClassName = "question-card__chip",
  historyChipClassName = "question-card__chip question-card__chip--interactive question-card__chip--history",
  mobileHistoryClassName = "question-card__mobile-history",
  schemeIds,
}) {
  const { subject } = useSelectedSubject();
  const { openUpgradeModal } = useUpgradeModal();
  const subjectId = question?.subject_id ?? subject?.id;
  const { hasAccess, isPaidSubject } = useSubjectAccess(subjectId);
  const previewLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const isMobile = useIsMobile();
  const [hovering, setHovering] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState(null);
  const [viewingPaper, setViewingPaper] = useState(null);
  const closeTimeoutRef = useRef(null);
  const triggerRef = useRef(null);

  const shouldLoadAppearances = !previewLocked && (isMobile ? mobileOpen : hovering);

  const { data: appearances = [], isFetching } = useGetQuestionAppearancesQuery(
    { questionId: question?.id, schemeIds },
    { skip: !question?.id || !shouldLoadAppearances },
  );

  function openPopover() {
    setMobileOpen(false);

    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const fitsRight = rect.right + POPOVER_GAP + POPOVER_WIDTH <= window.innerWidth - 16;
      setPopoverPosition({
        top: rect.top + rect.height / 2,
        left: fitsRight ? rect.right + POPOVER_GAP : Math.max(16, rect.left - POPOVER_WIDTH - POPOVER_GAP),
      });
    }
    setHovering(true);
  }

  function scheduleClosePopover() {
    closeTimeoutRef.current = setTimeout(() => setHovering(false), 200);
  }

  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  useEffect(
    () => () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    },
    [],
  );

  if (!question?.id) return null;

  return (
    // A real Fragment (not a wrapping <div className="previous-appearances">
    // with display:contents) so the chip row and mobile-history panel below
    // are true siblings of the other meta chips — some browsers don't size
    // percentage-width flex children correctly through a display:contents
    // ancestor, which was clipping the mobile history panel's width.
    <Fragment>
      <span className="previous-appearances__chips">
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
            className={historyChipClassName}
            aria-label="Unlock to view previous appearances"
          >
            <RepeatIcon className="previous-appearances__history-icon" />
            <span className="previous-appearances__history-label">Previous appearances · Unlock</span>
          </button>
        ) : isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen((value) => !value)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Hide previous appearances" : "Show previous appearances"}
            className={`${historyChipClassName}${mobileOpen ? " previous-appearances__trigger--open" : ""}`}
          >
            <HistoryLabel open={mobileOpen} showChevron={false} iconOnly />
          </button>
        ) : (
          <div
            ref={triggerRef}
            className="question-card__history-trigger-wrap"
            onMouseEnter={openPopover}
            onMouseLeave={scheduleClosePopover}
          >
            <span className={historyChipClassName}>
              <HistoryLabel open={hovering} />
            </span>

            {hovering &&
              popoverPosition &&
              createPortal(
                <div
                  className="question-card__popover"
                  style={{ top: popoverPosition.top, left: popoverPosition.left }}
                  onMouseEnter={openPopover}
                  onMouseLeave={scheduleClosePopover}
                >
                  <AppearanceHistory
                    question={question}
                    appearances={appearances}
                    isFetching={isFetching}
                    onViewPaper={setViewingPaper}
                    previewLocked={previewLocked}
                  />
                </div>,
                document.body,
              )}
          </div>
        )}
      </span>

      {isMobile && mobileOpen && !previewLocked && (
        <div className={`previous-appearances__mobile-history ${mobileHistoryClassName}`}>
          <div className="previous-appearances__mobile-history-head">
            <span className="previous-appearances__mobile-history-title">Previous appearances</span>
            <button
              type="button"
              className="previous-appearances__mobile-history-close"
              aria-label="Close previous appearances"
              onClick={() => setMobileOpen(false)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <AppearanceHistory
            question={question}
            appearances={appearances}
            isFetching={isFetching}
            onViewPaper={setViewingPaper}
            previewLocked={previewLocked}
          />
        </div>
      )}

      {viewingPaper && (
        <PdfViewerModal
          pdfUrl={viewingPaper.pdfUrl}
          title={viewingPaper.title}
          onClose={() => setViewingPaper(null)}
        />
      )}
    </Fragment>
  );
}
