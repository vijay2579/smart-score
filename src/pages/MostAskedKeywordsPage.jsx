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
  useGetMostAskedKeywordsQuery,
  useGetQuestionsByKeywordQuery,
} from "../store/contentApi";
import { questionMatches } from "../utils/questionFilters";
import { isSubjectPreviewLocked, shouldShowLockedSubjectPaywall } from "../utils/subjectAccessDisplay";
import { EMPTY_STATE } from "../styles/ui";

function normalizeKeyword(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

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
  facetFilters,
}) {
  const { freeQuestionsPerSection } = usePaywallSettings();
  const { data: questions = [], isFetching } = useGetQuestionsByKeywordQuery(
    { subjectId, keyword: keyword.keyword, schemeIds },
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
      {!isFetching && matchedQuestions.length === 0 && (
        <div className="accordion-row__state">
          <div className={EMPTY_STATE}>
            {questions.length === 0
              ? "No questions found for this keyword."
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

export default function MostAskedKeywordsPage() {
  const { subject } = useSelectedSubject();
  const { freeKeywordsCount, freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const {
    selectedSchemeIds,
    selectedMarks,
    selectedTopics,
    selectedTypes,
    selectedAppearances,
  } = useQuestionFilterSelections();
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [expansion, setExpansion] = useState({ subjectId: null, keyword: null });
  const { data: keywords = [], isFetching, isError: keywordsError, refetch: refetchKeywords } = useGetMostAskedKeywordsQuery(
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

  const matchingKeywords = useMemo(() => {
    if (!hasFacetFilters) return null;
    const set = new Set();
    for (const question of filteredQuestions) {
      const list = Array.isArray(question.keywords) ? question.keywords : [];
      for (const keyword of list) {
        const normalized = normalizeKeyword(keyword);
        if (normalized) set.add(normalized);
      }
    }
    return set;
  }, [hasFacetFilters, filteredQuestions]);

  const filteredKeywords = useMemo(() => {
    if (!matchingKeywords) return keywords;
    return keywords.filter((item) => matchingKeywords.has(normalizeKeyword(item.keyword)));
  }, [keywords, matchingKeywords]);

  const visibleKeywords = isLocked ? filteredKeywords.slice(0, freeKeywordsCount) : filteredKeywords;

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      isError={keywordsError}
      onRetry={refetchKeywords}
      loadingLabel="Loading keywords…"
      noSubjectMessage="Select a subject to see its most recurring keywords."
      emptyMessage={
        hasFacetFilters && keywords.length > 0
          ? "No keywords match the selected filters."
          : "No keywords recorded for this subject yet."
      }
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
            facetFilters={facetFilters}
          />
        ))}
      </div>
    </QuestionListPageShell>
  );
}
