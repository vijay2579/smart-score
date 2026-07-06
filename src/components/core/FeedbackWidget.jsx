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
import { BANNER_ERROR, FORM_INPUT } from "../../styles/ui";
import { FeedbackIcon } from "../icons/sidebar";
import "../../styles/core/FeedbackWidget.scss";

const FEEDBACK_CATEGORIES = [
  { id: "suggestion", label: "Suggestion" },
  { id: "complaint", label: "Complaint" },
  { id: "other", label: "Other" },
];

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
    } catch (err) {
      setFeedbackError(err?.message ?? "Could not send feedback.");
    }
  }

  if (!open) return null;

  const isLoading = ratingLoading;

  return createPortal(
    <>
      <button
        type="button"
        className="feedback-widget__backdrop"
        aria-label="Close feedback panel"
        onClick={onClose}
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
          <button type="button" className="feedback-widget__panel-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="feedback-widget__panel-body">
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

                  {ratingError && (
                    <div className={`${BANNER_ERROR} feedback-widget__section-error`}>{ratingError}</div>
                  )}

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

                  {feedbackError && (
                    <div className={`${BANNER_ERROR} feedback-widget__section-error`}>{feedbackError}</div>
                  )}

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

                  <label className="feedback-widget__field-label block">
                    Your message <span className="text-red-500">*</span>
                    <textarea
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe your suggestion or complaint…"
                      className={`${FORM_INPUT} feedback-widget__textarea mt-1 w-full`}
                      required
                      minLength={10}
                    />
                  </label>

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

export default function FeedbackWidget() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="feedback-widget__tab"
        aria-expanded={open}
        aria-controls="feedback-widget-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <FeedbackIcon className="feedback-widget__tab-icon" />
        <span className="feedback-widget__tab-label">Feedback</span>
      </button>

      <FeedbackPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}
