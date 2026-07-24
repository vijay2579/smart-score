import { useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import Loader from "./Loader";
import StarRating from "./StarRating";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useGetMyAppRatingQuery, useSubmitAppRatingMutation } from "../../store/contentApi";
import "../../styles/core/FeedbackWidget.scss";

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="feedback-widget__field-error" role="alert">
      {message}
    </p>
  );
}

export default function RatingPanel({ onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { data: myRating, isFetching: ratingLoading } = useGetMyAppRatingQuery(user?.id, {
    skip: !user?.id,
  });
  const [submitRating, { isLoading: ratingSubmitting }] = useSubmitAppRatingMutation();

  const hasRated = Boolean(myRating?.rating);
  const savedRating = myRating?.rating ?? 0;

  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingError, setRatingError] = useState("");

  async function handleRatingSubmit(event) {
    event.preventDefault();
    setRatingError("");

    if (!selectedRating) {
      setRatingError("Please choose a star rating before submitting.");
      return;
    }

    try {
      await submitRating({ userId: user.id, rating: selectedRating }).unwrap();
      setSelectedRating(0);
      showToast("Thanks for rating Smart Score — it really motivates us!");
    } catch (err) {
      setRatingError(err?.message ?? "Could not save your rating.");
    }
  }

  function handleClose() {
    if (ratingSubmitting) return;
    onClose();
  }

  return createPortal(
    <>
      <button
        type="button"
        className="feedback-widget__backdrop"
        aria-label="Close rating panel"
        onClick={handleClose}
      />
      <div
        id="rating-widget-panel"
        className="feedback-widget__rating-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rating-widget-rating-title"
      >
        <header className="feedback-widget__rating-popup-head">
          <button
            type="button"
            className="feedback-widget__panel-close"
            aria-label="Close"
            onClick={handleClose}
            disabled={ratingSubmitting}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div
          className={`feedback-widget__rating-popup-body${
            ratingSubmitting ? " feedback-widget__rating-popup-body--busy" : ""
          }`}
        >
          {ratingSubmitting && (
            <div className="feedback-widget__panel-overlay" role="status" aria-live="polite">
              <Loader size="md" label="Saving your rating…" />
            </div>
          )}

          {ratingLoading ? (
            <div className="feedback-widget__loading">
              <Loader size="sm" label="Loading…" />
            </div>
          ) : (
            <section className="feedback-widget__rating" aria-labelledby="rating-widget-rating-title">
              <h2 id="rating-widget-rating-title" className="feedback-widget__section-title">
                Rate Smart Score
              </h2>
              <p className="feedback-widget__section-lead">
                {hasRated
                  ? "You already rated us — thank you! Every star helps us stay motivated."
                  : "How is Smart Score helping you? Your rating only takes a second and means a lot to us."}
              </p>

              {hasRated ? (
                <div className="feedback-widget__rating-saved">
                  <StarRating value={savedRating} disabled size="sm" />
                  <p className="feedback-widget__rating-note">Rated {savedRating} out of 5 stars</p>
                </div>
              ) : (
                <form onSubmit={handleRatingSubmit} className="feedback-widget__rating-form">
                  <StarRating
                    value={selectedRating}
                    onChange={setSelectedRating}
                    disabled={ratingSubmitting}
                    size="sm"
                  />
                  <p className="feedback-widget__rating-hint">1 = needs work · 5 = love it</p>
                  <AppButton
                    type="submit"
                    size="sm"
                    fullWidth
                    disabled={ratingSubmitting || !selectedRating}
                  >
                    {ratingSubmitting ? "Saving…" : "Submit rating"}
                  </AppButton>
                  <FieldError id="rating-widget-error" message={ratingError} />
                </form>
              )}
            </section>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
