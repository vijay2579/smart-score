import { useMemo } from "react";
import ReportQuestionList from "../components/report/ReportQuestionList";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import LockedSubjectPaywallFooter from "../components/core/LockedSubjectPaywallFooter";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { isSubjectPreviewLocked } from "../utils/subjectAccessDisplay";

export default function MostAppearedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const { freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);
  const { selectedSchemeIds } = useQuestionFilterSelections();

  const { data: questions = [], isFetching, isError, refetch } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const workingQuestions = useMemo(
    () => (isLocked ? questions.slice(0, freeQuestionLimit) : questions),
    [isLocked, questions, freeQuestionLimit],
  );
  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);

  return (
    <QuestionListPageShell
      isError={isError}
      onRetry={refetch}
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading questions…"
      noSubjectMessage="Select a subject to see its most repeated questions."
      emptyMessage="No questions found for this subject yet."
      filteredEmptyMessage="No questions match the selected filters."
      hasSourceItems={questions.length > 0}
      hasVisibleItems={filteredQuestions.length > 0}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={filteredQuestions.length > 0 && !accessLoading}
        />
      }
    >
      <div className="report-question-list-page">
        <ReportQuestionList questions={filteredQuestions} schemeIds={selectedSchemeIds} />
      </div>
    </QuestionListPageShell>
  );
}
