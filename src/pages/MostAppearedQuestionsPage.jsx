import { useMemo } from "react";
import ReportQuestionList from "../components/report/ReportQuestionList";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";

export default function MostAppearedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);
  const { selectedSchemeIds } = useQuestionFilterSelections();

  const { data: questions = [], isFetching } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  const isLocked = isPaidSubject && !hasAccess;
  const workingQuestions = useMemo(
    () => (isLocked ? questions.slice(0, freeQuestionLimit) : questions),
    [isLocked, questions, freeQuestionLimit],
  );
  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);
  const showPaywall = isLocked && questions.length > freeQuestionLimit;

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
      <div className="report-question-list-page">
        <ReportQuestionList questions={filteredQuestions} schemeIds={selectedSchemeIds} />
      </div>
    </QuestionListPageShell>
  );
}
