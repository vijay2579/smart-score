import { useState } from "react";
import AccordionRow from "../components/core/AccordionRow";
import Loader from "../components/core/Loader";
import QuestionCard from "../components/core/QuestionCard";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAskedTopicsQuery, useGetQuestionsByTopicQuery } from "../store/contentApi";
import { CONTENT_CARD, EMPTY_STATE } from "../styles/ui";

function TopicRow({ topic, rank, maxAppearances, isOpen, onToggle, subject, hasAccess, isPaidSubject, pricing }) {
  const { freeQuestionsPerSection } = usePaywallSettings();
  const { data: questions = [], isFetching } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name },
    { skip: !isOpen },
  );

  const visibleQuestions = hasAccess ? questions : questions.slice(0, freeQuestionsPerSection);
  const showPaywall = isPaidSubject && !hasAccess && questions.length > freeQuestionsPerSection;

  return (
    <AccordionRow
      rank={rank}
      title={topic.name}
      badgeText={`${topic.totalAppearances} appearances`}
      progressRatio={topic.totalAppearances / maxAppearances}
      subtitle={`${topic.questionCount} distinct questions`}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {isFetching && <Loader label="Loading questions…" className="py-3" />}
      {!isFetching && questions.length === 0 && (
        <div className={EMPTY_STATE}>No questions found for this topic yet.</div>
      )}
      {!isFetching &&
        questions.length > 0 &&
        visibleQuestions.map((question, index) => (
          <QuestionCard key={question.id} question={question} rank={index + 1} />
        ))}
      {showPaywall && <SubjectPaywall subject={subject} pricing={pricing} className="my-3" />}
    </AccordionRow>
  );
}

export default function MostAskedTopicsPage() {
  const { subject } = useSelectedSubject();
  const { freeTopicsCount } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const isLocked = isPaidSubject && !hasAccess;
  const [expansion, setExpansion] = useState({ subjectId: null, topicId: null });
  const { data: topics = [], isFetching } = useGetMostAskedTopicsQuery(subject?.id, {
    skip: !subject?.id,
  });

  const maxAppearances = topics[0]?.totalAppearances || 1;
  const visibleTopics = isLocked ? topics.slice(0, freeTopicsCount) : topics;
  const showListPaywall = isLocked && topics.length > freeTopicsCount;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading topics…"
      noSubjectMessage="Select a subject to see its highest-yield topics."
      emptyMessage="No topics found for this subject yet."
      hasSourceItems={topics.length > 0}
      hasVisibleItems={visibleTopics.length > 0}
      footer={showListPaywall ? <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" /> : null}
    >
      <div className={CONTENT_CARD}>
        {visibleTopics.map((topic, index) => (
          <TopicRow
            key={topic.id}
            topic={topic}
            rank={index + 1}
            maxAppearances={maxAppearances}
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
          />
        ))}
      </div>
    </QuestionListPageShell>
  );
}
