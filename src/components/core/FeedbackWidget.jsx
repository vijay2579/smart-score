import { useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import Loader from "./Loader";
import StarRating from "./StarRating";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import {
  useGetMyAppRatingQuery,
  useSubmitAppRatingMutation,
  useSubmitFeedbackMutation,
} from "../../store/contentApi";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/FeedbackWidget.scss";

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

const FEEDBACK_CATEGORIES = [
  { id: "suggestion", label: "Suggestion" },
  { id: "complaint", label: "Complaint" },
  { id: "other", label: "Other" },
];

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="feedback-widget__field-error" role="alert">
      {message}
    </p>
  );
}

function FeedbackPanel({ open, onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { data: myRating, isFetching: ratingLoading } = useGetMyAppRatingQuery(user?.id, {
    skip: !user?.id || !open,
  });
  const [submitRating, { isLoading: ratingSubmitting }] = useSubmitAppRatingMutation();
  const [submitFeedback, { isLoading: feedbackSubmitting }] = useSubmitFeedbackMutation();

  const hasRated = Boolean(myRating?.rating);
  const savedRating = myRating?.rating ?? 0;

  const [selectedRating, setSelectedRating] = useState(0);
  const [category, setCategory] = useState("suggestion");
  const [message, setMessage] = useState("");
  const [ratingError, setRatingError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  const pendingRating = hasRated ? 0 : selectedRating;

  async function submitPendingRating(ratingValue) {
    if (!ratingValue || hasRated) return true;

    try {
      await submitRating({ userId: user.id, rating: ratingValue }).unwrap();
      setSelectedRating(0);
      return true;
    } catch (err) {
      setRatingError(err?.message ?? "Could not save your rating.");
      return false;
    }
  }

  async function handleRatingSubmit(event) {
    event.preventDefault();
    setRatingError("");

    if (!selectedRating) {
      setRatingError("Please choose a star rating before submitting.");
      return;
    }

    const saved = await submitPendingRating(selectedRating);
    if (saved) {
      showToast("Thanks for rating Smart Score — it really motivates us!");
    }
  }

  async function handleFeedbackSubmit(event) {
    event.preventDefault();
    setFeedbackError("");
    setRatingError("");

    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setFeedbackError("Please write at least 10 characters.");
      return;
    }

    try {
      if (pendingRating > 0) {
        const ratingSaved = await submitPendingRating(pendingRating);
        if (!ratingSaved) return;
      }

      await submitFeedback({ userId: user.id, category, message: trimmed }).unwrap();
      setMessage("");
      showToast(
        pendingRating > 0
          ? "Thanks — we received your feedback and rating!"
          : "Thanks — we received your feedback.",
      );
      onClose();
    } catch (err) {
      setFeedbackError(err?.message ?? "Could not send feedback.");
    }
  }

  function handleClose() {
    if (feedbackSubmitting || ratingSubmitting) return;
    onClose();
  }

  if (!open) return null;

  const isLoading = ratingLoading;
  const isBusy = feedbackSubmitting || ratingSubmitting;

  return createPortal(
    <>
      <button
        type="button"
        className="feedback-widget__backdrop"
        aria-label="Close feedback panel"
        onClick={handleClose}
      />
      <aside className="feedback-widget__panel" aria-label="Send feedback">
        <header className="feedback-widget__panel-head">
          <div>
            <h2 className="feedback-widget__panel-title">We love hearing from you</h2>
            <p className="feedback-widget__panel-lead">
              Your feedback helps us improve Smart Score for every student. A quick rating keeps our
              team motivated to build more for you.
            </p>
          </div>
          <button
            type="button"
            className="feedback-widget__panel-close"
            aria-label="Close"
            onClick={handleClose}
            disabled={isBusy}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className={`feedback-widget__panel-body${isBusy ? " feedback-widget__panel-body--busy" : ""}`}>
          {isBusy && (
            <div className="feedback-widget__panel-overlay" role="status" aria-live="polite">
              <Loader
                size="md"
                label={feedbackSubmitting ? "Sending your feedback…" : "Saving your rating…"}
              />
            </div>
          )}

          {isLoading ? (
            <div className="feedback-widget__loading">
              <Loader size="sm" label="Loading…" />
            </div>
          ) : (
            <>
              <div className="feedback-widget__panel-scroll">
                <section className="feedback-widget__rating" aria-labelledby="feedback-widget-rating-title">
                  <h3 id="feedback-widget-rating-title" className="feedback-widget__section-title">
                    Rate Smart Score
                  </h3>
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
                      <FieldError id="feedback-rating-error" message={ratingError} />
                    </form>
                  )}
                </section>

                <section className="feedback-widget__form-section" aria-labelledby="feedback-widget-message-title">
                  <h3 id="feedback-widget-message-title" className="feedback-widget__section-title">
                    Share your feedback
                  </h3>
                  <p className="feedback-widget__section-lead">
                    Suggestions, complaints, or anything we should fix — we read every message.
                  </p>

                  <div className="feedback-widget__categories" role="group" aria-label="Feedback type">
                    {FEEDBACK_CATEGORIES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`feedback-widget__category${
                          category === item.id ? " feedback-widget__category--active" : ""
                        }`}
                        onClick={() => setCategory(item.id)}
                        aria-pressed={category === item.id}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div className="feedback-widget__field">
                    <p className="feedback-widget__section-title feedback-widget__field-heading">
                      Your message <span className="feedback-widget__field-required">*</span>
                    </p>
                    <textarea
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        setFeedbackError("");
                      }}
                      placeholder="Describe your suggestion or complaint…"
                      className={`${FORM_INPUT} feedback-widget__textarea w-full${
                        feedbackError ? " feedback-widget__input--invalid" : ""
                      }`}
                      aria-invalid={Boolean(feedbackError)}
                      aria-describedby={feedbackError ? "feedback-message-error" : undefined}
                      disabled={feedbackSubmitting}
                    />
                    <FieldError id="feedback-message-error" message={feedbackError} />
                  </div>

                  {!hasRated && pendingRating > 0 && (
                    <p className="feedback-widget__rating-inline-note">
                      Your {pendingRating}-star rating will be submitted with this message.
                    </p>
                  )}
                </section>
              </div>

              <footer className="feedback-widget__panel-footer">
                <AppButton type="button" fullWidth disabled={feedbackSubmitting} onClick={handleFeedbackSubmit}>
                  {feedbackSubmitting ? "Sending…" : "Send feedback"}
                </AppButton>
              </footer>
            </>
          )}
        </div>
      </aside>
    </>,
    document.body,
  );
}

export default function FeedbackWidget({ variant = "header", onTriggerClick }) {
  const [open, setOpen] = useState(false);

  function handleOpen() {
    setOpen(true);
    onTriggerClick?.();
  }

  return (
    <>
      {variant === "menu" ? (
        <button
          type="button"
          role="menuitem"
          className="app-header__menu-item"
          aria-expanded={open}
          aria-controls="feedback-widget-panel"
          onClick={handleOpen}
        >
          <ChatIcon className="app-header__menu-icon" aria-hidden="true" />
          Feedback
        </button>
      ) : (
        <button
          type="button"
          className="app-header__text-btn"
          aria-expanded={open}
          aria-controls="feedback-widget-panel"
          onClick={handleOpen}
        >
          Feedback
        </button>
      )}

      <FeedbackPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}
