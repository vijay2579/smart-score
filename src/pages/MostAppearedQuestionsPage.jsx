import { useMemo } from "react";
import PageShell from "../components/core/PageShell";
import Loader from "../components/core/Loader";
import QuestionCard from "../components/core/QuestionCard";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { FREE_QUESTION_LIMIT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { CONTENT_CARD_QUESTIONS, EMPTY_STATE } from "../styles/ui";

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
    <PageShell>
      {!subject && (
        <div className={EMPTY_STATE}>Select a subject to see its most repeated questions.</div>
      )}
      {subject && isFetching && (
        <div className={`${EMPTY_STATE} flex items-center justify-center`}>
          <Loader label="Loading questions…" />
        </div>
      )}
      {subject && !isFetching && questions.length > 0 && filteredQuestions.length === 0 && (
        <div className={EMPTY_STATE}>No questions match the selected filters.</div>
      )}
      {subject && !isFetching && questions.length === 0 && (
        <div className={EMPTY_STATE}>No questions found for this subject yet.</div>
      )}
      {subject && !isFetching && filteredQuestions.length > 0 && (
        <div className={`${CONTENT_CARD_QUESTIONS} question-list`}>
          {filteredQuestions.map((question, index) => (
            <QuestionCard key={question.id} question={question} rank={index + 1} />
          ))}
        </div>
      )}
      {showPaywall && !accessLoading && <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" />}
    </PageShell>
  );
}
