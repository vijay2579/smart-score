import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import BookmarkButton from "./BookmarkButton";
import Loader from "./Loader";
import PdfViewerModal from "./PdfViewerModal";
import QuestionText from "./QuestionText";
import ViewOriginalPaperLink from "./ViewOriginalPaperLink";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS } from "../../styles/ui";

function difficultyVariant(difficulty) {
  if (difficulty === "Easy") return "green";
  if (difficulty === "Hard") return "red";
  if (difficulty === "Medium") return "amber";
  return "neutral";
}

function paperLabel(paper) {
  if (!paper) return null;
  return [paper.session, paper.year].filter(Boolean).join(" ");
}

const POPOVER_WIDTH = 512; // matches w-[32rem] below
const POPOVER_GAP = 12;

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
        <p className="text-xs text-slate-500">No paper-level history recorded yet.</p>
      )}
      {!isFetching &&
        appearances.map((appearance) => (
          <div key={appearance.id} className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {paperLabel(appearance.question_paper) && (
                  <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>{paperLabel(appearance.question_paper)}</span>
                )}
                {appearance.question_number && (
                  <span className={`${BADGE} ${BADGE_VARIANTS.violet}`}>Q{appearance.question_number}</span>
                )}
                {question.marks != null && (
                  <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>{question.marks} marks</span>
                )}
                {appearance.similarity_score != null && (
                  <span className={`${BADGE} ${BADGE_VARIANTS.amber}`}>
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
                  className="shrink-0"
                />
              )}
            </div>
            <QuestionText
              text={appearance.question_text || question.question_text}
              content={question.content}
              marks={question.marks}
              size="xs"
              className="mt-1.5"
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
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState(null);
  const [viewingPaper, setViewingPaper] = useState(null);
  const closeTimeoutRef = useRef(null);
  const triggerRef = useRef(null);

  // RTK Query caches by question id, so hovering back and forth (desktop)
  // or re-tapping (mobile) after the first load never re-fetches.
  const { data: appearances = [], isFetching } = useGetQuestionAppearancesQuery(question.id, {
    skip: !mobileExpanded && !hovering,
  });

  // Portaled to <body> (see below) rather than positioned absolute
  // within the trigger, so a clipping ancestor — e.g. the scrollable
  // accordion question lists — can't cut it off. That means its
  // position has to be computed from the trigger's real screen
  // position instead of relying on CSS.
  function openPopover() {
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

  useEffect(
    () => () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    },
    [],
  );

  const isSplitPart = paperStyle && groupLabel != null;
  const paddingClass = paperStyle ? (hideDivider ? "pt-5 pb-1.5" : "py-5") : "py-3";

  return (
    <div className={`border-b border-slate-100 ${hideDivider ? "border-b-0" : ""} ${paddingClass} last:border-0`}>
      <div className="flex items-start gap-3">
        {!paperStyle && rank != null && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">
            {rank}
          </span>
        )}

        {/* Reserves a fixed-width gutter for a split question's "1." so
            every sub-part's label/text — "a)", "b)", ... — lines up at
            exactly the same x position, whether or not this particular
            row is the one showing the group number. */}
        {isSplitPart && (
          <span className="mt-0.5 w-6 shrink-0 text-right font-serif text-[15px] font-bold text-slate-900">
            {groupLabel}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {paperStyle && (
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-serif text-[15px] font-bold text-slate-900">{subLabel ?? `${rank ?? "—"}.`}</span>
              {question.marks != null && (
                <span className="shrink-0 font-serif text-sm font-semibold text-slate-500">
                  [{question.marks} Marks]
                </span>
              )}
            </div>
          )}

          <QuestionText
            text={question.question_text}
            content={question.content}
            marks={paperStyle ? undefined : question.marks}
            className={paperStyle ? "mt-1 font-serif" : ""}
          />

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {question.topic_name && (
              <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>{question.topic_name}</span>
            )}
            {!paperStyle && question.marks != null && (
              <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>{question.marks} marks</span>
            )}
            {question.difficulty && (
              <span className={`${BADGE} ${BADGE_VARIANTS[difficultyVariant(question.difficulty)]}`}>
                {question.difficulty}
              </span>
            )}
            {question.occurrence_count != null && (
              <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>Appeared {question.occurrence_count}×</span>
            )}
            {extraBadges}
          </div>

          {!paperStyle && (
            <>
              {/* Desktop: hover trigger, popover opens to the right */}
              <div
                ref={triggerRef}
                className="mt-2.5 hidden md:inline-block"
                onMouseEnter={openPopover}
                onMouseLeave={scheduleClosePopover}
              >
                <span className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
                  Previous Appearances
                  <ChevronIcon open={hovering} />
                </span>

                {hovering &&
                  popoverPosition &&
                  createPortal(
                    <div
                      className="fixed z-40 w-[32rem] max-w-[38rem] -translate-y-1/2 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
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

              {/* Mobile: tap to expand inline */}
              <button
                type="button"
                onClick={() => setMobileExpanded((value) => !value)}
                className="mt-2.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-600 hover:underline md:hidden"
              >
                Previous Appearances
                <ChevronIcon open={mobileExpanded} />
              </button>
            </>
          )}
        </div>

        {showBookmark && <BookmarkButton questionId={question.id} />}
      </div>

      {/* Full row width on mobile, rather than being squeezed into the
          middle column next to the rank badge and bookmark button. */}
      {!paperStyle && mobileExpanded && (
        <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 md:hidden">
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
    </div>
  );
}
