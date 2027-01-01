import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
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
import "../styles/component/StudentDetailPages.scss";

const QUESTIONS_PER_PAGE = 15;

export default function MostAppearedQuestionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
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

  // Build available Module counts (1..5) from filtered questions.
  const moduleCounts = useMemo(() => {
    const counts = new Map();
    for (const q of filteredQuestions) {
      const unit = Number(q.unit_number);
      if (Number.isInteger(unit) && unit >= 1 && unit <= 8) {
        counts.set(unit, (counts.get(unit) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort(([a], [b]) => a - b);
  }, [filteredQuestions]);

  const requestedModule = searchParams.get("module") || "all";
  const activeModule =
    requestedModule !== "all" && moduleCounts.some(([unit]) => String(unit) === requestedModule)
      ? requestedModule
      : "all";

  const moduleQuestions = useMemo(() => {
    if (activeModule === "all") return filteredQuestions;
    return filteredQuestions.filter((q) => String(q.unit_number) === activeModule);
  }, [filteredQuestions, activeModule]);

  const totalPages = Math.max(1, Math.ceil(moduleQuestions.length / QUESTIONS_PER_PAGE));
  const rawPage = Number(searchParams.get("page") || "1");
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, totalPages) : 1;

  const startIndex = (currentPage - 1) * QUESTIONS_PER_PAGE;
  const pageQuestions = useMemo(
    () => moduleQuestions.slice(startIndex, startIndex + QUESTIONS_PER_PAGE),
    [moduleQuestions, startIndex],
  );

  function updateView(nextModule, nextPage) {
    const next = new URLSearchParams(searchParams);
    if (!nextModule || nextModule === "all") next.delete("module");
    else next.set("module", String(nextModule));
    if (!nextPage || nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Clear module/page query params cleanly when switching to a different subject.
  useEffect(() => {
    if (!subject?.id) return;
    if (searchParams.has("module") || searchParams.has("page")) {
      const next = new URLSearchParams(searchParams);
      next.delete("module");
      next.delete("page");
      setSearchParams(next, { replace: true });
    }
    // Only reset on subject ID change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject?.id]);

  const pageNumbers = useMemo(() => {
    const pages = [];
    const start = Math.max(1, currentPage - 2);
    const end = Math.min(totalPages, start + 4);
    for (let p = start; p <= end; p += 1) pages.push(p);
    return pages;
  }, [currentPage, totalPages]);

  const endIndex = Math.min(startIndex + pageQuestions.length, moduleQuestions.length);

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
      adContextKey={`ma:${subject?.id || "none"}:m${activeModule}:p${currentPage}`}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={filteredQuestions.length > 0 && !accessLoading}
        />
      }
    >
      {activeModule !== "all" ? (
        <div className="student-back-bar">
          <button
            type="button"
            className="student-back-btn"
            onClick={() => updateView("all", 1)}
          >
            ← Back to all modules
          </button>
          <span className="student-back-meta">
            Module {activeModule} · {moduleQuestions.length} {moduleQuestions.length === 1 ? "question" : "questions"}
          </span>
        </div>
      ) : null}

      {moduleCounts.length >= 2 ? (
        <nav className="student-module-bar" aria-label="Filter top questions by module">
          <button
            type="button"
            className={`student-module-bar__chip${activeModule === "all" ? " is-active" : ""}`}
            aria-pressed={activeModule === "all"}
            onClick={() => updateView("all", 1)}
          >
            All modules
            <span className="student-module-bar__count">({filteredQuestions.length})</span>
          </button>
          {moduleCounts.map(([unit, count]) => {
            const unitKey = String(unit);
            const active = activeModule === unitKey;
            return (
              <button
                key={unit}
                type="button"
                className={`student-module-bar__chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => updateView(unitKey, 1)}
              >
                Module {unit}
                <span className="student-module-bar__count">({count})</span>
              </button>
            );
          })}
        </nav>
      ) : null}

      <div className="report-question-list-page">
        <ReportQuestionList
          questions={pageQuestions}
          startIndex={startIndex}
          schemeIds={selectedSchemeIds}
        />
      </div>

      {totalPages > 1 ? (
        <nav className="student-pager" aria-label="Questions pagination">
          <span className="student-pager__info">
            Showing {startIndex + 1}–{endIndex} of {moduleQuestions.length} · Page {currentPage} of {totalPages}
          </span>
          <div className="student-pager__controls">
            <button
              type="button"
              className="student-pager__btn"
              disabled={currentPage <= 1}
              onClick={() => updateView(activeModule, currentPage - 1)}
            >
              ← Prev
            </button>
            {pageNumbers.map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                className={`student-pager__btn${pageNum === currentPage ? " is-active" : ""}`}
                aria-current={pageNum === currentPage ? "page" : undefined}
                onClick={() => updateView(activeModule, pageNum)}
              >
                {pageNum}
              </button>
            ))}
            <button
              type="button"
              className="student-pager__btn"
              disabled={currentPage >= totalPages}
              onClick={() => updateView(activeModule, currentPage + 1)}
            >
              Next →
            </button>
          </div>
        </nav>
      ) : null}
    </QuestionListPageShell>
  );
}
