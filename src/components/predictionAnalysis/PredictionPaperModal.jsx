import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { groupPaperQuestions, sortItemsByQuestionNumber, formatQuestionNumberLabel } from "../../utils/paperQuestions";
import { formatPaperLabel } from "../../utils/examVariant";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import {
  classifyLatestPaperQuestion,
  computeLatestPaperQuestionPartition,
  getLatestExamRepeatHits,
  getPaperStudyBandLabel,
  PAPER_STUDY_BANDS,
  PAPER_STUDY_FILTER_OPTIONS,
  paperQuestionMatchesFilter,
  resolveExamMaxMarks,
} from "../../utils/predictionAnalysis";
import Loader from "../core/Loader";
import QuestionText from "../core/QuestionText";
import { useGetPaperQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function getBandToneClass(band) {
  if (band === PAPER_STUDY_BANDS.TOP_20) return "tier-20";
  if (band === PAPER_STUDY_BANDS.TOP_30) return "tier-30";
  if (band === PAPER_STUDY_BANDS.TOP_40) return "tier-40";
  if (band === PAPER_STUDY_BANDS.OUTSIDE) return "tier-outside";
  if (band === PAPER_STUDY_BANDS.OTHER) return "tier-other";
  return "";
}

function getItemQuestionNumberLabel(item, index = 0) {
  const raw = item.appearance?.question_number;
  if (raw != null && String(raw).trim()) return formatQuestionNumberLabel(raw, index);

  const { rank, groupLabel, subLabel } = item;
  if (subLabel) {
    const base = String(groupLabel || rank || "").replace(/\.$/, "");
    const part = String(subLabel).replace(/\)$/, "");
    return base ? `${base}${part}` : part || String(subLabel);
  }
  if (rank != null) return String(rank).replace(/\.$/, "");
  return String(index + 1);
}

function sumQuestionMarks(items) {
  return items.reduce((sum, item) => sum + Number(item.appearance.question?.marks ?? 0), 0);
}

