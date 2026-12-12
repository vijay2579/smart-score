import { useMemo } from "react";
import {
  computeQuestionSetAnalytics,
  mergeAiQuestionPriorities,
  scoreOutlookMeta,
} from "../../utils/questionSetAnalytics";

export default function useQuestionSetReportData({
  questions,
  aiReport,
  subjectLabel,
}) {
  const analytics = useMemo(() => computeQuestionSetAnalytics(questions), [questions]);
  const priorityTiers = useMemo(
    () => mergeAiQuestionPriorities(analytics.priorityTiers, aiReport?.questionPriorities),
    [analytics.priorityTiers, aiReport?.questionPriorities],
  );
  const outlook = scoreOutlookMeta(aiReport?.scoreOutlook);

  const headline =
    aiReport?.headline ||
    `${analytics.totalQuestions} questions mapped${subjectLabel ? ` for ${subjectLabel}` : ""}`;

  const summary =
    aiReport?.summary ||
    "These questions cover your pasted syllabus. Start with high-priority repeats, then practice the medium-priority set.";

  return {
    analytics,
    priorityTiers,
    outlook,
    headline,
    summary,
  };
}
