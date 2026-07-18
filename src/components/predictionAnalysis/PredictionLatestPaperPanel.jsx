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

function RepeatHitTile({ value, label, marks, meta, tone, icon: Icon }) {
  return (
    <article className={`pred-repeat-tile pred-repeat-tile--${tone}`}>
      <span className="pred-repeat-tile__accent" aria-hidden="true" />
      <div className="pred-repeat-tile__head">
        {Icon ? (
          <Icon className="pred-repeat-tile__icon" aria-hidden="true" />
        ) : (
          <span className="pred-repeat-tile__dot" aria-hidden="true" />
        )}
        <span className="pred-repeat-tile__label">{label}</span>
      </div>
      <span className="pred-repeat-tile__value">{value}</span>
      <p className="pred-repeat-tile__meta">
        {meta} · {marks} marks
      </p>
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
        label: "Total",
        marks: summary.totalMarks,
        meta: `All hits on ${examLabel}`,
        tone: "indigo",
        icon: RepeatIcon,
      },
      {
        key: "20",
        value: summary.tierCounts[20],
        label: "Top 20",
        marks: summary.tierMarks[20],
        meta: "Ranks 1–20",
        tone: "blue",
      },
      {
        key: "30",
        value: summary.tierCounts[30],
        label: "Top 30",
        marks: summary.tierMarks[30],
        meta: "Ranks 21–30",
        tone: "violet",
      },
      {
        key: "40",
        value: summary.tierCounts[40],
        label: "Top 40",
        marks: summary.tierMarks[40],
        meta: "Ranks 31–40",
        tone: "amber",
      },
    ];

    if (summary.outsideCount > 0) {
      tiles.push({
        key: "outside",
        value: summary.outsideCount,
        label: "Below 40",
        marks: summary.outsideMarks,
        meta: "Outside top 40",
        tone: "slate",
      });
    }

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
            style={{ "--pred-repeat-cols": repeatTiles.length }}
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
