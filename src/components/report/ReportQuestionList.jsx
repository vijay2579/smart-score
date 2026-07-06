import { useMemo } from "react";
import useQuestionSolutions from "../../hooks/useQuestionSolutions";
import { buildStudyAnswerGuide } from "../../utils/studyAnswerGuide";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import ReportQuestionItem from "../core/ReportQuestionItem";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";

export default function ReportQuestionList({
  questions = [],
  priorityTiers = null,
  aiPrioritiesById = {},
  showRank = true,
  className = "",
}) {
  const { subject } = useSelectedSubject();
  const subjectId = subject?.id ?? null;
  const solutionsById = useQuestionSolutions(questions);

  const tierById = useMemo(() => {
    const map = new Map();
    if (!priorityTiers) return map;

    for (const tier of ["high", "medium", "low"]) {
      for (const item of priorityTiers[tier] ?? []) {
        map.set(item.id, tier);
      }
    }
    return map;
  }, [priorityTiers]);

  const studyMinutesById = useMemo(() => {
    const map = new Map();
    if (!priorityTiers) return map;

    for (const tier of ["high", "medium", "low"]) {
      for (const item of priorityTiers[tier] ?? []) {
        map.set(item.id, item.studyMinutes);
      }
    }
    return map;
  }, [priorityTiers]);

  const orderedQuestions = useMemo(() => {
    const order = priorityTiers?.order?.length
      ? priorityTiers.order
      : questions.map((question) => question.id);
    const byId = new Map(questions.map((question) => [question.id, question]));
    return order.map((id) => byId.get(id)).filter(Boolean);
  }, [questions, priorityTiers?.order]);

  if (orderedQuestions.length === 0) return null;

  return (
    <div className={`qs-report qs-report--question-list${className ? ` ${className}` : ""}`}>
      <ol className="qs-report__matched-list report-question-list">
        {orderedQuestions.map((question, index) => {
        const tier = tierById.get(question.id);
        const howToAnswer = buildStudyAnswerGuide({
          question,
          aiReason: aiPrioritiesById[question.id]?.reason,
          solutionText: solutionsById[question.id],
        });

        return (
          <ReportQuestionItem
            key={question.id}
            question={question}
            rank={showRank ? index + 1 : null}
            tier={tier}
            studyMinutes={studyMinutesById.get(question.id) ?? null}
            howToAnswer={howToAnswer}
            subjectId={question.subject_id ?? subjectId}
          />
        );
      })}
      </ol>
    </div>
  );
}
