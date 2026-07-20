import { forwardRef, useMemo, useRef } from "react";
import { Virtuoso } from "react-virtuoso";
import useNearestScrollParent from "../../hooks/useNearestScrollParent";
import useQuestionSolutions from "../../hooks/useQuestionSolutions";
import { buildStudyAnswerGuide } from "../../utils/studyAnswerGuide";
import ReportQuestionItem from "../core/ReportQuestionItem";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";

const VirtualMatchedList = forwardRef(function VirtualMatchedList({ className, style, children, ...props }, ref) {
  return (
    <div
      ref={ref}
      role="list"
      style={style}
      className={`qs-report__matched-list report-question-list qs-report__matched-list--virtualized${className ? ` ${className}` : ""}`}
      {...props}
    >
      {children}
    </div>
  );
});

const virtuosoComponents = {
  List: VirtualMatchedList,
};

const NO_SOLUTION_QUESTIONS = [];

export default function ReportQuestionList({
  questions = [],
  priorityTiers = null,
  aiPrioritiesById = {},
  showRank = true,
  hideAppearances = false,
  className = "",
  schemeIds,
}) {
  const solutionsById = useQuestionSolutions(priorityTiers ? questions : NO_SOLUTION_QUESTIONS);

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

  const rootRef = useRef(null);
  const scrollParent = useNearestScrollParent(rootRef);

  if (orderedQuestions.length === 0) return null;

  return (
    <div ref={rootRef} className={`qs-report qs-report--question-list${className ? ` ${className}` : ""}`}>
      {scrollParent ? (
        <Virtuoso
          customScrollParent={scrollParent}
          data={orderedQuestions}
          computeItemKey={(_, question) => question.id}
          components={virtuosoComponents}
          increaseViewportBy={{ top: 400, bottom: 800 }}
          itemContent={(index, question) => {
          const tier = tierById.get(question.id);
          const howToAnswer = buildStudyAnswerGuide({
            question,
            aiReason: aiPrioritiesById[question.id]?.reason,
            solutionText: solutionsById[question.id],
          });

          return (
            <div className="qs-report__matched-item-wrap">
              <div
                role="listitem"
                id={question.id ? `question-${question.id}` : undefined}
                className="qs-report__matched-item"
              >
                <ReportQuestionItem
                  omitListWrapper
                  question={question}
                  rank={showRank ? index + 1 : null}
                  tier={tier}
                  studyMinutes={studyMinutesById.get(question.id) ?? null}
                  howToAnswer={howToAnswer}
                  schemeIds={schemeIds}
                  hideAppearances={hideAppearances}
                />
              </div>
            </div>
          );
        }}
        />
      ) : null}
    </div>
  );
}
