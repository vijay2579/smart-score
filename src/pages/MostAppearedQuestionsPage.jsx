import { useMemo } from "react";
import QuestionCard from "../components/core/QuestionCard";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { FREE_QUESTION_LIMIT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { CONTENT_CARD_QUESTIONS } from "../styles/ui";

export default function MostAppearedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { hasAccess, isPaidSubject, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);

  const { data: questions = [], isFetching } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );

  const isLocked = isPaidSubject && !hasAccess;
  const workingQuestions = useMemo(
    () => (isLocked ? questions.slice(0, FREE_QUESTION_LIMIT) : questions),
    [isLocked, questions],
  );
  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);
  const showPaywall = isLocked && questions.length > FREE_QUESTION_LIMIT;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading questions…"
      noSubjectMessage="Select a subject to see its most repeated questions."
      emptyMessage="No questions found for this subject yet."
      filteredEmptyMessage="No questions match the selected filters."
      hasSourceItems={questions.length > 0}
      hasVisibleItems={filteredQuestions.length > 0}
      footer={showPaywall && !accessLoading ? <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" /> : null}
    >
      <div className={`${CONTENT_CARD_QUESTIONS} question-list`}>
        {filteredQuestions.map((question, index) => (
          <QuestionCard key={question.id} question={question} rank={index + 1} />
        ))}
      </div>
    </QuestionListPageShell>
  );
}
