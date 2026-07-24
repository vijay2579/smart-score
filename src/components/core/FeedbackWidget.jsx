import { useFeedback } from "../../context/FeedbackContext";

function ChatIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

export default function FeedbackWidget({ variant = "header", onTriggerClick }) {
  const { openFeedback, openRating } = useFeedback();

  function handleFeedbackClick() {
    openFeedback();
    onTriggerClick?.();
  }

  function handleRatingClick() {
    openRating();
    onTriggerClick?.();
  }

  if (variant === "menu") {
    return (
      <button
        type="button"
        role="menuitem"
        className="app-header__menu-item"
        aria-controls="feedback-widget-panel"
        onClick={handleFeedbackClick}
      >
        <ChatIcon className="app-header__menu-icon" aria-hidden="true" />
        Feedback
      </button>
    );
  }

  if (variant === "nav") {
    return (
      <button
        type="button"
        className="app-header__nav-link app-header__nav-link--feedback"
        aria-controls="feedback-widget-panel"
        data-tour="header-feedback"
        onClick={handleFeedbackClick}
      >
        Feedback
      </button>
    );
  }

  return (
    <button
      type="button"
      className="app-header__text-btn"
      aria-controls="rating-widget-panel"
      onClick={handleRatingClick}
    >
      Rate us
    </button>
  );
}
