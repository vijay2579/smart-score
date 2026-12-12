import { useMemo } from "react";
import ReportQuestionItem from "../core/ReportQuestionItem";
import { priorityTierMeta } from "../../utils/questionSetAnalytics";

export default function PriorityTierQuestions({ tier, tierItems = [], questions = [] }) {
  const meta = priorityTierMeta(tier);

  const questionsById = useMemo(
    () => new Map(questions.map((question) => [question.id, question])),
    [questions],
  );

  if (tierItems.length === 0) {
    return <p className="qs-report__priority-empty">No questions in this tier.</p>;
  }

  return (
    <div className="qs-report__priority-tab-scroll">
      <p className="qs-report__priority-hint">{meta.hint}</p>
      <ol className="qs-report__matched-list qs-report__matched-list--priority-tab">
        {tierItems.map((item, index) => {
          const question = questionsById.get(item.id);
          if (!question) return null;

          return (
            <ReportQuestionItem
              key={item.id}
              question={question}
              rank={index + 1}
            />
          );
        })}
      </ol>
    </div>
  );
}
