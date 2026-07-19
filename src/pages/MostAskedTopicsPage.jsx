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
import { useGetMostAskedTopicsQuery, useGetQuestionsByTopicQuery } from "../store/contentApi";
import { isSubjectPreviewLocked, shouldShowLockedSubjectPaywall } from "../utils/subjectAccessDisplay";
import { EMPTY_STATE } from "../styles/ui";

function TopicRow({
  topic,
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
  const { data: questions = [], isFetching } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name, subjectId: subject?.id, schemeIds },
    { skip: !isOpen },
  );

  const visibleQuestions = hasAccess ? questions : questions.slice(0, freeQuestionsPerSection);
  const showPaywall = shouldShowLockedSubjectPaywall(isPaidSubject && !hasAccess, questions.length > 0);

  return (
    <AccordionRow
      rank={rank}
      title={topic.name}
      badgeText={`${topic.totalAppearances} appearances`}
      subtitle={`${topic.questionCount} distinct questions`}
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
          <div className={EMPTY_STATE}>No questions found for this topic yet.</div>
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

export default function MostAskedTopicsPage() {
  const { subject } = useSelectedSubject();
  const { freeTopicsCount } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const { selectedSchemeIds } = useQuestionFilterSelections();
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [expansion, setExpansion] = useState({ subjectId: null, topicId: null });
  const { data: topics = [], isFetching } = useGetMostAskedTopicsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  const visibleTopics = isLocked ? topics.slice(0, freeTopicsCount) : topics;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading topics…"
      noSubjectMessage="Select a subject to see its highest-yield topics."
      emptyMessage="No topics found for this subject yet."
      hasSourceItems={topics.length > 0}
      hasVisibleItems={visibleTopics.length > 0}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={visibleTopics.length > 0}
        />
      }
    >
      <div className="accordion-list">
        {visibleTopics.map((topic, index) => (
          <TopicRow
            key={topic.id}
            topic={topic}
            rank={index + 1}
            isOpen={expansion.subjectId === subject?.id && expansion.topicId === topic.id}
            onToggle={() =>
              setExpansion((current) =>
                current.subjectId === subject?.id && current.topicId === topic.id
                  ? { subjectId: subject?.id ?? null, topicId: null }
                  : { subjectId: subject?.id ?? null, topicId: topic.id },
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
