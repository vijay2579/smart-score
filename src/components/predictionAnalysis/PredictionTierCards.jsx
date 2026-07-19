import { STUDY_DEPTH_COUNTS } from "../../utils/predictionAnalysis";

const TIER_META = [
  { count: STUDY_DEPTH_COUNTS[0], tone: "blue" },
  { count: STUDY_DEPTH_COUNTS[1], tone: "violet" },
  { count: STUDY_DEPTH_COUNTS[2], tone: "amber" },
];

function formatPct(value, total) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

export default function PredictionTierCards({
  tiers = [],
  totalMarks = 0,
  examLabel = "latest exam",
}) {
  return (
    <div className="pred-prob-tiles" aria-label="Probable marks by study depth">
      {TIER_META.map(({ count, tone }) => {
        const tier = tiers.find((row) => row.study_question_count === count);
        const covered = tier?.covered_marks ?? 0;
        const rate = tier?.marks_rate ?? formatPct(covered, totalMarks);

        return (
          <article key={count} className={`pred-prob-tile pred-prob-tile--${tone}`}>
            <div className="pred-prob-tile__main">
              <span className="pred-prob-tile__tier">Top {count}</span>
              <div className="pred-prob-tile__marks">
                <span className="pred-prob-tile__marks-value">{covered}</span>
                <span className="pred-prob-tile__marks-label">probable marks</span>
              </div>
              <div className="pred-prob-tile__meter" aria-hidden="true">
                <span className="pred-prob-tile__meter-fill" style={{ width: `${Math.min(rate, 100)}%` }} />
              </div>
            </div>
            <p className="pred-prob-tile__caption">
              Study top {count} repeats → {covered}/{totalMarks || "—"} on {examLabel} ({rate}%)
            </p>
          </article>
        );
      })}
    </div>
  );
}
