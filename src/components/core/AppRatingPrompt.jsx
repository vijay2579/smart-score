import { useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import StarRating from "./StarRating";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSubmitAppRatingMutation } from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";
import "../../styles/core/AppRatingPrompt.scss";

export default function AppRatingPrompt({ open, onDismiss, onRated }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [submitRating, { isLoading }] = useSubmitAppRatingMutation();
  const [selectedRating, setSelectedRating] = useState(0);
  const [localError, setLocalError] = useState("");

  if (!open) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setLocalError("");

    if (!selectedRating) {
      setLocalError("Please choose a star rating before submitting.");
      return;
    }

    try {
      await submitRating({ userId: user.id, rating: selectedRating }).unwrap();
      showToast("Thanks for rating Smart Score!");
      onRated?.();
    } catch (err) {
      setLocalError(err?.message ?? "Could not save your rating.");
    }
  }

  return createPortal(
    <div className="app-rating-prompt" role="presentation">
      <button
        type="button"
        className="app-rating-prompt__backdrop"
        aria-label="Close rating prompt"
        onClick={onDismiss}
      />
      <div
        className="app-rating-prompt__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-rating-prompt-title"
      >
        <button
          type="button"
          className="app-rating-prompt__close"
          aria-label="Close"
          onClick={onDismiss}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        <h2 id="app-rating-prompt-title" className="app-rating-prompt__title">
          How is Smart Score helping you?
        </h2>
        <p className="app-rating-prompt__lead">
          You can rate us only once. Your feedback helps us improve for every student.
        </p>

        {localError && <div className={`${BANNER_ERROR} app-rating-prompt__error`}>{localError}</div>}

        <form onSubmit={handleSubmit} className="app-rating-prompt__form">
          <StarRating value={selectedRating} onChange={setSelectedRating} disabled={isLoading} />
          <p className="app-rating-prompt__hint">1 = needs work · 5 = love it</p>
          <div className="app-rating-prompt__actions">
            <AppButton type="button" variant="secondary" onClick={onDismiss} disabled={isLoading}>
              Maybe later
            </AppButton>
            <AppButton type="submit" disabled={isLoading || !selectedRating}>
              {isLoading ? "Saving…" : "Submit rating"}
            </AppButton>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
