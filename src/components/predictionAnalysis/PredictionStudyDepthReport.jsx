import { useMemo } from "react";
import { formatLatestPaperLabel, resolveStudyDepthReport } from "../../utils/predictionAnalysis";
import PredictionConfidenceNote from "./PredictionConfidenceNote";
import PredictionLatestPaperPanel from "./PredictionLatestPaperPanel";
import PredictionTierCards from "./PredictionTierCards";

export default function PredictionStudyDepthReport({ analysis, subjectId, subject }) {
  const examLabel = formatLatestPaperLabel(analysis?.latest_paper);
  const report = useMemo(() => resolveStudyDepthReport(analysis), [analysis]);

  return (
    <div className="dashboard-spotlight pred-study-report" aria-label="Prediction analysis report">
      <PredictionTierCards tiers={report.tiers} totalMarks={report.total_marks} examLabel={examLabel} />

      <PredictionLatestPaperPanel
        analysis={analysis}
        subjectId={subjectId}
        subject={subject}
        examLabel={examLabel}
        embedded
      />

      <PredictionConfidenceNote analysis={analysis} examLabel={examLabel} />

      <p className="pred-study-report__disclaimer" role="note">
        <strong>Disclaimer:</strong> These numbers are retrospective estimates from past papers only. Future
        exams may include new topics, different wording, or changed mark splits. Smart Score does not guarantee
        any minimum marks — use this as a study prioritisation guide, not an exam outcome prediction.
      </p>
    </div>
  );
}
