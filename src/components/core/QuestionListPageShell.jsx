import Loader from "./Loader";
import PageShell from "./PageShell";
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
  children,
  footer = null,
}) {
  return (
    <PageShell>
      {!subject && <div className={EMPTY_STATE}>{noSubjectMessage}</div>}

      {subject && isLoading && (
        <div className="pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label={loadingLabel} size="sm" />
          {loadingDetail ? <p className="pred-analysis-page-loading__detail">{loadingDetail}</p> : null}
        </div>
      )}

      {subject && !isLoading && !hasSourceItems && emptyMessage && (
        <div className={emptyClassName}>{emptyMessage}</div>
      )}

      {subject && !isLoading && hasSourceItems && !hasVisibleItems && filteredEmptyMessage && (
        <div className={EMPTY_STATE}>{filteredEmptyMessage}</div>
      )}

      {subject && !isLoading && hasVisibleItems ? children : null}
      {footer}
    </PageShell>
  );
}
