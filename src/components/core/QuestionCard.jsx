import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import BookmarkButton from "./BookmarkButton";
import Loader from "./Loader";
import PdfViewerModal from "./PdfViewerModal";
import QuestionText from "./QuestionText";
import ViewOriginalPaperLink from "./ViewOriginalPaperLink";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import "../../styles/core/QuestionCard.scss";

function rankModifiers(rank) {
  if (rank === 1) return { card: "question-card--rank-1", badge: "question-card__rank--gold" };
  if (rank === 2) return { card: "question-card--rank-2", badge: "question-card__rank--silver" };
  if (rank === 3) return { card: "question-card--rank-3", badge: "question-card__rank--bronze" };
  return { card: "", badge: "" };
}

function paperLabel(paper) {
  if (!paper) return null;
  return [paper.session, paper.year].filter(Boolean).join(" ");
}

const POPOVER_WIDTH = 512; // matches w-[32rem] below
const POPOVER_GAP = 12;

function HistoryLabel({ open, showChevron = true }) {
  return (
    <>
      Previous appearances
      {showChevron && <ChevronIcon open={open} />}
    </>
  );
}

function useIsMobile() {
  const query = "(max-width: 767px)";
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

// `onViewPaper` is called instead of each link managing its own modal —
// this list can live inside a hover-only popover that unmounts itself
// (see `hovering` below), so the modal it opens needs to be mounted
// somewhere that outlives that popover closing.
function AppearanceHistory({ question, appearances, isFetching, onViewPaper }) {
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
                {question.marks != null && (
                  <span className="question-card__history-chip">{question.marks} marks</span>
                )}
                {appearance.similarity_score != null && (
                  <span className="question-card__history-chip">
                    {Math.round(appearance.similarity_score * 100)}% match
                  </span>
                )}
              </div>
              {appearance.question_paper?.pdf_url && (
                <ViewOriginalPaperLink
                  pdfUrl={appearance.question_paper.pdf_url}
                  title={paperLabel(appearance.question_paper)}
                  onOpen={() =>
                    onViewPaper({
                      pdfUrl: appearance.question_paper.pdf_url,
                      title: paperLabel(appearance.question_paper),
                    })
                  }
                  className="question-card__paper-link shrink-0"
                />
              )}
            </div>
            <QuestionText
              text={appearance.question_text || question.question_text}
              content={question.content}
              marks={question.marks}
              size="xs"
              className="question-card__history-text"
            />
          </div>
        ))}
    </>
  );
}

// Reusable question row shared by Most Appeared Questions, Predicted
// Questions, the paper viewer, and Bookmarks. `extraBadges` lets each
// page attach page-specific context (e.g. a prediction score chip)
// without this component needing to know about every caller.
// `paperStyle` swaps the rank badge + marks pill for a plain, serif
// heading line and hides "Previous Appearances" — used on the Paper
// Archive so a browsed paper reads like the real thing instead of a
// dashboard-style list. For a split (lettered) question, pass
// `groupLabel` ("1.", hanging in the left gutter — empty string for
// every row after the first so the column still lines up) and
// `subLabel` ("a)"/"b)"/...) instead of `rank`; `hideDivider` drops the
// row separator between two sub-parts of the same question.
export default function QuestionCard({
  question,
  rank,
  groupLabel,
  subLabel,
  extraBadges,
  showBookmark = true,
  paperStyle = false,
  hideDivider = false,
}) {
  const isMobile = useIsMobile();
  const [hovering, setHovering] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState(null);
  const [viewingPaper, setViewingPaper] = useState(null);
  const closeTimeoutRef = useRef(null);
  const triggerRef = useRef(null);

  const shouldLoadAppearances = isMobile ? mobileOpen : hovering;

  const { data: appearances = [], isFetching } = useGetQuestionAppearancesQuery(question.id, {
    skip: !question.id || !shouldLoadAppearances,
  });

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

  // A short grace period rather than closing instantly on mouseleave —
  // without it, a tiny cursor wobble (or the layout nudge from a modal
  // opening) reads as "left the popover" and closes it mid-click.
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

  const isSplitPart = paperStyle && groupLabel != null;
  const paddingClass = paperStyle ? (hideDivider ? "pt-5 pb-1.5" : "py-5") : "";
  const rankStyle = !paperStyle && rank != null ? rankModifiers(rank) : { card: "", badge: "" };

  if (paperStyle) {
    return (
      <div className={`border-b border-slate-100 ${hideDivider ? "border-b-0" : ""} ${paddingClass} last:border-0`}>
        <div className="flex items-start gap-3">
          {isSplitPart && (
            <span className="mt-0.5 w-6 shrink-0 text-right font-serif text-[15px] font-bold text-slate-900">
              {groupLabel}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-serif text-[15px] font-bold text-slate-900">{subLabel ?? `${rank ?? "—"}.`}</span>
              {question.marks != null && (
                <span className="shrink-0 font-serif text-sm font-semibold text-slate-500">
                  [{question.marks} Marks]
                </span>
              )}
            </div>

            <QuestionText
              text={question.question_text}
              content={question.content}
              className="mt-1 font-serif"
            />
          </div>

          {showBookmark && <BookmarkButton questionId={question.id} />}
        </div>

        {viewingPaper && (
          <PdfViewerModal
            pdfUrl={viewingPaper.pdfUrl}
            title={viewingPaper.title}
            onClose={() => setViewingPaper(null)}
          />
        )}
      </div>
    );
  }

  return (
    <article id={question.id ? `question-${question.id}` : undefined} className={`question-card ${rankStyle.card}`}>
      <div className="question-card__row">
        {rank != null && (
          <span className={`question-card__rank ${rankStyle.badge}`}>{rank}</span>
        )}

        <div className="question-card__main">
          <QuestionText
            text={question.question_text}
            content={question.content}
            marks={question.marks}
            className="question-card__text"
          />

          <div className="question-card__meta">
            {question.topic_name && (
              <span className="question-card__chip">{question.topic_name}</span>
            )}
            {question.marks != null && (
              <span className="question-card__chip">{question.marks} marks</span>
            )}
            {question.difficulty && (
              <span className="question-card__chip">{question.difficulty}</span>
            )}
            {question.occurrence_count != null && (
              <span className="question-card__chip">Appeared {question.occurrence_count}×</span>
            )}
            {extraBadges}

            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileOpen((value) => !value)}
                aria-expanded={mobileOpen}
                className="question-card__chip question-card__chip--interactive question-card__chip--history"
              >
                <HistoryLabel open={mobileOpen} showChevron={false} />
              </button>
            ) : (
              <div
                ref={triggerRef}
                className="question-card__history-trigger-wrap"
                onMouseEnter={openPopover}
                onMouseLeave={scheduleClosePopover}
              >
                <span className="question-card__chip question-card__chip--interactive question-card__chip--history">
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
                      />
                    </div>,
                    document.body,
                  )}
              </div>
            )}
          </div>
        </div>

        {showBookmark && <BookmarkButton questionId={question.id} prominent />}
      </div>

      {isMobile && mobileOpen && (
        <div className="question-card__mobile-history">
          <AppearanceHistory
            question={question}
            appearances={appearances}
            isFetching={isFetching}
            onViewPaper={setViewingPaper}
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
    </article>
  );
}
