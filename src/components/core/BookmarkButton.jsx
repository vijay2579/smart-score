import { useAuth } from "../../context/AuthContext";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "../../context/ToastContext";
import { STARRED_QUESTIONS_LABEL } from "../../routes/paths";
import {
  useAddBookmarkMutation,
  useGetBookmarksQuery,
  useRemoveBookmarkMutation,
} from "../../store/contentApi";
import "../../styles/core/BookmarkButton.scss";

function StarIcon({ filled }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4.5 w-4.5"
      aria-hidden="true"
    >
      <path d="M12 3.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z" />
    </svg>
  );
}

// Reusable star save toggle shown on any question card. Reads/writes
// through RTK Query's cache (`useGetBookmarksQuery`) so every instance
// of this button across the app stays in sync after a toggle.
export default function BookmarkButton({
  questionId,
  className = "",
  prominent = false,
  variant = "inline",
}) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data: bookmarks = [] } = useGetBookmarksQuery(user?.id, { skip: !user?.id });
  const [addBookmark, { isLoading: adding }] = useAddBookmarkMutation();
  const [removeBookmark, { isLoading: removing }] = useRemoveBookmarkMutation();

  const isBookmarked = bookmarks.some((b) => b.question?.id === questionId);
  const busy = adding || removing;

  async function toggle() {
    if (!questionId || busy) return;
    if (!user?.id) {
      const next = encodeURIComponent(`${location.pathname}${location.search}${location.hash}`);
      navigate(`/account/signin?next=${next}`);
      return;
    }
    try {
      if (isBookmarked) {
        await removeBookmark({ userId: user.id, questionId }).unwrap();
        showToast(`Removed from ${STARRED_QUESTIONS_LABEL.toLowerCase()}.`);
      } else {
        await addBookmark({ userId: user.id, questionId }).unwrap();
        showToast(`Starred — find it in ${STARRED_QUESTIONS_LABEL} in the sidebar.`);
      }
    } catch {
      showToast("Something went wrong. Please try again.", { type: "error" });
    }
  }

  let stateClass = "bookmark-button";
  if (variant === "report") {
    stateClass = isBookmarked ? "qs-report__save-star qs-report__save-star--active" : "qs-report__save-star";
  } else if (prominent) {
    stateClass = isBookmarked
      ? "question-card__bookmark question-card__bookmark--active"
      : "question-card__bookmark";
  } else if (isBookmarked) {
    stateClass = "bookmark-button bookmark-button--active";
  }

  const sizeClass =
    variant === "report" || prominent ? "" : "h-8 w-8 rounded-full";

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || !questionId}
      aria-pressed={isBookmarked}
      aria-label={isBookmarked ? "Remove from starred questions" : "Star this question to save for later"}
      title={isBookmarked ? "Starred — click to remove" : "Star to save for later"}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${sizeClass} ${stateClass} ${className}`}
    >
      <StarIcon filled={isBookmarked} />
    </button>
  );
}
