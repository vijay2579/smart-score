import { useMemo, useState } from "react";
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
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import {
  useGetMostAppearedQuestionsQuery,
  useGetMostAskedTopicsQuery,
  useGetQuestionsByTopicQuery,
} from "../store/contentApi";
import { questionMatches } from "../utils/questionFilters";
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
  facetFilters,
}) {
  const { freeQuestionsPerSection } = usePaywallSettings();
  const { data: questions = [], isFetching } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name, subjectId: subject?.id, schemeIds },
    { skip: !isOpen },
  );

  const matchedQuestions = useMemo(
    () => questions.filter((question) => questionMatches(question, facetFilters)),
    [questions, facetFilters],
  );
  const visibleQuestions = hasAccess
    ? matchedQuestions
    : matchedQuestions.slice(0, freeQuestionsPerSection);
  const showPaywall = shouldShowLockedSubjectPaywall(
    isPaidSubject && !hasAccess,
    matchedQuestions.length > 0,
  );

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
      {!isFetching && matchedQuestions.length === 0 && (
        <div className="accordion-row__state">
          <div className={EMPTY_STATE}>
            {questions.length === 0
              ? "No questions found for this topic yet."
              : "No questions match the selected filters."}
          </div>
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
  const { freeTopicsCount, freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const {
    selectedSchemeIds,
    selectedMarks,
    selectedTopics,
    selectedTypes,
    selectedAppearances,
  } = useQuestionFilterSelections();
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [expansion, setExpansion] = useState({ subjectId: null, topicId: null });
  const { data: topics = [], isFetching, isError: topicsError, refetch: refetchTopics } = useGetMostAskedTopicsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );
  const { data: bankQuestions = [] } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );
  const facetPool = isLocked ? bankQuestions.slice(0, freeQuestionLimit) : bankQuestions;
  const { filteredQuestions } = useFacetedQuestionFilters(facetPool);
  const facetFilters = useMemo(
    () => ({
      marks: selectedMarks,
      topics: selectedTopics,
      types: selectedTypes,
      appearances: selectedAppearances,
    }),
    [selectedMarks, selectedTopics, selectedTypes, selectedAppearances],
  );
  const hasFacetFilters =
    selectedMarks.length > 0 ||
    selectedTopics.length > 0 ||
    selectedTypes.length > 0 ||
    selectedAppearances.length > 0;

  const matchingTopicNames = useMemo(() => {
    if (!hasFacetFilters) return null;
    return new Set(filteredQuestions.map((question) => question.topic_name).filter(Boolean));
  }, [hasFacetFilters, filteredQuestions]);

  const filteredTopics = useMemo(() => {
    if (!matchingTopicNames) return topics;
    return topics.filter((topic) => matchingTopicNames.has(topic.name));
  }, [topics, matchingTopicNames]);

  const visibleTopics = isLocked ? filteredTopics.slice(0, freeTopicsCount) : filteredTopics;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      isError={topicsError}
      onRetry={refetchTopics}
      loadingLabel="Loading topics…"
      noSubjectMessage="Select a subject to see its highest-yield topics."
      emptyMessage={
        hasFacetFilters && topics.length > 0
          ? "No topics match the selected filters."
          : "No topics found for this subject yet."
      }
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
            facetFilters={facetFilters}
          />
        ))}
      </div>
    </QuestionListPageShell>
  );
}
