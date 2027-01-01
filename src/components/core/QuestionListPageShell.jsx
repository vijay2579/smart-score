import Loader from "./Loader";
import PageShell from "./PageShell";
import AdSenseSlot from "./AdSenseSlot";
import StudentStudyNextBar from "./StudentStudyNextBar";
import { EMPTY_STATE } from "../../styles/ui";
import "../../styles/core/QuestionListPageShell.scss";

/**
 * Shared subject-gated loading / empty states for question list pages.
 */
export default function QuestionListPageShell({
  subject,
  isLoading,
  loadingLabel = "Loading…",
  loadingDetail = null,
  noSubjectMessage,
  emptyMessage,
  emptyClassName = EMPTY_STATE,
  filteredEmptyMessage,
  hasSourceItems = true,
  hasVisibleItems = true,
  errorMessage = "Couldn't load this page. Check your connection and try again.",
  isError = false,
  onRetry = null,
  children,
  footer = null,
  showAds = true,
  showStudyNext = true,
  adContextKey = "",
}) {
  const showContent = Boolean(subject && !isLoading && !isError && hasVisibleItems);
  const subjectKey = adContextKey || (subject?.id ? String(subject.id) : "");

  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>{noSubjectMessage}</div>}

      {subject && isLoading && (
        <div className="pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label={loadingLabel} size="lg" />
          {loadingDetail ? <p className="pred-analysis-page-loading__detail">{loadingDetail}</p> : null}
        </div>
      )}

      {subject && !isLoading && isError && (
        <div className={EMPTY_STATE} role="alert">
          {errorMessage}
          {onRetry && (
            <button type="button" onClick={onRetry} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Try again
            </button>
          )}
        </div>
      )}

      {subject && !isLoading && !isError && !hasSourceItems && emptyMessage && (
        <div className={emptyClassName}>{emptyMessage}</div>
      )}

      {subject && !isLoading && !isError && hasSourceItems && !hasVisibleItems && filteredEmptyMessage && (
        <div className={EMPTY_STATE}>{filteredEmptyMessage}</div>
      )}

      {showContent && showAds ? (
        <AdSenseSlot placement="top" slotOrder={1} contextKey={subjectKey} />
      ) : null}
      {showContent ? children : null}
      {showContent && showStudyNext ? <StudentStudyNextBar mode="subject" /> : null}
      {showContent && showAds ? (
        <AdSenseSlot placement="bottom" slotOrder={3} contextKey={subjectKey} />
      ) : null}
      {footer}
    </PageShell>
  );
}