function PaperAnalyticsToolbar({
  studyFilter,
  onStudyFilterChange,
  filterCounts,
  visibleFilterOptions,
  filterAnalytics,
  partition,
  totalMarks,
}) {
  const expectedTotal = partition.expectedTotal || 0;
  const displayMarks =
    totalMarks > 0 ? Math.min(filterAnalytics.marks, totalMarks) : filterAnalytics.marks;
  const displayRepeatMarks =
    totalMarks > 0
      ? Math.min(filterAnalytics.repeatMarks, totalMarks)
      : filterAnalytics.repeatMarks;

  const marksValue =
    totalMarks > 0 ? `${displayMarks} / ${totalMarks} marks` : `${displayMarks} marks`;
  const questionsValue =
    expectedTotal > 0 ? `${filterAnalytics.count} / ${expectedTotal}` : String(filterAnalytics.count);
  const repeatsValue =
    displayRepeatMarks > 0
      ? `${filterAnalytics.repeats} · ${displayRepeatMarks}m`
      : String(filterAnalytics.repeats);

  return (
    <div className="pred-paper-toolbar" aria-label="Paper filters and summary">
      <div className="pred-paper-toolbar__stat-chips" aria-label="Summary for current filter">
        <div className="pred-paper-stat-chip pred-paper-stat-chip--indigo">
          <span className="pred-paper-stat-chip__label">Questions</span>
          <span className="pred-paper-stat-chip__value">{questionsValue}</span>
        </div>
        <div className="pred-paper-stat-chip pred-paper-stat-chip--blue">
          <span className="pred-paper-stat-chip__label">Marks</span>
          <span className="pred-paper-stat-chip__value">{marksValue}</span>
        </div>
        <div className="pred-paper-stat-chip pred-paper-stat-chip--violet">
          <span className="pred-paper-stat-chip__label">Repeats</span>
          <span className="pred-paper-stat-chip__value">{repeatsValue}</span>
        </div>
        <div className="pred-paper-stat-chip pred-paper-stat-chip--teal">
          <span className="pred-paper-stat-chip__label">Tracked</span>
          <span className="pred-paper-stat-chip__value">{partition.trackedCount ?? 0}</span>
        </div>
      </div>

      {visibleFilterOptions.length > 0 ? (
        <div className="pred-paper-toolbar__filters" role="toolbar" aria-label="Filter paper questions">
          {visibleFilterOptions.map((option) => {
            const count = filterCounts[option.value] ?? 0;
            const active = studyFilter === option.value;

            return (
              <button
                key={option.value}
                type="button"
                className={`pred-paper-toolbar__filter${active ? " pred-paper-toolbar__filter--active" : ""}`}
                aria-pressed={active}
                onClick={() => onStudyFilterChange(option.value)}
              >
                {option.label}
                <span className="pred-paper-toolbar__filter-count">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function PaperAnalyticsQuestionRow({ item, pdfUrl, itemIndex = 0 }) {
  const { appearance, band, hit, isRepeat } = item;
  const toneClass = getBandToneClass(band);
  const bandLabel = getPaperStudyBandLabel(band) || "Unclassified";
  const questionNumber = getItemQuestionNumberLabel(item, itemIndex);
  const marks = appearance.question?.marks;
  const topicName = appearance.question?.topic?.name ?? hit?.topic_name;
  const questionText =
    appearance.question_text || appearance.question?.question_text || "—";

  return (
    <article
      className={`pred-paper-analytics-row${toneClass ? ` pred-paper-analytics-row--${toneClass}` : ""}${isRepeat ? " pred-paper-analytics-row--repeat" : ""}`}
    >
      {toneClass ? <span className="pred-paper-analytics-row__accent" aria-hidden="true" /> : null}

      <header className="pred-paper-analytics-row__meta">
        <span className="pred-paper-analytics-row__qnum">{questionNumber}</span>

        <span className={`pred-paper-analytics-row__band pred-paper-analytics-row__band--${toneClass || "neutral"}`}>
          {bandLabel}
        </span>

        {isRepeat && hit ? (
          <span className={`pred-paper-analytics-row__repeat pred-paper-analytics-row__repeat--${toneClass}`}>
            Repeat · {hit.prior_appearance_count}× before
          </span>
        ) : null}

        {marks != null && Number(marks) > 0 ? (
          <span className="pred-paper-analytics-row__marks">{marks}m</span>
        ) : null}

        {topicName ? (
          <span className="pred-paper-analytics-row__topic">{topicName}</span>
        ) : null}
      </header>

      <div className="pred-paper-analytics-row__body">
        <QuestionText
          size="xs"
          text={questionText}
          content={appearance.content}
          marks={marks}
          pdfUrl={pdfUrl}
          questionId={appearance.question?.id}
          showFigures
        />
      </div>
    </article>
  );
}

export default function PredictionPaperModal({
  open,
  onClose,
  analysis,
  subjectId,
  subject,
  examLabel,
  latestPaper = null,
}) {
  const [studyFilter, setStudyFilter] = useState("all");
  const latestPaperId = analysis?.latest_paper?.id;

  const hitQuestions = useMemo(() => getLatestExamRepeatHits(analysis), [analysis]);
  const hitById = useMemo(
    () => new Map(hitQuestions.map((row) => [String(row.id), row])),
    [hitQuestions],
  );

  const { data: papers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !open || !subjectId,
  });
  const { data: paperQuestions = [], isFetching: questionsLoading } = useGetPaperQuestionsQuery(
    latestPaperId,
    { skip: !open || !latestPaperId },
  );

  const resolvedLatestPaper = useMemo(
    () => latestPaper ?? papers.find((paper) => paper.id === latestPaperId) ?? analysis?.latest_paper ?? null,
    [latestPaper, papers, latestPaperId, analysis?.latest_paper],
  );

  const partition = useMemo(
    () => computeLatestPaperQuestionPartition(analysis, resolvedLatestPaper),
    [analysis, resolvedLatestPaper],
  );

  const groups = useMemo(() => groupPaperQuestions(paperQuestions), [paperQuestions]);
  const allItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  const enrichedItems = useMemo(() => {
    return allItems.map((item) => {
      const questionId = item.appearance.question?.id;
      const band = questionId
        ? classifyLatestPaperQuestion(
            analysis,
            questionId,
            {
              topic_id: item.appearance.question?.topic?.id,
              topic_name: item.appearance.question?.topic?.name,
            },
            hitById,
          )
        : PAPER_STUDY_BANDS.OTHER;
      const hit = questionId ? hitById.get(String(questionId)) : null;
      const isRepeat = Boolean(hit);

      return { ...item, questionId, band, hit, isRepeat };
    });
  }, [allItems, analysis, hitById]);

  const filterCounts = useMemo(() => {
    const counts = {
      all: partition.expectedTotal || enrichedItems.length,
      [PAPER_STUDY_BANDS.TOP_20]: 0,
      [PAPER_STUDY_BANDS.TOP_30]: 0,
      [PAPER_STUDY_BANDS.TOP_40]: 0,
      rest: 0,
      [PAPER_STUDY_BANDS.NOT_IN_DB]: partition.notInDatabase,
    };

    enrichedItems.forEach((item) => {
      if (item.band === PAPER_STUDY_BANDS.TOP_20) counts[PAPER_STUDY_BANDS.TOP_20] += 1;
      if (item.band === PAPER_STUDY_BANDS.TOP_30) counts[PAPER_STUDY_BANDS.TOP_30] += 1;
      if (item.band === PAPER_STUDY_BANDS.TOP_40) counts[PAPER_STUDY_BANDS.TOP_40] += 1;
      if (item.band === PAPER_STUDY_BANDS.OUTSIDE || item.band === PAPER_STUDY_BANDS.OTHER) {
        counts.rest += 1;
      }
    });

    return counts;
  }, [enrichedItems, partition.expectedTotal, partition.notInDatabase]);

  const visibleItems = useMemo(
    () => enrichedItems.filter((item) => paperQuestionMatchesFilter(item.band, studyFilter)),
    [enrichedItems, studyFilter],
  );

  const sortedVisibleItems = useMemo(
    () => sortItemsByQuestionNumber(visibleItems, (item, index) => getItemQuestionNumberLabel(item, index)),
    [visibleItems],
  );

  const filterAnalytics = useMemo(() => {
    const repeats = visibleItems.filter((item) => item.isRepeat);
    return {
      count: visibleItems.length,
      marks: sumQuestionMarks(visibleItems),
      repeats: repeats.length,
      repeatMarks: sumQuestionMarks(repeats),
    };
  }, [visibleItems]);

  const visibleFilterOptions = useMemo(
    () => PAPER_STUDY_FILTER_OPTIONS.filter((option) => (filterCounts[option.value] ?? 0) > 0),
    [filterCounts],
  );

  const pdfUrl = resolveQuestionPaperPdfUrl(resolvedLatestPaper);

  const paperTitle = examLabel || formatPaperLabel(resolvedLatestPaper);
  const subjectName = subject?.full_name || subject?.canonical_name || "Subject";
  const totalMarks =
    partition.totalMarks
    || resolveExamMaxMarks(analysis?.latest_exam?.total_marks ?? 0)
    || paperQuestions.reduce((sum, row) => sum + Number(row.question?.marks ?? 0), 0)
    || 0;

  const isLoading = papersLoading || questionsLoading;

  useEffect(() => {
    if (!open) {
      setStudyFilter("all");
      return undefined;
    }

    if (!isLoading && (filterCounts[studyFilter] ?? 0) === 0) {
      const fallback = visibleFilterOptions[0]?.value ?? "all";
      if (studyFilter !== fallback) setStudyFilter(fallback);
    }

    document.body.classList.add("pred-paper-modal-open");
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.classList.remove("pred-paper-modal-open");
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose, isLoading, studyFilter, filterCounts, visibleFilterOptions]);

  if (!open) return null;

  return createPortal(
    <div
      className="pred-paper-modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pred-paper-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="pred-paper-modal-title">
        <header className="pred-paper-modal__header">
          <div className="pred-paper-modal__header-text">
            <h2 id="pred-paper-modal-title" className="pred-paper-modal__title">
              <span className="pred-paper-modal__subject">{subjectName}</span>
              {paperTitle ? (
                <>
                  <span className="pred-paper-modal__title-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="pred-paper-modal__exam">{paperTitle}</span>
                </>
              ) : null}
            </h2>
          </div>
          <button type="button" className="pred-paper-modal__close" onClick={onClose} aria-label="Close paper">
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </header>

        {!isLoading && (visibleFilterOptions.length > 0 || partition.expectedTotal > 0) ? (
          <PaperAnalyticsToolbar
            studyFilter={studyFilter}
            onStudyFilterChange={setStudyFilter}
            filterCounts={filterCounts}
            visibleFilterOptions={visibleFilterOptions}
            filterAnalytics={filterAnalytics}
            partition={partition}
            totalMarks={totalMarks}
          />
        ) : null}

        <div className="pred-paper-modal__body">
          {isLoading && (
            <div className="pred-paper-modal__loading">
              <Loader label="Loading paper…" />
            </div>
          )}

          {!isLoading && allItems.length === 0 && studyFilter !== PAPER_STUDY_BANDS.NOT_IN_DB && (
            <p className="pred-paper-modal__empty">No questions recorded for this paper yet.</p>
          )}

          {!isLoading && studyFilter === PAPER_STUDY_BANDS.NOT_IN_DB && visibleItems.length === 0 && (
            <p className="pred-paper-modal__empty">
              {partition.notInDatabase > 0
                ? `${partition.notInDatabase} question${partition.notInDatabase === 1 ? "" : "s"} on the printed paper ${partition.notInDatabase === 1 ? "is" : "are"} not digitized in Smart Score yet — only tracked questions can be shown here.`
                : "Every question slot on this paper is already tracked in Smart Score."}
            </p>
          )}

          {!isLoading
            && allItems.length > 0
            && visibleItems.length === 0
            && studyFilter !== PAPER_STUDY_BANDS.NOT_IN_DB && (
            <p className="pred-paper-modal__empty">No questions in this filter.</p>
          )}

          {!isLoading && sortedVisibleItems.length > 0 && (
            <div className="pred-paper-analytics-list">
              {sortedVisibleItems.map((item, itemIndex) => (
                <PaperAnalyticsQuestionRow
                  key={item.appearance.id}
                  item={item}
                  pdfUrl={pdfUrl}
                  itemIndex={itemIndex}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
