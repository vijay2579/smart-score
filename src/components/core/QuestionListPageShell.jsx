import Loader from "./Loader";
import PageShell from "./PageShell";
import { EMPTY_STATE } from "../../styles/ui";

/**
 * Shared subject-gated loading / empty states for question list pages.
 */
export default function QuestionListPageShell({
  subject,
  isLoading,
  loadingLabel = "Loading…",
  noSubjectMessage,
  emptyMessage,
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
        <div className={`${EMPTY_STATE} flex items-center justify-center`}>
          <Loader label={loadingLabel} />
        </div>
      )}

      {subject && !isLoading && !hasSourceItems && emptyMessage && (
        <div className={EMPTY_STATE}>{emptyMessage}</div>
      )}

      {subject && !isLoading && hasSourceItems && !hasVisibleItems && filteredEmptyMessage && (
        <div className={EMPTY_STATE}>{filteredEmptyMessage}</div>
      )}

      {subject && !isLoading && hasVisibleItems ? children : null}
      {footer}
    </PageShell>
  );
}
