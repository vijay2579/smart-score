import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RepeatIcon } from "../icons/sidebar";
import { useGetPaperQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";
import { buildQuestionPaperOrderMap, sortItemsByQuestionNumber } from "../../utils/paperQuestions";
import {
  buildLatestPaperTileQuestionLists,
  computeLatestPaperQuestionPartition,
  resolveStudyDepthReport,
} from "../../utils/predictionAnalysis";
import PredictionPaperModal from "./PredictionPaperModal";

function sumHitMarks(rows = []) {
  return rows.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
}

const PREVIEW_WIDTH = 352;
const PREVIEW_MAX_HEIGHT = 224;
const PREVIEW_GAP = 8;
const VIEWPORT_PAD = 16;

function computeTilePreviewPosition(anchorRect) {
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

  let top = anchorRect.top;
  top = Math.max(VIEWPORT_PAD, Math.min(top, window.innerHeight - PREVIEW_MAX_HEIGHT - VIEWPORT_PAD));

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
            {item.marks != null ? <span>{item.marks}m</span> : null}
            {item.topic_name ? <span>{item.topic_name}</span> : null}
            {item.meta ? <span>{item.meta}</span> : null}
          </div>
        </div>
      </div>
    </li>
  );
}

function RepeatHitTile({
  value,
  label,
  headline,
  detail,
  marks,
  marksLabel = "marks",
  tone,
  icon: Icon,
  previewQuestions = [],
  previewLocked = false,
}) {
  const tileRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const previewId = `pred-tile-preview-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const sortedPreviewQuestions = useMemo(
    () => sortItemsByQuestionNumber(previewQuestions, (item) => item.questionNumber),
    [previewQuestions],
  );

  useEffect(
    () => () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    [],
  );

  function updatePosition() {
    const rect = tileRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(computeTilePreviewPosition(rect));
  }

  function showPreview() {
    if (previewLocked) return;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    updatePosition();
    setOpen(true);
  }

  function hidePreview() {
    closeTimerRef.current = setTimeout(() => setOpen(false), 120);
  }

  useLayoutEffect(() => {
    if (!open) return undefined;

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  return (
    <>
      <article
        ref={tileRef}
        className={`pred-repeat-tile pred-repeat-tile--${tone} pred-repeat-tile--previewable`}
        tabIndex={0}
        aria-describedby={open ? previewId : undefined}
        onMouseEnter={showPreview}
        onMouseLeave={hidePreview}
        onFocus={showPreview}
        onBlur={hidePreview}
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
          <div className="pred-repeat-tile__marks" aria-label={`${marks} ${marksLabel}`}>
            <span className="pred-repeat-tile__marks-value">{marks}</span>
            <span className="pred-repeat-tile__marks-label">{marksLabel}</span>
          </div>
        </div>
        <div className="pred-repeat-tile__stats">
          <span className="pred-repeat-tile__value">{value}</span>
          <span className="pred-repeat-tile__unit">{value === 1 ? "question" : "questions"}</span>
        </div>
        <p className="pred-repeat-tile__headline">{headline}</p>
        <p className="pred-repeat-tile__detail">{detail}</p>
      </article>

      {open && position
        ? createPortal(
            <div
              id={previewId}
              role="tooltip"
              className={`pred-repeat-tile__preview pred-repeat-tile__preview--fixed pred-repeat-tile__preview--${position.placement} pred-repeat-tile__preview--tone-${tone}`}
              style={{
                top: position.top,
                left: position.left,
                width: position.width,
              }}
              onMouseEnter={showPreview}
              onMouseLeave={hidePreview}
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

  const report = useMemo(() => resolveStudyDepthReport(analysis), [analysis]);
  const partition = useMemo(
    () => computeLatestPaperQuestionPartition(analysis, latestPaper),
    [analysis, latestPaper],
  );
  const questionLists = useMemo(
    () => buildLatestPaperTileQuestionLists(analysis, latestPaper, questionMetaById),
    [analysis, latestPaper, questionMetaById],
  );

  const { bands, hitQuestions, outsideHits, otherTracked, otherMarks, notInDatabase, notInDatabaseMarks } =
    partition;

  const cumulative20 = bands[20].marks;
  const cumulative30 = cumulative20 + bands[30].marks;
  const cumulative40 = cumulative30 + bands[40].marks;

  const repeatTiles = useMemo(() => {
    const allHitMarks = sumHitMarks(hitQuestions);
    const outsideMarks = sumHitMarks(outsideHits);
    const expectedTotal = partition.expectedTotal;
    const trackedCount = partition.trackedCount;

    const tiles = [
      {
        key: "all",
        value: hitQuestions.length,
        label: "All hits",
        headline: "Direct repeat matches on the latest paper",
        detail: `Tagged repeats on ${examLabel} · hover to inspect each match`,
        marks: allHitMarks,
        marksLabel: "marks",
        tone: "indigo",
        icon: RepeatIcon,
        previewQuestions: questionLists.all,
      },
      {
        key: "20",
        value: bands[20].questions,
        label: "Top 20 coverage",
        headline: "Latest-paper marks covered by studying ranks 1–20",
        detail: `${bands[20].marks} marks from ${bands[20].questions} question${bands[20].questions === 1 ? "" : "s"} · hover to inspect`,
        marks: cumulative20,
        marksLabel: "probable marks",
        tone: "blue",
        previewQuestions: questionLists[20],
      },
      {
        key: "30",
        value: bands[30].questions,
        label: "Top 30 add-on",
        headline: "Extra marks from ranks 21–30 only",
        detail:
          bands[30].questions > 0
            ? `${bands[30].marks} marks from ${bands[30].questions} question${bands[30].questions === 1 ? "" : "s"} · hover to inspect`
            : `No extra latest-paper marks from ranks 21–30 · hover to inspect`,
        marks: cumulative30,
        marksLabel: "probable marks",
        tone: "violet",
        previewQuestions: questionLists[30],
      },
      {
        key: "40",
        value: bands[40].questions,
        label: "Top 40 add-on",
        headline: "Extra marks from ranks 31–40 only",
        detail:
          bands[40].questions > 0
            ? `${bands[40].marks} marks from ${bands[40].questions} question${bands[40].questions === 1 ? "" : "s"} · hover to inspect`
            : `No extra latest-paper marks from ranks 31–40 · hover to inspect`,
        marks: cumulative40,
        marksLabel: "probable marks",
        tone: "amber",
        previewQuestions: questionLists[40],
      },
      {
        key: "outside",
        value: outsideHits.length,
        label: "Outside top 40",
        headline: "Repeat hits not covered by the top-40 shortlist",
        detail: "Direct repeat match on the paper · hover to inspect",
        marks: outsideMarks,
        marksLabel: "marks",
        tone: "slate",
        previewQuestions: questionLists.outside,
      },
    ];

    tiles.push({
      key: "other",
      value: otherTracked,
      label: "Tracked, no repeat",
      headline: "Digitized on the paper but not a repeat match",
      detail: "In Smart Score, but outside repeat/study buckets · hover to inspect",
      marks: otherMarks,
      marksLabel: "marks",
      tone: "teal",
      previewQuestions: questionLists.other,
    });

    tiles.push({
      key: "not_in_db",
      value: notInDatabase,
      label: "Not in database",
      headline: "Paper slots not yet digitized in Smart Score",
      detail:
        expectedTotal > 0
          ? `${trackedCount}/${expectedTotal} tracked · hover to see missing slots`
          : "Questions on the printed paper that are not yet in Smart Score",
      marks: notInDatabaseMarks,
      marksLabel: "marks gap",
      tone: "rose",
      previewQuestions: questionLists.not_in_db,
    });

    return tiles.filter((tile) => tile.value > 0);
  }, [
    bands,
    cumulative20,
    cumulative30,
    cumulative40,
    examLabel,
    hitQuestions,
    notInDatabase,
    notInDatabaseMarks,
    otherMarks,
    otherTracked,
    outsideHits,
    partition.expectedTotal,
    partition.trackedCount,
    questionLists,
  ]);

  const visibleTiles = previewLocked
    ? repeatTiles.slice(0, 2)
    : repeatTiles;
  const showTiles = visibleTiles.length > 0;

  const wrapperClass = embedded
    ? "pred-latest-paper pred-latest-paper--embedded"
    : "dashboard-hub__spotlight pred-latest-paper";

  return (
    <>
      <div className={wrapperClass} aria-label="Latest paper repeat hits">
        {showTiles ? (
          <div className="pred-repeat-tiles" aria-label="Repeat hits and study coverage">
            {visibleTiles.map((tile) => (
              <RepeatHitTile key={tile.key} {...tile} previewLocked={previewLocked} />
            ))}
          </div>
        ) : (
          <p className="pred-latest-paper__empty">
            Generate the report to see repeat hits on the latest paper.
          </p>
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
