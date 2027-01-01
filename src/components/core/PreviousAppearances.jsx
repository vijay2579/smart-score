import { useLocation, useNavigate } from "react-router-dom";
import { RepeatIcon } from "../icons/sidebar";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import {
  AI_PREDICTED_QUESTIONS_LABEL,
  KEY_TOPICS_LABEL,
  KEYWORD_TRENDS_LABEL,
  ROUTES,
  STARRED_QUESTIONS_LABEL,
  UNIT_SEARCH_LABEL,
} from "../../routes/paths";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import "../../styles/core/QuestionCard.scss";

function backLabelForPath(pathname = "") {
  const path = String(pathname || "").replace(/\/+$/, "") || "/";
  if (path === ROUTES.mostAppeared) return "Back to Top Questions";
  if (path === ROUTES.mostTopics || path.startsWith(`${ROUTES.mostTopics}/`)) {
    return `Back to ${KEY_TOPICS_LABEL}`;
  }
  if (path === ROUTES.mostKeywords || path.startsWith(`${ROUTES.mostKeywords}/`)) {
    return `Back to ${KEYWORD_TRENDS_LABEL}`;
  }
  if (path === ROUTES.predicted) return `Back to ${AI_PREDICTED_QUESTIONS_LABEL}`;
  if (path === ROUTES.syllabusSearch) return `Back to ${UNIT_SEARCH_LABEL}`;
  if (path === ROUTES.bookmarks) return `Back to ${STARRED_QUESTIONS_LABEL}`;
  if (path.startsWith(ROUTES.insights)) return "Back to report";
  if (path.startsWith("/share/")) return "Back to shared report";
  return "Back to questions";
}

function buildAppearancesTarget({ questionId, currentSearch, subject, branchId, semester, schemeIds }) {
  const params = new URLSearchParams(currentSearch);
  const next = new URLSearchParams();

  const resolvedBranch = params.get("branch")?.trim() || branchId || "";
  const resolvedSem = params.get("sem")?.trim() || (semester != null ? String(semester) : "");
  const resolvedSubject = params.get("subject")?.trim() || subject?.id || "";

  if (resolvedBranch) next.set("branch", resolvedBranch);
  if (resolvedSem) next.set("sem", resolvedSem);
  if (resolvedSubject) next.set("subject", resolvedSubject);
  if (Array.isArray(schemeIds) && schemeIds.length > 0) {
    next.set("schemes", schemeIds.map(String).join(","));
  }

  const qs = next.toString();
  return `${ROUTES.questionAppearances}/${encodeURIComponent(questionId)}${qs ? `?${qs}` : ""}`;
}

function HistoryLabel() {
  return (
    <>
      <RepeatIcon className="previous-appearances__history-icon" />
      <span className="previous-appearances__history-label">Previous appearances</span>
      <span aria-hidden="true" className="previous-appearances__arrow">→</span>
    </>
  );
}

export default function PreviousAppearances({
  question,
  showOccurrenceCount = true,
  chipClassName = "question-card__chip",
  historyChipClassName = "question-card__chip question-card__chip--interactive question-card__chip--history",
  schemeIds,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { subject, branchId, semester } = useSelectedSubject();
  const { openUpgradeModal } = useUpgradeModal();
  const subjectId = question?.subject_id ?? subject?.id;
  const { hasAccess, isPaidSubject } = useSubjectAccess(subjectId);
  const previewLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });

  if (!question?.id) return null;

  const historyTriggerClassName = `${historyChipClassName} previous-appearances__trigger`;

  function openAppearancesPage() {
    const target = buildAppearancesTarget({
      questionId: question.id,
      currentSearch: location.search,
      subject,
      branchId,
      semester,
      schemeIds,
    });
    navigate(target, {
      state: {
        question,
        schemeIds: Array.isArray(schemeIds) && schemeIds.length > 0 ? schemeIds : undefined,
        returnTo: `${location.pathname}${location.search}`,
        returnLabel: backLabelForPath(location.pathname),
      },
    });
  }

  return (
    <span className="previous-appearances__chips previous-appearances__chips--history">
      {showOccurrenceCount && question.occurrence_count != null && (
        <span className={chipClassName}>
          <span className="previous-appearances__occurrence-full">
            Appeared {question.occurrence_count}×
          </span>
          <span className="previous-appearances__occurrence-compact">{question.occurrence_count}×</span>
        </span>
      )}

      {previewLocked ? (
        <button
          type="button"
          onClick={() => subject && openUpgradeModal(subject)}
          className={historyTriggerClassName}
          aria-label="Unlock to view previous appearances"
        >
          <HistoryLabel />
          <span className="previous-appearances__unlock-label">Unlock</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={openAppearancesPage}
          aria-label="Show previous appearances"
          className={historyTriggerClassName}
        >
          <HistoryLabel />
        </button>
      )}
    </span>
  );
}
