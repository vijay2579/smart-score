import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import AppButton from "./AppButton";
import MultiSelectFilter from "./MultiSelectFilter";
import PaperPicker from "./PaperPicker";
import SubjectAccessBadge from "./SubjectAccessBadge";
import SubjectPicker from "./SubjectPicker";
import FilterLockOverlay from "./FilterLockOverlay";
import { useQuestionFilterSelections } from "../../context/QuestionFiltersContext";
import { usePaperArchive } from "../../context/PaperArchiveContext";
import { useAuth } from "../../context/AuthContext";
import useFacetedQuestionFilters from "../../hooks/useFacetedQuestionFilters";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import {
  useGetBookmarksQuery,
  useGetMostAppearedQuestionsQuery,
  useGetSchemesForSubjectQuery,
} from "../../store/contentApi";
import { ROUTES } from "../../routes/paths";
import { normalizeBookmarkQuestion } from "../../utils/bookmarks";
import { normalizeStudentPathname } from "../../utils/filterBarRoutes";
import { useSyllabusSearchAlert } from "../../context/SyllabusSearchAlertContext";
import SubjectMismatchPopover from "../syllabus/SubjectMismatchPopover";
import "../../styles/core/GlobalFilterBar.scss";

function XIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function FilterChip({ label, onRemove }) {
  return (
    <span className="global-filter-bar__chip">
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label} filter`}>
        <XIcon className="h-3 w-3" />
      </button>
    </span>
  );
}

// Sticky subject + question filters shown below the header on every
// analytics page. Filter selections live in QuestionFiltersContext so
// they persist while navigating between Top Questions, Starred questions, etc.
export default function GlobalFilterBar() {
  const { pathname: locationPathname } = useLocation();
  const pathname = normalizeStudentPathname(locationPathname);
  const { user } = useAuth();
  const { branchId, semester, subject, selectionReady } = useSelectedSubject();
  const { freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject } = useSubjectAccess(subject?.id);
  const {
    selectedMarks,
    setSelectedMarks,
    selectedTopics,
    setSelectedTopics,
    selectedTypes,
    setSelectedTypes,
    selectedAppearances,
    setSelectedAppearances,
    selectedSchemeIds,
    setSelectedSchemeIds,
    pageFilterPool,
    clearAll,
  } = useQuestionFilterSelections();
  const { paper, setPaper } = usePaperArchive();
  const prevSubjectId = useRef(subject?.id);
  const subjectAnchorRef = useRef(null);
  const mobileFilterToggleRef = useRef(null);
  const mobileFilterPanelId = useId();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(null);
  const [sessionFocusRequest, setSessionFocusRequest] = useState(0);
  const { subjectMismatchMessage, dismissSubjectMismatch } = useSyllabusSearchAlert();

  const isBookmarksPage = pathname === ROUTES.bookmarks;
  const isPaperArchivePage = pathname === ROUTES.browsePaper;
  const isModelPapersPage = pathname === ROUTES.predicted;
  const isSyllabusSearchPage = pathname === ROUTES.syllabusSearch;
  const isPredictionAnalysisPage = pathname === ROUTES.predictionAnalysis;
  const isTopicsPage = pathname === ROUTES.mostTopics;
  const isKeywordsPage = pathname === ROUTES.mostKeywords;
  const isTopQuestionsPage = pathname === ROUTES.mostAppeared;
  // Facet dropdowns (Marks/Topic/Type/Appearance) need the Top Questions bank.
  const needsMostAppearedForFacets =
    pathname === ROUTES.mostAppeared || isTopicsPage || isKeywordsPage;
  const isSubjectOnlyBar = isModelPapersPage || isPaperArchivePage;
  const isPredictionCompactBar = isPredictionAnalysisPage;
  const isLocked = isPaidSubject && !hasAccess;
  const hasSyllabusSearchResults = pageFilterPool !== null;

  // Scheme filtering re-queries per-scheme appearance counts server-side
  // (see questions.js), so it's only meaningful on pages whose lists are
  // actually ranked/filtered from that data — not Bookmarks or Syllabus
  // Search, whose pools come from elsewhere.
  const supportsSchemeFilter =
    pathname === ROUTES.mostAppeared ||
    pathname === ROUTES.predictionAnalysis ||
    isTopicsPage ||
    isKeywordsPage;

  useEffect(() => {
    if (prevSubjectId.current !== subject?.id) {
      clearAll();
      prevSubjectId.current = subject?.id;
    }
  }, [subject?.id, clearAll]);

  useEffect(() => {
    if (!isPaperArchivePage || !subject?.id || paper || isLocked) return;
    // Focus is an imperative handoff to the paper picker after route entry.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSessionFocusRequest((count) => count + 1);
  }, [isPaperArchivePage, subject?.id, pathname, paper, isLocked]);

  useEffect(() => {
    if (!isPaperArchivePage || !isLocked || !paper) return;
    setPaper(null);
  }, [isPaperArchivePage, isLocked, paper, setPaper]);

  const { data: availableSchemes = [] } = useGetSchemesForSubjectQuery(subject?.id, {
    skip: !subject?.id || !supportsSchemeFilter,
  });
  const schemeOptions = useMemo(
    () => availableSchemes.map((scheme) => ({ value: scheme.id, label: scheme.name })),
    [availableSchemes],
  );
  const schemeLabelById = useMemo(() => new Map(schemeOptions.map((o) => [o.value, o.label])), [schemeOptions]);
  const showSchemeFilter = supportsSchemeFilter && schemeOptions.length > 1;

  const { data: questions = [] } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, schemeIds: selectedSchemeIds },
    {
      // Only Top Questions needs this bank for Marks/Topic/Type facets.
      // Topics/Keywords/etc. must not pull thousands of rows just for the bar.
      skip: !subject?.id || !needsMostAppearedForFacets,
    },
  );

  const { data: bookmarks = [] } = useGetBookmarksQuery(user?.id, {
    skip: !user?.id || !isBookmarksPage,
  });

  const filterPool = useMemo(() => {
    if (isSubjectOnlyBar) return [];

    if (isSyllabusSearchPage) {
      return pageFilterPool ?? [];
    }

    if (isBookmarksPage) {
      if (!subject) return [];
      const pool = bookmarks
        .map((bookmark) => normalizeBookmarkQuestion(bookmark.question))
        .filter((question) => question?.subject_id === subject.id);
      return isLocked ? pool.slice(0, freeQuestionLimit) : pool;
    }

    if (!subject) return [];
    return isLocked ? questions.slice(0, freeQuestionLimit) : questions;
  }, [
    isBookmarksPage,
    isSubjectOnlyBar,
    isSyllabusSearchPage,
    pageFilterPool,
    subject,
    bookmarks,
    questions,
    isLocked,
    freeQuestionLimit,
  ]);

  const { marksOptions, topicOptions, typeOptions, appearanceOptions, chips } =
    useFacetedQuestionFilters(filterPool);

  const schemeChips = useMemo(
    () =>
      selectedSchemeIds.map((id) => ({
        key: `scheme-${id}`,
        label: schemeLabelById.get(id) ?? "Scheme",
        onRemove: () => setSelectedSchemeIds((prev) => prev.filter((v) => v !== id)),
      })),
    [selectedSchemeIds, schemeLabelById, setSelectedSchemeIds],
  );
  const allChips = useMemo(() => [...schemeChips, ...chips], [schemeChips, chips]);
  const activeFilterCount = allChips.length;
  const compactMobileFiltersOpen = mobileFiltersOpen ?? !subject;
  const mobileDisclosureClosed = isTopQuestionsPage && !compactMobileFiltersOpen;
  const subjectCode = subject?.canonical_name?.trim();
  const subjectName = subject?.full_name?.trim() || subjectCode;
  const subjectSummary = subjectName
    ? subjectName
    : "Choose a subject";
  const contextSummary = [
    branchId ? (subject?.branch_name || subject?.branch?.name || "Branch selected") : "Choose a branch",
    semester != null ? `Semester ${semester}` : "Choose a semester",
  ].join(" · ");

  const filtersLocked = isLocked && !isSubjectOnlyBar;
  const showFilters =
    selectionReady && Boolean(subject) && !isSubjectOnlyBar && (!isSyllabusSearchPage || hasSyllabusSearchResults);
  // Prediction Analysis is subject-only; Topics/Keywords use the same facets as Top Questions.
  const showQuestionFacetFilters = showFilters && !isPredictionAnalysisPage;

  function handleMobileDisclosureToggle() {
    const nextOpen = !(mobileFiltersOpen ?? !subject);
    setMobileFiltersOpen(nextOpen);
    if (!nextOpen) {
      window.requestAnimationFrame(() => {
        mobileFilterToggleRef.current?.focus({ preventScroll: true });
      });
    }
  }

  return (
    <section
      className={`global-filter-bar shrink-0${
        isModelPapersPage ? " global-filter-bar--subject-only" : ""
      }${isPaperArchivePage ? " global-filter-bar--paper-archive" : ""}${
        isPredictionCompactBar ? " global-filter-bar--prediction-analysis" : ""
      }${
        isSyllabusSearchPage && !hasSyllabusSearchResults
          ? " global-filter-bar--syllabus-prefill"
          : ""
      }${isTopQuestionsPage ? " global-filter-bar--mobile-disclosure" : ""}${
        mobileDisclosureClosed ? " global-filter-bar--filters-collapsed" : ""
      }`}
      aria-label="Subject and question filters"
      data-selection-ready={selectionReady ? "true" : "false"}
    >
      <div className="global-filter-bar__inner">
        {isTopQuestionsPage && (
          <div className="global-filter-bar__mobile-summary">
            <div className="global-filter-bar__mobile-summary-copy">
              <span className="global-filter-bar__mobile-summary-kicker">Question context</span>
              <strong className="global-filter-bar__mobile-summary-subject" title={subjectSummary}>
                {subjectSummary}
              </strong>
              <span className="global-filter-bar__mobile-summary-context">{contextSummary}</span>
              <span className="global-filter-bar__mobile-summary-count" aria-live="polite">
                {activeFilterCount > 0
                  ? `${activeFilterCount} active filter${activeFilterCount === 1 ? "" : "s"}`
                  : "No facet filters"}
              </span>
            </div>
            <button
              ref={mobileFilterToggleRef}
              type="button"
              className="global-filter-bar__mobile-toggle"
              aria-expanded={compactMobileFiltersOpen}
              aria-controls={mobileFilterPanelId}
              data-testid="mobile-filter-toggle"
              onClick={handleMobileDisclosureToggle}
            >
              <span>{compactMobileFiltersOpen ? "Hide filters" : subject ? "Filters" : "Choose subject"}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d={compactMobileFiltersOpen ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
              </svg>
            </button>
          </div>
        )}

        <div
          id={isTopQuestionsPage ? mobileFilterPanelId : undefined}
          className={`global-filter-bar__disclosure${mobileDisclosureClosed ? " global-filter-bar__disclosure--closed" : ""}`}
          data-testid={isTopQuestionsPage ? "mobile-filter-panel" : undefined}
        >
        <div className="global-filter-bar__row">
          <div
            ref={subjectAnchorRef}
            className={`global-filter-bar__subject${
              isSyllabusSearchPage && subjectMismatchMessage
                ? " global-filter-bar__subject--mismatch-open"
                : ""
            }${isPredictionCompactBar ? " global-filter-bar__subject--prediction" : ""}`}
          >
            {isPredictionCompactBar ? (
              <SubjectPicker bar className="w-full" />
            ) : (
              <>
                <SubjectPicker bar className="w-full" />
                {isSyllabusSearchPage && subjectMismatchMessage && (
                  <SubjectMismatchPopover
                    anchorRef={subjectAnchorRef}
                    message={subjectMismatchMessage}
                    onDismiss={dismissSubjectMismatch}
                  />
                )}
              </>
            )}
          </div>

          {isPaperArchivePage && (
            <div className="global-filter-bar__paper-slot">
              <div
                className={`global-filter-bar__picker-card${
                  isLocked && subject ? " global-filter-bar__picker-card--locked" : ""
                }`}
              >
                <span className="global-filter-bar__picker-label">Session</span>
                <PaperPicker
                  bar
                  subjectId={subject?.id}
                  paper={paper}
                  onChange={setPaper}
                  locked={isLocked && Boolean(subject)}
                  className="w-full"
                  focusRequest={sessionFocusRequest}
                  menuClassName="searchable-select__menu--sessions"
                />
              </div>
            </div>
          )}

          {!isSubjectOnlyBar && !isPredictionCompactBar && showFilters && (
            <div className="global-filter-bar__filters-col">
            <div
              className={`global-filter-bar__filters-wrap${
                filtersLocked && showFilters ? " global-filter-bar__filters-wrap--locked" : ""
              }`}
            >
            <div className="global-filter-bar__filters">
              {showFilters && (
                <>
                  {showSchemeFilter && (
                    <div className="global-filter-bar__filter-item">
                      <MultiSelectFilter
                        label="Scheme"
                        accent="scheme"
                        options={schemeOptions}
                        selected={selectedSchemeIds}
                        onChange={setSelectedSchemeIds}
                        disabled={filtersLocked}
                        fill
                      />
                    </div>
                  )}
                  {showQuestionFacetFilters && (
                    <>
                  <div className="global-filter-bar__filter-item">
                    <MultiSelectFilter
                      label="Marks"
                      accent="marks"
                      options={marksOptions}
                      selected={selectedMarks}
                      onChange={setSelectedMarks}
                      disabled={filtersLocked}
                      fill
                    />
                  </div>
                  <div className="global-filter-bar__filter-item">
                    <MultiSelectFilter
                      label="Topic"
                      accent="topic"
                      options={topicOptions}
                      selected={selectedTopics}
                      onChange={setSelectedTopics}
                      disabled={filtersLocked}
                      fill
                    />
                  </div>
                  <div className="global-filter-bar__filter-item">
                    <MultiSelectFilter
                      label="Type"
                      accent="type"
                      options={typeOptions}
                      selected={selectedTypes}
                      onChange={setSelectedTypes}
                      disabled={filtersLocked}
                      fill
                    />
                  </div>
                  <div className="global-filter-bar__filter-item">
                    <MultiSelectFilter
                      label="Appearance"
                      accent="appearance"
                      options={appearanceOptions}
                      selected={selectedAppearances}
                      onChange={setSelectedAppearances}
                      disabled={filtersLocked}
                      fill
                    />
                  </div>
                    </>
                  )}
                </>
              )}
            </div>

            {filtersLocked && showFilters && <FilterLockOverlay />}
            </div>
          </div>
          )}
        </div>

        {subject && isPaidSubject && hasAccess && (
          <div className="global-filter-bar__meta">
            <SubjectAccessBadge subjectId={subject.id} />
          </div>
        )}

        {showFilters && allChips.length > 0 && (
          <div className="global-filter-bar__chips">
            {allChips.map((chip) => (
              <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
            ))}
            <AppButton type="button" variant="secondary" size="xs" className="global-filter-bar__clear" onClick={clearAll}>
              Clear all
            </AppButton>
            </div>
          )}
        {isTopQuestionsPage && (
          <button
            type="button"
            className="global-filter-bar__collapse-action"
            aria-controls={mobileFilterPanelId}
            onClick={handleMobileDisclosureToggle}
          >
            Back to questions
          </button>
        )}
        </div>
      </div>
    </section>
  );
}
