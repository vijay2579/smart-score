import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import {
  useAddBookmarkMutation,
  useGetBookmarksQuery,
  useRemoveBookmarkMutation,
} from "../../store/contentApi";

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
    >
      <path d="M12 3.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z" />
    </svg>
  );
}

// Reusable bookmark toggle shown on any question card. Reads/writes
// through RTK Query's cache (`useGetBookmarksQuery`) so every instance
// of this button across the app stays in sync after a toggle.
export default function BookmarkButton({ questionId, className = "", prominent = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { data: bookmarks = [] } = useGetBookmarksQuery(user?.id, { skip: !user?.id });
  const [addBookmark, { isLoading: adding }] = useAddBookmarkMutation();
  const [removeBookmark, { isLoading: removing }] = useRemoveBookmarkMutation();

  const isBookmarked = bookmarks.some((b) => b.question?.id === questionId);
  const busy = adding || removing;

  async function toggle() {
    if (!user?.id || busy) return;
    try {
      if (isBookmarked) {
        await removeBookmark({ userId: user.id, questionId }).unwrap();
        showToast("Removed from bookmarks.");
      } else {
        await addBookmark({ userId: user.id, questionId }).unwrap();
        showToast("Bookmarked.");
      }
    } catch {
      showToast("Something went wrong. Please try again.", { type: "error" });
    }
  }

  const stateClass = prominent
    ? isBookmarked
      ? "question-card__bookmark question-card__bookmark--active"
      : "question-card__bookmark"
    : isBookmarked
      ? "bg-amber-50 text-amber-500 hover:bg-amber-100"
      : "text-slate-300 hover:bg-slate-100 hover:text-slate-500";

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={isBookmarked}
      aria-label={isBookmarked ? "Remove bookmark" : "Add bookmark"}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
        prominent ? "" : "h-8 w-8 rounded-full"
      } ${stateClass} ${className}`}
    >
      <StarIcon filled={isBookmarked} />
    </button>
  );
}
