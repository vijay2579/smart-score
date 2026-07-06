import AppButton from "../core/AppButton";
import LecturerAnswerBody from "./LecturerAnswerBody";
import { LIFETIME_BADGE_LABELS, LOYALTY_TIER_LABELS } from "../../config/lecturerDefaults";
import { answerHtmlFromParts, formatAnswerStatus } from "../../lib/lecturer/answerParts";

function ChevronIcon({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`lecturer-answer-accordion__chevron${open ? " lecturer-answer-accordion__chevron--open" : ""}`}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function formatAuthorDetails(answer, approvalsRequired) {
  if (answer.isOwn) {
    const items = [formatAnswerStatus(answer.status)];
    if (answer.status === "pending_review") {
      items.push(`${answer.approvalCount}/${approvalsRequired} approvals`);
    }
    items.push(`${answer.marksTotal} marks`);
    return items.join(" · ");
  }

  const items = [];

  if (answer.authorBadge && answer.authorBadge !== "none") {
    items.push(LIFETIME_BADGE_LABELS[answer.authorBadge] ?? answer.authorBadge);
  }

  if (answer.authorLoyaltyTier && answer.authorLoyaltyTier !== "none") {
    items.push(LOYALTY_TIER_LABELS[answer.authorLoyaltyTier] ?? answer.authorLoyaltyTier);
  }

  if (answer.authorVerified) {
    items.push("Verified lecturer");
  }

  if (answer.authorTotalPoints > 0) {
    items.push(`${answer.authorTotalPoints} points`);
  }

  items.push(`${answer.likeCount} likes`);
  items.push(`${answer.marksTotal} marks`);

  return items.join(" · ");
}

export default function LecturerAnswerAccordionItem({
  answer,
  isOpen,
  onToggle,
  canView,
  showLike = true,
  approvalsRequired = 3,
  onLike,
  liking,
}) {
  const answerHtml = answerHtmlFromParts(answer.contentJson?.parts);
  const details = formatAuthorDetails(answer, approvalsRequired);
  const headerName = answer.isOwn ? `${answer.authorName} (you)` : answer.authorName;
  const collegeLabel = answer.authorCollege?.trim() || null;

  return (
    <div className={`lecturer-answer-accordion__item${isOpen ? " lecturer-answer-accordion__item--open" : ""}`}>
      <button
        type="button"
        className="lecturer-answer-accordion__trigger"
        aria-expanded={isOpen}
        aria-controls={`lecturer-answer-${answer.id}`}
        id={`lecturer-answer-trigger-${answer.id}`}
        onClick={onToggle}
      >
        <span className="lecturer-answer-accordion__head">
          <span className="lecturer-answer-accordion__name">{headerName}</span>
          {collegeLabel ? (
            <span className="lecturer-answer-accordion__college">{collegeLabel}</span>
          ) : null}
          <span className="lecturer-answer-accordion__details">{details}</span>
        </span>
        <ChevronIcon open={isOpen} />
      </button>

      {isOpen ? (
        <div
          className="lecturer-answer-accordion__panel"
          id={`lecturer-answer-${answer.id}`}
          role="region"
          aria-labelledby={`lecturer-answer-trigger-${answer.id}`}
        >
          {canView ? (
            <>
              {answer.authorBio ? (
                <p className="lecturer-answer-accordion__bio">{answer.authorBio}</p>
              ) : null}
              <LecturerAnswerBody html={answerHtml} />
              {showLike ? (
                <div className="lecturer-answer-accordion__footer">
                  <AppButton
                    type="button"
                    size="sm"
                    variant={answer.likedByMe ? "primary" : "secondary"}
                    className="w-auto"
                    disabled={liking}
                    onClick={() => onLike(answer.id)}
                  >
                    {answer.likedByMe ? "Liked" : "Like"} · {answer.likeCount}
                  </AppButton>
                </div>
              ) : null}
            </>
          ) : (
            <p className="lecturer-answers-panel__blurred">Answer hidden until you unlock this subject.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
