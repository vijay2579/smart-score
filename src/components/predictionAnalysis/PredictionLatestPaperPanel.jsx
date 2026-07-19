import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import { RepeatIcon } from "../icons/sidebar";
import { getLatestExamRepeatHits } from "../../utils/predictionAnalysis";
import PredictionPaperModal from "./PredictionPaperModal";

function summarizeHits(hitQuestions = []) {
  const totalMarks = hitQuestions.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const tierCounts = { 20: 0, 30: 0, 40: 0 };
  const tierMarks = { 20: 0, 30: 0, 40: 0 };
  let outsideCount = 0;
  let outsideMarks = 0;

  hitQuestions.forEach((row) => {
    if (row.study_tier && tierCounts[row.study_tier] != null) {
      tierCounts[row.study_tier] += 1;
      tierMarks[row.study_tier] += Number(row.marks ?? 0);
    } else {
      outsideCount += 1;
      outsideMarks += Number(row.marks ?? 0);
    }
  });

  return {
    hitCount: hitQuestions.length,
    totalMarks,
    tierCounts,
    tierMarks,
    outsideCount,
    outsideMarks,
  };
}

function RepeatHitTile({ value, label, headline, detail, marks, tone, icon: Icon }) {
  return (
    <article className={`pred-repeat-tile pred-repeat-tile--${tone}`}>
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
        <div className="pred-repeat-tile__marks" aria-label={`${marks} marks`}>
          <span className="pred-repeat-tile__marks-value">{marks}</span>
          <span className="pred-repeat-tile__marks-label">marks</span>
        </div>
      </div>
      <div className="pred-repeat-tile__stats">
        <span className="pred-repeat-tile__value">{value}</span>
        <span className="pred-repeat-tile__unit">{value === 1 ? "question" : "questions"}</span>
      </div>
      <p className="pred-repeat-tile__headline">{headline}</p>
      <p className="pred-repeat-tile__detail">{detail}</p>
    </article>
  );
}

export default function PredictionLatestPaperPanel({
  analysis,
  subjectId,
  subject,
  examLabel,
  embedded = false,
}) {
  const [paperOpen, setPaperOpen] = useState(false);
  const hitQuestions = useMemo(() => getLatestExamRepeatHits(analysis), [analysis]);
  const summary = useMemo(() => summarizeHits(hitQuestions), [analysis]);
  const showEmptyHits = hitQuestions.length === 0;

  const repeatTiles = useMemo(() => {
    const tiles = [
      {
        key: "all",
        value: summary.hitCount,
        label: "All hits",
        headline: "Every repeat question that showed up on the latest paper",
        detail: `Matched on ${examLabel}`,
        marks: summary.totalMarks,
        tone: "indigo",
        icon: RepeatIcon,
      },
      {
        key: "20",
        value: summary.tierCounts[20],
        label: "Top 20 list",
        headline: "From your highest-priority repeat shortlist (ranks 1–20)",
        detail: "Best effort-to-payoff tier",
        marks: summary.tierMarks[20],
        tone: "blue",
      },
      {
        key: "30",
        value: summary.tierCounts[30],
        label: "Top 30 list",
        headline: "From the next stretch tier (ranks 21–30)",
        detail: "Extra coverage beyond top 20",
        marks: summary.tierMarks[30],
        tone: "violet",
      },
      {
        key: "40",
        value: summary.tierCounts[40],
        label: "Top 40 list",
        headline: "From the wider safety net (ranks 31–40)",
        detail: "Lower priority, still from the repeat bank",
        marks: summary.tierMarks[40],
        tone: "amber",
      },
      {
        key: "outside",
        value: summary.outsideCount,
        label: "Below top 40",
        headline: "Repeats outside the top-40 study list",
        detail: "Matched, but not in your main shortlist",
        marks: summary.outsideMarks,
        tone: "slate",
      },
    ];

    return tiles;
  }, [examLabel, summary]);

  const wrapperClass = embedded
    ? "pred-latest-paper pred-latest-paper--embedded"
    : "dashboard-hub__spotlight pred-latest-paper";

  return (
    <>
      <div className={wrapperClass} aria-label="Latest paper repeat hits">
        {!showEmptyHits ? (
          <div
            className="pred-repeat-tiles"
            style={{ "--pred-repeat-cols": 5 }}
            aria-label="Repeat hits by study tier"
          >
            {repeatTiles.map((tile) => (
              <RepeatHitTile key={tile.key} {...tile} />
            ))}
          </div>
        ) : (
          <p className="pred-latest-paper__empty">
            Generate the report to see repeat hits, then open the paper with tags on each match.
          </p>
        )}

        <AppButton
          variant="primary"
          size="sm"
          className="pred-latest-paper__cta"
          onClick={() => setPaperOpen(true)}
        >
          Open paper with repeat tags
        </AppButton>
      </div>

      <PredictionPaperModal
        open={paperOpen}
        onClose={() => setPaperOpen(false)}
        analysis={analysis}
        subjectId={subjectId}
        subject={subject}
        examLabel={examLabel}
      />
    </>
  );
}
