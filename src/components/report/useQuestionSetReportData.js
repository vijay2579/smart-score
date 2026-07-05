import { useMemo } from "react";
import {
  computeQuestionSetAnalytics,
  formatStudyMinutes,
  mergeAiQuestionPriorities,
  resolveStudyPlans,
  scoreOutlookMeta,
} from "../../utils/questionSetAnalytics";
import { buildQuestionLabelMap } from "../../utils/questionContent";
import { buildReportGuidePanels } from "../../utils/reportGuideBullets";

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

  const studyPlans = useMemo(
    () => resolveStudyPlans(aiReport, timeBudget, priorityTiers),
    [aiReport, timeBudget, priorityTiers],
  );

  const questionLabels = useMemo(
    () => buildQuestionLabelMap(questions, priorityTiers.order),
    [questions, priorityTiers.order],
  );

  const aiPrioritiesById = useMemo(() => {
    const map = {};
    for (const item of aiReport?.questionPriorities ?? []) {
      if (item?.questionId) map[item.questionId] = item;
    }
    return map;
  }, [aiReport?.questionPriorities]);

  const guidePanels = useMemo(
    () =>
      buildReportGuidePanels({
        aiReport,
        analytics,
        examPrep,
        questionLabels,
      }),
    [aiReport, analytics, examPrep, questionLabels],
  );

  const headline =
    aiReport?.headline ||
    `${analytics.totalQuestions} questions mapped${subjectLabel ? ` for ${subjectLabel}` : ""}`;

  const summary =
    aiReport?.summary ||
    "These questions cover your pasted syllabus. Start with high-priority repeats, then medium if you still have time.";

  const timeCrunchLine =
    aiReport?.timeCrunchSummary ||
    (timeBudget.feasibility?.oneDay
      ? `With 1 day: block ${formatStudyMinutes(timeBudget.recommendedFocusMinutes)} for must-do questions (${priorityTiers.high.length} high + core medium).`
      : timeBudget.feasibility?.twoDay
        ? `This set needs ~${timeBudget.totalHours}h — tight for 1 day but workable in 2 days.`
        : `Full coverage needs ~${timeBudget.totalHours}h — use the 3-day plan and start with the high tier.`);

  return {
    analytics,
    priorityTiers,
    outlook,
    timeBudget,
    coverageSimulator,
    studyPlans,
    questionLabels,
    aiPrioritiesById,
    guidePanels,
    headline,
    summary,
    timeCrunchLine,
  };
}
