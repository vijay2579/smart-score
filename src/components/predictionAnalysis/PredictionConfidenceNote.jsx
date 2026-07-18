import { useMemo } from "react";
import { SparkleIcon } from "../icons";
import { getLatestExamRepeatHits, resolveStudyDepthReport } from "../../utils/predictionAnalysis";

function summarizeTop20Hits(hitQuestions = []) {
  let count = 0;
  let marks = 0;

  hitQuestions.forEach((row) => {
    if (row.study_tier !== 20) return;
    count += 1;
    marks += Number(row.marks ?? 0);
  });

  return { count, marks };
}

export default function PredictionConfidenceNote({ analysis, examLabel }) {
  const report = useMemo(() => resolveStudyDepthReport(analysis), [analysis]);
  const top20Hits = useMemo(() => summarizeTop20Hits(getLatestExamRepeatHits(analysis)), [analysis]);

  const tier20 = report.tiers.find((tier) => tier.study_question_count === 20);
  const tier30 = report.tiers.find((tier) => tier.study_question_count === 30);
  const totalMarks = report.total_marks ?? 0;

  const studyMarks = tier20?.covered_marks ?? 0;
  const studyRate = tier20?.marks_rate ?? 0;
  const hitMarks = top20Hits.marks;
  const hitCount = top20Hits.count;
  const hitRate = totalMarks > 0 && hitMarks > 0 ? Math.round((hitMarks / totalMarks) * 100) : 0;

  if (!totalMarks || (!studyMarks && !hitMarks)) return null;

  const proofLine =
    hitMarks > 0
      ? `On ${examLabel}, ${hitCount} question${hitCount === 1 ? "" : "s"} from that top-20 list alone were worth ${hitMarks} of ${totalMarks} marks (${hitRate}%).`
      : `If you had studied only those top 20 before ${examLabel}, you could have been ready for ${studyMarks} of ${totalMarks} marks (${studyRate}%).`;

  const stretchLine =
    tier30 && tier30.covered_marks > studyMarks && studyMarks > 0
      ? ` Stretch to top 30 and the probable coverage rises to ${tier30.covered_marks} marks.`
      : "";

  return (
    <aside className="pred-confidence-note" aria-label="Study confidence">
      <SparkleIcon className="pred-confidence-note__icon" aria-hidden="true" />
      <div className="pred-confidence-note__body">
        <p className="pred-confidence-note__headline">
          <strong>Less can score more.</strong> You don&apos;t need every chapter — focus on{" "}
          <strong>just 20 high-repeat questions</strong> and you can still aim for a strong paper.
        </p>
        <p className="pred-confidence-note__proof">
          {proofLine}
          {stretchLine}
        </p>
        <p className="pred-confidence-note__sub">
          Exams keep pulling from the same pool. A short, high-value list beats reading the whole syllabus.
        </p>
      </div>
    </aside>
  );
}
