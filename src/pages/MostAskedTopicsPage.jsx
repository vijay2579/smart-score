import { useEffect, useMemo, useRef } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import ReportQuestionList from "../components/report/ReportQuestionList";
import SubjectPaywall from "../components/core/SubjectPaywall";
import LockedSubjectPaywallFooter from "../components/core/LockedSubjectPaywallFooter";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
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
import { KEY_TOPICS_LABEL, ROUTES } from "../routes/paths";
import { questionMatches } from "../utils/questionFilters";
import { isSubjectPreviewLocked, shouldShowLockedSubjectPaywall } from "../utils/subjectAccessDisplay";
import { subjectDisplayName } from "../utils/subjectDisplay";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/StudentDetailPages.scss";

function TopicDetailView({
  topic,
  rank,
  allTopics,
  subject,
  hasAccess,
  isPaidSubject,
  pricing,
  schemeIds,
  facetFilters,
}) {
  const { freeQuestionsPerSection } = usePaywallSettings();
  const {
    data: questions = [],
    isFetching,
    isError,
    refetch,
  } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name, subjectId: subject?.id, schemeIds },
    { skip: !topic?.id || !subject?.id },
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
  const relatedTopics = useMemo(
    () => allTopics.filter((item) => String(item.id) !== String(topic.id)).slice(0, 6),
    [allTopics, topic.id],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [topic.id]);

  return (
    <PageShell>
      <div className="student-back-bar">
        <Link to={ROUTES.mostTopics} className="student-back-btn">
          ← Back to all {KEY_TOPICS_LABEL}
        </Link>
        <span className="student-back-meta">{subjectDisplayName(subject)}</span>
      </div>

      <header className="student-detail-hero">
        <div>
          <p className="student-detail-hero__eyebrow">
            {rank ? `High-yield topic #${rank}` : "High-yield topic"}
          </p>
          <h1 className="student-detail-hero__title">{topic.name}</h1>
          <p className="student-detail-hero__sub">
            Past-paper questions grouped under this topic for {subjectDisplayName(subject)}.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          <span className="student-detail-hero__badge">{topic.totalAppearances} appearances</span>
          <span className="student-detail-hero__badge student-detail-hero__badge--muted">
            {topic.questionCount} distinct {topic.questionCount === 1 ? "question" : "questions"}
          </span>
        </div>
      </header>

      {isFetching ? (
        <div className="pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label="Loading topic questions…" size="lg" />
        </div>
      ) : isError ? (
        <div className={EMPTY_STATE} role="alert">
          Couldn&apos;t load questions for this topic.
          <button
            type="button"
            onClick={refetch}
            className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Try again
          </button>
        </div>
      ) : matchedQuestions.length === 0 ? (
        <div className={EMPTY_STATE}>
          {questions.length === 0
            ? "No questions found for this topic yet."
            : "No questions match the selected filters."}
        </div>
      ) : (
        <>
          <AdSenseSlot placement="top" slotOrder={1} contextKey={`topic-top:${topic.id}`} />

          <div className="report-question-list-page">
            <ReportQuestionList
              questions={visibleQuestions}
              showRank
              schemeIds={schemeIds}
            />
          </div>

          {showPaywall && (
            <SubjectPaywall subject={subject} pricing={pricing} variant="preview" compact className="my-4" />
          )}

          {relatedTopics.length > 0 ? (
            <section className="student-related-strip" aria-label="More high-weightage topics">
              <div className="student-related-strip__head">
                <h2 className="student-related-strip__title">Next high-weightage topics</h2>
                <Link to={ROUTES.mostTopics} className="student-related-strip__all">
                  All topics ({allTopics.length})
                </Link>
              </div>
              <div className="student-related-strip__grid">
                {relatedTopics.map((item) => (
                  <Link
                    key={item.id}
                    to={`${ROUTES.mostTopics}/${encodeURIComponent(item.id)}`}
                    state={{ topic: item }}
                    className="student-related-strip__card"
                  >
                    <span className="student-related-strip__card-title">{item.name}</span>
                    <span className="student-related-strip__card-sub">
                      {item.totalAppearances}× →
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <StudentStudyNextBar mode="subject" />
          <AdSenseSlot placement="bottom" slotOrder={3} contextKey={`topic-bottom:${topic.id}`} />
        </>
      )}
    </PageShell>
  );
}

export default function MostAskedTopicsPage() {
  const { topicId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { subject } = useSelectedSubject();
  const prevSubjectIdRef = useRef(subject?.id ?? null);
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

  const { data: topics = [], isFetching, isError: topicsError, refetch: refetchTopics } = useGetMostAskedTopicsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );
  const { data: bankQuestions = [] } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  // Return to directory cleanly if the student switches subjects while viewing a topic detail page.
  useEffect(() => {
    const currentId = subject?.id ?? null;
    if (prevSubjectIdRef.current && currentId && prevSubjectIdRef.current !== currentId && topicId) {
      navigate(ROUTES.mostTopics, { replace: true });
    }
    prevSubjectIdRef.current = currentId;
  }, [subject?.id, topicId, navigate]);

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

  // Dedicated Topic Detail route: /questions/most-asked-topics/:topicId
  if (topicId) {
    const decodedTopicId = decodeURIComponent(topicId);
    const matchedIndex = visibleTopics.findIndex((item) => String(item.id) === String(decodedTopicId));
    const activeTopic =
      (matchedIndex >= 0 ? visibleTopics[matchedIndex] : null) ||
      topics.find((item) => String(item.id) === String(decodedTopicId)) ||
      (location.state?.topic && String(location.state.topic.id) === String(decodedTopicId)
        ? location.state.topic
        : null);

    if (!subject) {
      return (
        <PageShell>
          <div className={EMPTY_STATE}>Select a subject to see its highest-yield topics.</div>
        </PageShell>
      );
    }

    if (!activeTopic && isFetching) {
      return (
        <PageShell>
          <div className="pred-analysis-page-loading" role="status" aria-live="polite">
            <Loader label="Loading topic…" size="lg" />
          </div>
        </PageShell>
      );
    }

    if (!activeTopic) {
      return (
        <PageShell>
          <div className="student-back-bar">
            <Link to={ROUTES.mostTopics} className="student-back-btn">
              ← Back to all {KEY_TOPICS_LABEL}
            </Link>
          </div>
          <div className={EMPTY_STATE}>
            This topic wasn&apos;t found for {subjectDisplayName(subject)}. Pick a topic from the list.
          </div>
        </PageShell>
      );
    }

    return (
      <TopicDetailView
        topic={activeTopic}
        rank={matchedIndex >= 0 ? matchedIndex + 1 : null}
        allTopics={visibleTopics}
        subject={subject}
        hasAccess={hasAccess}
        isPaidSubject={isPaidSubject}
        pricing={pricing}
        schemeIds={selectedSchemeIds}
        facetFilters={facetFilters}
      />
    );
  }

  // AI Key Topics Directory: /questions/most-asked-topics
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
      adContextKey={`topics-dir:${subject?.id || "none"}`}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={visibleTopics.length > 0}
        />
      }
    >
      <div className="student-directory-header">
        <div>
          <h1 className="student-directory-header__title">
            {KEY_TOPICS_LABEL} · {subjectDisplayName(subject)}
          </h1>
          <p className="student-directory-header__sub">
            Open any topic to study all its past-paper questions ranked by exam frequency.
          </p>
        </div>
        <span className="student-directory-header__count">
          {visibleTopics.length} {visibleTopics.length === 1 ? "topic" : "topics"}
        </span>
      </div>

      <ul className="student-directory-grid" aria-label="Ranked high-yield topics">
        {visibleTopics.map((topic, index) => {
          const showInfeedAfter = index === 5 && visibleTopics.length >= 7;
          return (
            <li key={topic.id} className="contents">
              <Link
                to={`${ROUTES.mostTopics}/${encodeURIComponent(topic.id)}`}
                state={{ topic }}
                className="student-directory-card"
              >
                <div className="student-directory-card__left">
                  <span className="student-directory-card__rank">#{index + 1}</span>
                  <div className="student-directory-card__body">
                    <p className="student-directory-card__title">{topic.name}</p>
                    <div className="student-directory-card__meta">
                      <span className="student-directory-card__pill">
                        {topic.totalAppearances} appearances
                      </span>
                      <span>
                        {topic.questionCount} distinct {topic.questionCount === 1 ? "question" : "questions"}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="student-directory-card__arrow">Open →</span>
              </Link>
              {showInfeedAfter ? (
                <div className="student-directory-grid__ad-row">
                  <AdSenseSlot
                    placement="infeed"
                    slotOrder={2}
                    contextKey={`topics-dir-mid:${subject?.id}`}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </QuestionListPageShell>
  );
}
