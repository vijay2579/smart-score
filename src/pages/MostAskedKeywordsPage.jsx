import { useState } from "react";
import AccordionRow from "../components/core/AccordionRow";
import Loader from "../components/core/Loader";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import ReportQuestionList from "../components/report/ReportQuestionList";
import SubjectPaywall from "../components/core/SubjectPaywall";
import LockedSubjectPaywallFooter from "../components/core/LockedSubjectPaywallFooter";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAskedKeywordsQuery, useGetQuestionsByKeywordQuery } from "../store/contentApi";
import { isSubjectPreviewLocked, shouldShowLockedSubjectPaywall } from "../utils/subjectAccessDisplay";
import { EMPTY_STATE } from "../styles/ui";

function KeywordRow({
  subjectId,
  keyword,
  rank,
  isOpen,
  onToggle,
  subject,
  hasAccess,
  isPaidSubject,
  pricing,
  schemeIds,
}) {
  const { freeQuestionsPerSection } = usePaywallSettings();
  const { data: questions = [], isFetching } = useGetQuestionsByKeywordQuery(
    { subjectId, keyword: keyword.keyword, schemeIds },
    { skip: !isOpen },
  );

  const visibleQuestions = hasAccess ? questions : questions.slice(0, freeQuestionsPerSection);
  const showPaywall = shouldShowLockedSubjectPaywall(isPaidSubject && !hasAccess, questions.length > 0);

  return (
    <AccordionRow
      rank={rank}
      title={keyword.keyword}
      badgeText={`${keyword.totalAppearances} appearances`}
      subtitle={`${keyword.questionCount} distinct questions`}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {isFetching && (
        <div className="accordion-row__state">
          <Loader label="Loading questions…" />
        </div>
      )}
      {!isFetching && questions.length === 0 && (
        <div className="accordion-row__state">
          <div className={EMPTY_STATE}>No questions found for this keyword.</div>
        </div>
      )}
      {!isFetching && visibleQuestions.length > 0 && (
        <div className="report-question-list-page">
          <ReportQuestionList questions={visibleQuestions} showRank={false} schemeIds={schemeIds} />
        </div>
      )}
      {showPaywall && (
        <SubjectPaywall subject={subject} pricing={pricing} variant="preview" compact className="my-3" />
      )}
    </AccordionRow>
  );
}

export default function MostAskedKeywordsPage() {
  const { subject } = useSelectedSubject();
  const { freeKeywordsCount } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const { selectedSchemeIds } = useQuestionFilterSelections();
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [expansion, setExpansion] = useState({ subjectId: null, keyword: null });
  const { data: keywords = [], isFetching } = useGetMostAskedKeywordsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  const visibleKeywords = isLocked ? keywords.slice(0, freeKeywordsCount) : keywords;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading keywords…"
      noSubjectMessage="Select a subject to see its most recurring keywords."
      emptyMessage="No keywords recorded for this subject yet."
      hasSourceItems={keywords.length > 0}
      hasVisibleItems={visibleKeywords.length > 0}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={visibleKeywords.length > 0}
        />
      }
    >
      <div className="accordion-list">
        {visibleKeywords.map((keyword, index) => (
          <KeywordRow
            key={keyword.keyword}
            subjectId={subject.id}
            keyword={keyword}
            rank={index + 1}
            isOpen={expansion.subjectId === subject?.id && expansion.keyword === keyword.keyword}
            onToggle={() =>
              setExpansion((current) =>
                current.subjectId === subject?.id && current.keyword === keyword.keyword
                  ? { subjectId: subject?.id ?? null, keyword: null }
                  : { subjectId: subject?.id ?? null, keyword: keyword.keyword },
              )
            }
            subject={subject}
            hasAccess={hasAccess}
            isPaidSubject={isPaidSubject}
            pricing={pricing}
            schemeIds={selectedSchemeIds}
          />
        ))}
      </div>
    </QuestionListPageShell>
  );
}
