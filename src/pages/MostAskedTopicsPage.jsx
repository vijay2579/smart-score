import { useState } from "react";
import AccordionRow from "../components/core/AccordionRow";
import Loader from "../components/core/Loader";
import QuestionCard from "../components/core/QuestionCard";
import SubjectAccessBadge from "../components/core/SubjectAccessBadge";
import SubjectPaywall from "../components/core/SubjectPaywall";
import SubjectPicker from "../components/core/SubjectPicker";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { FREE_QUESTIONS_PER_SECTION, FREE_TOPICS_COUNT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAskedTopicsQuery, useGetQuestionsByTopicQuery } from "../store/contentApi";
import { EMPTY_STATE } from "../styles/ui";

// Tighter horizontal padding than the shared PAGE_CONTAINER/CARD —
// applied at every breakpoint (not just mobile), since the rank
// badges/progress bars/question cards here all benefit from the
// extra width regardless of screen size.
const PAGE_CONTAINER_TIGHT = "mx-auto max-w-5xl px-3 py-6 lg:px-4 lg:py-8";
const CARD_TIGHT = "rounded-2xl border border-slate-200 bg-white px-3 py-5 shadow-sm";

// One accordion row: the header (topic, appearances, distinct question
// count) is always visible; expanding it loads and shows every
// question under that topic, rendered with the exact same
// `QuestionCard` used on Most Appeared Questions.
function TopicRow({ topic, rank, maxAppearances, isOpen, onToggle, subject, hasAccess, isPaidSubject, pricing }) {
  const { data: questions = [], isFetching } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name },
    { skip: !isOpen },
  );

  const visibleQuestions = hasAccess ? questions : questions.slice(0, FREE_QUESTIONS_PER_SECTION);
  const showPaywall = isPaidSubject && !hasAccess && questions.length > FREE_QUESTIONS_PER_SECTION;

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
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const isLocked = isPaidSubject && !hasAccess;
  const [expandedTopicId, setExpandedTopicId] = useState(null);
  const { data: topics = [], isFetching } = useGetMostAskedTopicsQuery(subject?.id, {
    skip: !subject?.id,
  });

  const maxAppearances = topics[0]?.totalAppearances || 1;
  // The accordion itself only ever lists the top FREE_TOPICS_COUNT
  // topics for a locked subject — the rest aren't rendered at all,
  // rather than being shown-but-locked, so there's nothing beyond
  // rank 3 to reveal even indirectly (row title, appearance count, etc).
  const visibleTopics = isLocked ? topics.slice(0, FREE_TOPICS_COUNT) : topics;
  const showListPaywall = isLocked && topics.length > FREE_TOPICS_COUNT;

  return (
    <div className={PAGE_CONTAINER_TIGHT}>
      <SubjectPicker onChange={() => setExpandedTopicId(null)} />
      {subject && (
        <div className="mt-2">
          <SubjectAccessBadge subjectId={subject.id} />
        </div>
      )}

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Select a subject to see its highest-yield topics.</div>}
        {subject && isFetching && (
          <div className={`${EMPTY_STATE} flex items-center justify-center`}>
            <Loader label="Loading topics…" />
          </div>
        )}
        {subject && !isFetching && topics.length === 0 && (
          <div className={EMPTY_STATE}>No topics found for this subject yet.</div>
        )}
        {subject && !isFetching && topics.length > 0 && (
          <div className={CARD_TIGHT}>
            {visibleTopics.map((topic, index) => (
              <TopicRow
                key={topic.id}
                topic={topic}
                rank={index + 1}
                maxAppearances={maxAppearances}
                isOpen={expandedTopicId === topic.id}
                onToggle={() => setExpandedTopicId((current) => (current === topic.id ? null : topic.id))}
                subject={subject}
                hasAccess={hasAccess}
                isPaidSubject={isPaidSubject}
                pricing={pricing}
              />
            ))}
          </div>
        )}
        {showListPaywall && <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" />}
      </div>
    </div>
  );
}
