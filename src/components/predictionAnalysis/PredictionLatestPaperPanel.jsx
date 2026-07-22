import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RepeatIcon } from "../icons/sidebar";
import useOutsideClick from "../../hooks/useOutsideClick";
import { useGetPaperQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";
import { buildQuestionPaperOrderMap, sortItemsByQuestionNumber } from "../../utils/paperQuestions";
import {
  buildLatestPaperTileStats,
  isPredictionAiReady,
  MUST_PREPARE_QUESTIONS_LABEL,
  NOT_PREDICTED_QUESTIONS_LABEL,
} from "../../utils/predictionAnalysis";
import PredictionPaperModal from "./PredictionPaperModal";
import PredictionReportPrompt from "./PredictionReportPrompt";

const PREVIEW_WIDTH = 352;
const PREVIEW_HEAD_HEIGHT = 52;
const PREVIEW_LIST_MAX_HEIGHT = 224;
const PREVIEW_ESTIMATED_HEIGHT = PREVIEW_HEAD_HEIGHT + PREVIEW_LIST_MAX_HEIGHT;
const PREVIEW_GAP = 8;
const VIEWPORT_PAD = 16;
const OUTSIDE_CLICK_EVENTS = ["mousedown", "touchstart"];

function computeTilePreviewPosition(anchorRect, previewHeight = PREVIEW_ESTIMATED_HEIGHT, isMobile = false) {
  if (isMobile) {
    const width = window.innerWidth - VIEWPORT_PAD * 2;
    const left = VIEWPORT_PAD;
    let top = anchorRect.bottom + PREVIEW_GAP;
    let placement = "below";

    if (top + previewHeight > window.innerHeight - VIEWPORT_PAD) {
      top = anchorRect.top - previewHeight - PREVIEW_GAP;
      placement = "above";
    }

    top = Math.max(VIEWPORT_PAD, Math.min(top, window.innerHeight - previewHeight - VIEWPORT_PAD));

    return { left, top, width, placement };
  }

  const width = Math.min(PREVIEW_WIDTH, window.innerWidth - VIEWPORT_PAD * 2);
  const spaceRight = window.innerWidth - anchorRect.right - PREVIEW_GAP - VIEWPORT_PAD;
  const spaceLeft = anchorRect.left - PREVIEW_GAP - VIEWPORT_PAD;
  const openRight = spaceRight >= spaceLeft;

  let left;
  if (openRight) {
    left = anchorRect.right + PREVIEW_GAP;
    left = Math.min(left, window.innerWidth - width - VIEWPORT_PAD);
  } else {
    left = anchorRect.left - width - PREVIEW_GAP;
    left = Math.max(VIEWPORT_PAD, left);
  }

  // Open beside the tile with tops aligned — avoids covering the CTA above the tiles.
  let top = anchorRect.top;
  top = Math.max(VIEWPORT_PAD, Math.min(top, window.innerHeight - previewHeight - VIEWPORT_PAD));

  return {
    left,
    top,
    width,
    placement: openRight ? "right" : "left",
  };
}

function TilePreviewItem({ item }) {
  return (
    <li className={`pred-repeat-tile__preview-item${item.synthetic ? " pred-repeat-tile__preview-item--synthetic" : ""}`}>
      <div className="pred-repeat-tile__preview-row">
        {item.questionNumber ? (
          <span className="pred-repeat-tile__preview-number">{item.questionNumber}</span>
        ) : null}
        <div className="pred-repeat-tile__preview-body">
          <p className="pred-repeat-tile__preview-text">{item.label}</p>
          <div className="pred-repeat-tile__preview-meta">
            {item.marks != null ? <span>{item.marks} Marks</span> : null}
            {item.topic_name ? <span>{item.topic_name}</span> : null}
            {item.meta ? <span>{item.meta}</span> : null}
          </div>
        </div>
      </div>
    </li>
  );
}

function useIsMobileViewport() {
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

function RepeatHitTile({
  value,
  label,
  headline,
  detail,
  marks,
  marksLabel = "Marks",
  badgeValue = null,
  badgeLabel = null,
  showMarksBadge = true,
  unit = "questions",
  tone,
  icon: Icon,
  previewQuestions = [],
  previewLocked = false,
}) {
  const isMobile = useIsMobileViewport();
  const tileRef = useRef(null);
  const previewRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const open = pinnedOpen || hoverOpen;
  const previewId = `pred-tile-preview-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const sortedPreviewQuestions = useMemo(
    () => sortItemsByQuestionNumber(previewQuestions, (item) => item.questionNumber),
    [previewQuestions],
  );
  const badgeDisplayValue = badgeValue ?? marks;
  const badgeDisplayLabel = badgeLabel ?? marksLabel;
  const unitLabel = value === 1 ? unit.replace(/s$/, "") : unit;

  useEffect(
    () => () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!isMobile) setPinnedOpen(false);
  }, [isMobile]);

  function clearCloseTimer() {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function updatePosition() {
    const rect = tileRef.current?.getBoundingClientRect();
    if (!rect) return;
    const measuredHeight = previewRef.current?.getBoundingClientRect().height;
    const previewHeight =
      measuredHeight && measuredHeight > 0 ? measuredHeight : PREVIEW_ESTIMATED_HEIGHT;
    setPosition(computeTilePreviewPosition(rect, previewHeight, isMobile));
  }

  function openPreview() {
    if (previewLocked) return;
    clearCloseTimer();
    updatePosition();
    setHoverOpen(true);
  }

  function scheduleHoverClose() {
    if (pinnedOpen) return;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => setHoverOpen(false), 200);
  }

  function closePreview() {
    clearCloseTimer();
    setHoverOpen(false);
    setPinnedOpen(false);
  }

  function togglePinnedPreview() {
    if (previewLocked) return;
    clearCloseTimer();
    setPinnedOpen((current) => {
      const next = !current;
      if (next) {
        updatePosition();
        setHoverOpen(false);
      }
      return next;
    });
  }

  function handleTileClick(event) {
    event.stopPropagation();
    togglePinnedPreview();
  }

  function handleTileKeyDown(event) {
    if (previewLocked) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      togglePinnedPreview();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closePreview();
    }
  }

  useOutsideClick([tileRef, previewRef], closePreview, {
    active: open,
    events: OUTSIDE_CLICK_EVENTS,
  });

  useLayoutEffect(() => {
    if (!open) return undefined;

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, sortedPreviewQuestions.length, isMobile]);

  return (
    <>
      <article
        ref={tileRef}
        className={`pred-repeat-tile pred-repeat-tile--${tone} pred-repeat-tile--previewable${open ? " pred-repeat-tile--preview-open" : ""}`}
        tabIndex={previewLocked ? undefined : 0}
        role={previewLocked ? undefined : "button"}
        aria-expanded={previewLocked ? undefined : open}
        aria-describedby={open ? previewId : undefined}
        onClick={previewLocked ? undefined : handleTileClick}
        onKeyDown={previewLocked ? undefined : handleTileKeyDown}
        onMouseEnter={previewLocked || isMobile ? undefined : openPreview}
        onMouseLeave={previewLocked || isMobile ? undefined : scheduleHoverClose}
      >
        <span className="pred-repeat-tile__accent" aria-hidden="true" />
        <div className="pred-repeat-tile__top">
          <div className="pred-repeat-tile__head">
            {Icon ? (
              <Icon className="pred-repeat-tile__icon" aria-hidden="true" />
            ) : (
              <span className="pred-repeat-tile__dot" aria-hidden="true" />
            )}
            <span className="pred-repeat-tile__label">{label}</span>
          </div>
          {showMarksBadge ? (
            <div
              className="pred-repeat-tile__marks"
              aria-label={`${badgeDisplayValue} ${badgeDisplayLabel}`}
            >
              <span className="pred-repeat-tile__marks-value">{badgeDisplayValue}</span>
              <span className="pred-repeat-tile__marks-label">{badgeDisplayLabel}</span>
            </div>
          ) : null}
        </div>
        <div className="pred-repeat-tile__stats">
          <span className="pred-repeat-tile__value">{value}</span>
          <span className="pred-repeat-tile__unit">{unitLabel}</span>
        </div>
        <p className="pred-repeat-tile__headline">{headline}</p>
        <p className="pred-repeat-tile__detail">{detail}</p>
      </article>

      {open && position
        ? createPortal(
            <div
              ref={previewRef}
              id={previewId}
              role="tooltip"
              className={`pred-repeat-tile__preview pred-repeat-tile__preview--fixed pred-repeat-tile__preview--${position.placement} pred-repeat-tile__preview--tone-${tone}`}
              style={{
                top: position.top,
                left: position.left,
                width: position.width,
              }}
              onMouseEnter={previewLocked || isMobile ? undefined : openPreview}
              onMouseLeave={previewLocked || isMobile ? undefined : scheduleHoverClose}
            >
              <div className="pred-repeat-tile__preview-head">
                <span className="pred-repeat-tile__preview-title">{label}</span>
                <span className="pred-repeat-tile__preview-count">
                  {sortedPreviewQuestions.length} listed · {value} counted
                </span>
              </div>
              <ul className="pred-repeat-tile__preview-list">
                {sortedPreviewQuestions.length > 0 ? (
                  sortedPreviewQuestions.map((item) => <TilePreviewItem key={item.id} item={item} />)
                ) : (
                  <li className="pred-repeat-tile__preview-empty">No questions in this bucket.</li>
                )}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export default function PredictionLatestPaperPanel({
  analysis,
  subjectId,
  subject,
  examLabel,
  embedded = false,
  previewLocked = false,
  paperOpen = false,
  onPaperOpenChange,
}) {
  const latestPaperId = analysis?.latest_paper?.id;

  const { data: papers = [] } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId || !latestPaperId,
  });
  const { data: paperQuestions = [] } = useGetPaperQuestionsQuery(latestPaperId, {
    skip: !latestPaperId,
  });

  const latestPaper = useMemo(
    () => papers.find((paper) => paper.id === latestPaperId) ?? null,
    [papers, latestPaperId],
  );
  const questionMetaById = useMemo(
    () => buildQuestionPaperOrderMap(paperQuestions),
    [paperQuestions],
  );

  const tileStats = useMemo(
    () => buildLatestPaperTileStats(analysis, latestPaper, questionMetaById),
    [analysis, latestPaper, questionMetaById],
  );
  const { lists: questionLists } = tileStats;

  const repeatTiles = useMemo(() => {
    const { allRepeats, top40Study, remaining, notInDatabase, paperTotalMarks } = tileStats;
    const marksContext =
      paperTotalMarks > 0 ? `of ${paperTotalMarks}` : null;
    const allInsideTop40 = allRepeats.count > 0 && allRepeats.count === top40Study.count;
    const outsideTop40Count = Math.max(0, allRepeats.count - top40Study.count);

    const tiles = [
      {
        key: "all",
        value: allRepeats.count,
        unit: "repeats",
        label: "All hits",
        headline: "Questions from past papers that came back",
        detail: allInsideTop40
          ? `All ${allRepeats.count} are inside the ${MUST_PREPARE_QUESTIONS_LABEL} tile below · hover to see each one`
          : `${top40Study.count} inside ${MUST_PREPARE_QUESTIONS_LABEL} · ${outsideTop40Count} outside it · hover to see each one`,
        showMarksBadge: false,
        tone: "indigo",
        icon: RepeatIcon,
        previewQuestions: questionLists.all,
      },
      {
        key: "top40",
        value: top40Study.count,
        label: MUST_PREPARE_QUESTIONS_LABEL,
        headline: "Predicted questions that actually appeared",
        detail: `Same ${top40Study.count} questions matched above · hover to inspect`,
        marks: top40Study.marks,
        badgeValue: top40Study.marks,
        badgeLabel: marksContext ? `Marks ${marksContext}` : "Marks",
        tone: "teal",
        previewQuestions: questionLists.top40,
      },
      {
        key: "remaining",
        value: remaining.count,
        label: NOT_PREDICTED_QUESTIONS_LABEL,
        headline: "On this paper but outside the predicted shortlist",
        detail: `${remaining.count} questions outside the ${MUST_PREPARE_QUESTIONS_LABEL} list · hover to inspect`,
        marks: remaining.marks,
        badgeValue: remaining.marks,
        badgeLabel: marksContext ? `Marks ${marksContext}` : "Marks",
        tone: "rose",
        previewQuestions: questionLists.remaining,
      },
      {
        key: "not_in_system",
        value: notInDatabase.count,
        label: "Not in our system",
        headline: "On the printed paper but not saved in Smart Score yet",
        detail:
          notInDatabase.count > 0
            ? `${notInDatabase.count} questions we cannot show yet · hover for slots`
            : "Nothing missing from our database",
        marks: notInDatabase.marks,
        badgeValue: notInDatabase.marks,
        badgeLabel: marksContext ? `Marks ${marksContext}` : "Marks",
        tone: "rose",
        previewQuestions: questionLists.not_in_db,
      },
    ];

    return tiles.filter((tile) => tile.value > 0);
  }, [questionLists, tileStats]);

  const visibleTiles = previewLocked
    ? repeatTiles.slice(0, 2)
    : repeatTiles;
  const reportReady = isPredictionAiReady(analysis);
  const showTiles = reportReady && visibleTiles.length > 0;

  const wrapperClass = embedded
    ? "pred-latest-paper pred-latest-paper--embedded"
    : "dashboard-hub__spotlight pred-latest-paper";

  return (
    <>
      <div className={wrapperClass} aria-label="Latest paper breakdown">
        {showTiles ? (
          <div className="pred-repeat-tiles" aria-label="Paper question breakdown">
            {visibleTiles.map((tile) => (
              <RepeatHitTile key={tile.key} {...tile} previewLocked={previewLocked} />
            ))}
          </div>
        ) : (
          <PredictionReportPrompt
            tone="slate"
            badge="AI report"
            title={reportReady ? "No repeat hits yet" : "Report not generated"}
            message={
              reportReady
                ? "This paper has no repeat matches from past exams in our data."
                : "Generate the report to see Predicted questions, Not predicted, and repeat-hit breakdown."
            }
          />
        )}
      </div>

      <PredictionPaperModal
        open={paperOpen}
        onClose={() => onPaperOpenChange?.(false)}
        analysis={analysis}
        subjectId={subjectId}
        subject={subject}
        examLabel={examLabel}
        latestPaper={latestPaper}
      />
    </>
  );
}
