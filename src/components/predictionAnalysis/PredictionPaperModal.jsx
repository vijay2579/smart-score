import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { groupPaperQuestions } from "../../utils/paperQuestions";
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
import QuestionCard from "../core/QuestionCard";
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

function HitChips({ hit, band }) {
  if (!hit) return null;

  const tierLabel = getPaperStudyBandLabel(band) || "Repeat";
  const tierClass =
    band === PAPER_STUDY_BANDS.TOP_20
      ? "pred-hit-chip--tier-20"
      : band === PAPER_STUDY_BANDS.TOP_30
        ? "pred-hit-chip--tier-30"
        : band === PAPER_STUDY_BANDS.TOP_40
          ? "pred-hit-chip--tier-40"
          : "pred-hit-chip--tier-outside";

  return (
    <div
      className="pred-paper-modal-row__chips"
      aria-label={`${tierLabel} repeat · seen ${hit.prior_appearance_count} times before`}
    >
      <span className={`pred-hit-chip pred-hit-chip--repeat ${tierClass}`}>Repeat</span>
      <span className={`pred-hit-chip ${tierClass}`}>{tierLabel}</span>
      <span className="pred-hit-chip pred-hit-chip--count">{hit.prior_appearance_count}× before</span>
    </div>
  );
}

const LEGEND_ITEMS = [
  { key: PAPER_STUDY_BANDS.TOP_20, label: "Top 20", tone: "20" },
  { key: PAPER_STUDY_BANDS.TOP_30, label: "Top 30 add-on", tone: "30" },
  { key: PAPER_STUDY_BANDS.TOP_40, label: "Top 40 add-on", tone: "40" },
  { key: PAPER_STUDY_BANDS.OUTSIDE, label: "Below top 40", tone: "outside" },
];

function getBandRowClass(band, isRepeat) {
  if (!isRepeat) return "";
  if (band === PAPER_STUDY_BANDS.TOP_20) return "pred-paper-modal-row--hit pred-paper-modal-row--tier-20";
  if (band === PAPER_STUDY_BANDS.TOP_30) return "pred-paper-modal-row--hit pred-paper-modal-row--tier-30";
  if (band === PAPER_STUDY_BANDS.TOP_40) return "pred-paper-modal-row--hit pred-paper-modal-row--tier-40";
  if (band === PAPER_STUDY_BANDS.OUTSIDE) return "pred-paper-modal-row--hit pred-paper-modal-row--tier-outside";
  return "";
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
  const { profile } = useAuth();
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

  const pdfUrl = resolveQuestionPaperPdfUrl(resolvedLatestPaper);

  const programLine = [profile?.program?.name, profile?.branch?.name].filter(Boolean).join(" — ");
  const universityName = profile?.university?.short_name || profile?.university?.name;
  const paperTitle = examLabel || formatPaperLabel(resolvedLatestPaper);
  const maxMarks =
    resolveExamMaxMarks(analysis?.latest_exam?.total_marks ?? 0)
    || paperQuestions.reduce((sum, row) => sum + Number(row.question?.marks ?? 0), 0)
    || 100;

  const isLoading = papersLoading || questionsLoading;

  useEffect(() => {
    if (!open) {
      setStudyFilter("all");
      return undefined;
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
  }, [open, onClose]);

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
              {paperTitle}
            </h2>
            <p className="pred-paper-modal__subtitle">
              Full question paper with repeat highlights. Filter by study tier or view everything.
            </p>
          </div>
          <button type="button" className="pred-paper-modal__close" onClick={onClose} aria-label="Close paper">
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </header>

        {!isLoading && (allItems.length > 0 || partition.expectedTotal > 0) ? (
          <div className="pred-paper-modal__filters" role="toolbar" aria-label="Filter paper questions">
            {PAPER_STUDY_FILTER_OPTIONS.map((option) => {
              const count = filterCounts[option.value] ?? 0;
              const active = studyFilter === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  className={`pred-paper-modal__filter${active ? " pred-paper-modal__filter--active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setStudyFilter(option.value)}
                >
                  {option.label}
                  <span className="pred-paper-modal__filter-count">{count}</span>
                </button>
              );
            })}
          </div>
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

          {!isLoading && visibleItems.length > 0 && (
            <div className="pred-paper-modal__sheet overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-5 font-serif">
                <div className="text-center">
                  {universityName && (
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{universityName}</p>
                  )}
                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                    {subject?.full_name || subject?.canonical_name || "Subject"}
                  </h3>
                  {programLine && <p className="mt-0.5 text-xs text-slate-500">{programLine}</p>}
                  {paperTitle && <p className="mt-0.5 text-xs text-slate-500">{paperTitle}</p>}
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Time: 3 Hrs</span>
                  <span>
                    Showing {visibleItems.length}/{partition.expectedTotal || allItems.length} · Max. Marks: {maxMarks}
                  </span>
                </div>

                {hitQuestions.length > 0 && studyFilter === "all" ? (
                  <div className="pred-paper-modal__legend" aria-label="Repeat highlight legend">
                    <span className="pred-paper-modal__legend-title">Repeat highlights</span>
                    {LEGEND_ITEMS.map((item) => (
                      <span
                        key={item.key}
                        className={`pred-paper-modal__legend-item pred-paper-modal__legend-item--${item.tone}`}
                      >
                        {item.label}
                      </span>
                    ))}
                    <span className="pred-paper-modal__legend-note">
                      {hitQuestions.length} repeat hit{hitQuestions.length === 1 ? "" : "s"}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="px-6 pb-4">
                {visibleItems.map(({ appearance, rank, groupLabel, subLabel, hideDivider, band, hit, isRepeat }) => (
                  <div key={appearance.id} className={`pred-paper-modal-row ${getBandRowClass(band, isRepeat)}`}>
                    {isRepeat ? <span className="pred-paper-modal-row__accent" aria-hidden="true" /> : null}
                    {isRepeat ? (
                      <div className="pred-paper-modal-row__hit-bar">
                        <HitChips hit={hit} band={band} />
                        <span className="pred-paper-modal-row__hit-label">Matched from past papers</span>
                      </div>
                    ) : null}
                    <QuestionCard
                      paperStyle
                      rank={rank}
                      groupLabel={groupLabel}
                      subLabel={subLabel}
                      hideDivider={hideDivider}
                      question={{
                        id: appearance.question?.id,
                        question_text:
                          appearance.question_text || appearance.question?.question_text || "—",
                        content: appearance.content,
                        marks: appearance.question?.marks,
                        difficulty: appearance.question?.difficulty,
                        topic_name: appearance.question?.topic?.name ?? hit?.topic_name,
                      }}
                      showBookmark={false}
                      pdfUrl={pdfUrl}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
