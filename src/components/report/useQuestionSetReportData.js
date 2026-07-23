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
  const { timeBudget } = priorityTiers;
  const examPrep = analytics.examPrep;
  const { coverageSimulator } = examPrep;

  const aiPrioritiesById = useMemo(() => {
    const map = {};
    for (const item of aiReport?.questionPriorities ?? []) {
      if (item?.questionId) map[item.questionId] = item;
    }
    return map;
  }, [aiReport?.questionPriorities]);

  const headline =
    aiReport?.headline ||
    `${analytics.totalQuestions} questions mapped${subjectLabel ? ` for ${subjectLabel}` : ""}`;

  const summary =
    aiReport?.summary ||
    "These questions cover your pasted syllabus. Start with high-priority repeats, then medium if you still have time.";

  return {
    analytics,
    priorityTiers,
    outlook,
    timeBudget,
    coverageSimulator,
    aiPrioritiesById,
    headline,
    summary,
  };
}
