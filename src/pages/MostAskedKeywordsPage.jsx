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
  useGetMostAskedKeywordsQuery,
  useGetQuestionsByKeywordQuery,
} from "../store/contentApi";
import { KEYWORD_TRENDS_LABEL, ROUTES } from "../routes/paths";
import { questionMatches } from "../utils/questionFilters";
import { isSubjectPreviewLocked, shouldShowLockedSubjectPaywall } from "../utils/subjectAccessDisplay";
import { subjectDisplayName } from "../utils/subjectDisplay";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/StudentDetailPages.scss";

function normalizeKeyword(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function KeywordDetailView({
  keywordItem,
  rank,
  allKeywords,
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
  } = useGetQuestionsByKeywordQuery(
    { subjectId: subject?.id, keyword: keywordItem.keyword, schemeIds },
    { skip: !subject?.id || !keywordItem?.keyword },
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
  const relatedKeywords = useMemo(
    () =>
      allKeywords
        .filter((item) => normalizeKeyword(item.keyword) !== normalizeKeyword(keywordItem.keyword))
        .slice(0, 6),
    [allKeywords, keywordItem.keyword],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [keywordItem.keyword]);

  return (
    <PageShell>
      <div className="student-back-bar">
        <Link to={ROUTES.mostKeywords} className="student-back-btn">
          ← Back to all {KEYWORD_TRENDS_LABEL}
        </Link>
        <span className="student-back-meta">{subjectDisplayName(subject)}</span>
      </div>

      <header className="student-detail-hero">
        <div>
          <p className="student-detail-hero__eyebrow">
            {rank ? `Recurring keyword #${rank}` : "Recurring keyword"}
          </p>
          <h1 className="student-detail-hero__title">{keywordItem.keyword}</h1>
          <p className="student-detail-hero__sub">
            All past-paper questions containing this exam concept in {subjectDisplayName(subject)}.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          {keywordItem.totalAppearances != null ? (
            <span className="student-detail-hero__badge">
              {keywordItem.totalAppearances} appearances
            </span>
          ) : null}
          {keywordItem.questionCount != null ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {keywordItem.questionCount} distinct {keywordItem.questionCount === 1 ? "question" : "questions"}
            </span>
          ) : null}
        </div>
      </header>

      {isFetching ? (
        <div className="pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label="Loading keyword questions…" size="lg" />
        </div>
      ) : isError ? (
        <div className={EMPTY_STATE} role="alert">
          Couldn&apos;t load questions for this keyword.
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
            ? "No questions found for this keyword."
            : "No questions match the selected filters."}
        </div>
      ) : (
        <>
          <AdSenseSlot placement="top" slotOrder={1} contextKey={`kw-top:${keywordItem.keyword}`} />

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

          {relatedKeywords.length > 0 ? (
            <section className="student-related-strip" aria-label="More recurring keywords">
              <div className="student-related-strip__head">
                <h2 className="student-related-strip__title">More recurring keywords</h2>
                <Link to={ROUTES.mostKeywords} className="student-related-strip__all">
                  All keywords ({allKeywords.length})
                </Link>
              </div>
              <div className="student-related-strip__grid">
                {relatedKeywords.map((item) => (
                  <Link
                    key={item.keyword}
                    to={`${ROUTES.mostKeywords}/${encodeURIComponent(item.keyword)}`}
                    state={{ keywordItem: item }}
                    className="student-related-strip__card"
                  >
                    <span className="student-related-strip__card-title">{item.keyword}</span>
                    <span className="student-related-strip__card-sub">
                      {item.totalAppearances}× →
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <StudentStudyNextBar mode="subject" />
          <AdSenseSlot placement="bottom" slotOrder={3} contextKey={`kw-bottom:${keywordItem.keyword}`} />
        </>
      )}
    </PageShell>
  );
}

export default function MostAskedKeywordsPage() {
  const { keyword: keywordParam } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { subject } = useSelectedSubject();
  const prevSubjectIdRef = useRef(subject?.id ?? null);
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

  const { data: keywords = [], isFetching, isError: keywordsError, refetch: refetchKeywords } = useGetMostAskedKeywordsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );
  const { data: bankQuestions = [] } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    { skip: !subject?.id },
  );

  // Return to directory cleanly if the student switches subjects while viewing a keyword detail page.
  useEffect(() => {
    const currentId = subject?.id ?? null;
    if (prevSubjectIdRef.current && currentId && prevSubjectIdRef.current !== currentId && keywordParam) {
      navigate(ROUTES.mostKeywords, { replace: true });
    }
    prevSubjectIdRef.current = currentId;
  }, [subject?.id, keywordParam, navigate]);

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

  // Dedicated Keyword Detail route: /questions/most-asked-keywords/:keyword
  if (keywordParam) {
    const decodedKeyword = decodeURIComponent(keywordParam);
    const targetNorm = normalizeKeyword(decodedKeyword);
    const matchedIndex = visibleKeywords.findIndex(
      (item) => normalizeKeyword(item.keyword) === targetNorm,
    );
    const activeKeyword =
      (matchedIndex >= 0 ? visibleKeywords[matchedIndex] : null) ||
      keywords.find((item) => normalizeKeyword(item.keyword) === targetNorm) ||
      (location.state?.keywordItem && normalizeKeyword(location.state.keywordItem.keyword) === targetNorm
        ? location.state.keywordItem
        : { keyword: decodedKeyword, totalAppearances: null, questionCount: null });

    if (!subject) {
      return (
        <PageShell>
          <div className={EMPTY_STATE}>Select a subject to see its most recurring keywords.</div>
        </PageShell>
      );
    }

    return (
      <KeywordDetailView
        keywordItem={activeKeyword}
        rank={matchedIndex >= 0 ? matchedIndex + 1 : null}
        allKeywords={visibleKeywords}
        subject={subject}
        hasAccess={hasAccess}
        isPaidSubject={isPaidSubject}
        pricing={pricing}
        schemeIds={selectedSchemeIds}
        facetFilters={facetFilters}
      />
    );
  }

  // AI Keyword Trends Directory: /questions/most-asked-keywords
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
      adContextKey={`kw-dir:${subject?.id || "none"}`}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={visibleKeywords.length > 0}
        />
      }
    >
      <div className="student-directory-header">
        <div>
          <h1 className="student-directory-header__title">
            {KEYWORD_TRENDS_LABEL} · {subjectDisplayName(subject)}
          </h1>
          <p className="student-directory-header__sub">
            Open any keyword to practice every past-paper question testing that concept.
          </p>
        </div>
        <span className="student-directory-header__count">
          {visibleKeywords.length} {visibleKeywords.length === 1 ? "keyword" : "keywords"}
        </span>
      </div>

      <ul className="student-directory-grid" aria-label="Ranked recurring keywords">
        {visibleKeywords.map((keywordItem, index) => {
          const showInfeedAfter = index === 5 && visibleKeywords.length >= 7;
          return (
            <li key={keywordItem.keyword} className="contents">
              <Link
                to={`${ROUTES.mostKeywords}/${encodeURIComponent(keywordItem.keyword)}`}
                state={{ keywordItem }}
                className="student-directory-card"
              >
                <div className="student-directory-card__left">
                  <span className="student-directory-card__rank">#{index + 1}</span>
                  <div className="student-directory-card__body">
                    <p className="student-directory-card__title">{keywordItem.keyword}</p>
                    <div className="student-directory-card__meta">
                      <span className="student-directory-card__pill">
                        {keywordItem.totalAppearances} appearances
                      </span>
                      <span>
                        {keywordItem.questionCount} distinct {keywordItem.questionCount === 1 ? "question" : "questions"}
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
                    contextKey={`kw-dir-mid:${subject?.id}`}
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
