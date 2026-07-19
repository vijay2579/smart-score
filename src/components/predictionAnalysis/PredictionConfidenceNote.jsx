import { useMemo } from "react";
import AppButton from "../core/AppButton";
import { SparkleIcon } from "../icons";
import { getLatestExamRepeatHits, computeStudyCoverageBands, resolveStudyDepthReport } from "../../utils/predictionAnalysis";

export default function PredictionConfidenceNote({ analysis, examLabel, onViewPaper }) {
  const report = useMemo(() => resolveStudyDepthReport(analysis), [analysis]);
  const bands = useMemo(() => computeStudyCoverageBands(analysis), [analysis]);
  const top20Hits = useMemo(() => {
    const hits = getLatestExamRepeatHits(analysis);
    return hits.filter((row) => row.study_tier === 20);
  }, [analysis]);

  const tier20 = report.tiers.find((tier) => tier.study_question_count === 20);
  const tier30 = report.tiers.find((tier) => tier.study_question_count === 30);
  const totalMarks = report.total_marks ?? 0;

  const studyMarks = tier20?.covered_marks ?? bands[20].marks;
  const studyRate = tier20?.marks_rate ?? 0;
  const hitMarks = top20Hits.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const hitCount = top20Hits.length;
  const hitRate = totalMarks > 0 && hitMarks > 0 ? Math.round((hitMarks / totalMarks) * 100) : 0;

  if (!totalMarks || (!studyMarks && !hitMarks)) return null;

  const proofLine =
    hitMarks > 0
      ? `In the ${examLabel} paper, ${hitCount} question${hitCount === 1 ? "" : "s"} from that top-20 list came back — worth ${hitMarks} out of ${totalMarks} marks (${hitRate}%).`
      : `If you had focused on those top 20 before ${examLabel}, you could have been ready for about ${studyMarks} out of ${totalMarks} marks (${studyRate}%).`;

  const stretchLine =
    tier30 && tier30.covered_marks > studyMarks && studyMarks > 0
      ? ` Learn the top 30 repeats and you could aim for about ${tier30.covered_marks} marks.`
      : "";

  return (
    <aside className="pred-confidence-note" aria-label="How to read this report">
      <SparkleIcon className="pred-confidence-note__icon" aria-hidden="true" />
      <div className="pred-confidence-note__body">
        <p className="pred-confidence-note__headline">
          <strong>You don&apos;t need to study everything.</strong> Focus on the{" "}
          <strong>20 questions that appear most often</strong> in past papers — that can still be enough
          for a strong score.
        </p>
        <p className="pred-confidence-note__proof">
          {proofLine}
          {stretchLine}
        </p>
        <p className="pred-confidence-note__guide">
          <strong>What this page shows:</strong> We checked old papers to see which questions keep repeating,
          then matched that list to <strong>{examLabel}</strong>. The three cards tell you how many marks
          those top 20, 30, and 40 questions could cover. The tiles below split the latest paper by type —
          hover one to see the question list.
        </p>
        <p className="pred-confidence-note__sub">
          The same questions show up again and again. A short, focused list beats trying to cover the whole
          syllabus.
        </p>
        {onViewPaper ? (
          <AppButton
            variant="primary"
            size="sm"
            className="pred-confidence-note__cta"
            onClick={onViewPaper}
          >
            View full paper — repeats highlighted
          </AppButton>
        ) : null}
      </div>
    </aside>
  );
}
