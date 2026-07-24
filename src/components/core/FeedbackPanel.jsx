import { useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import Loader from "./Loader";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSubmitFeedbackMutation } from "../../store/contentApi";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/FeedbackWidget.scss";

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

export default function FeedbackPanel({ onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [submitFeedback, { isLoading: feedbackSubmitting }] = useSubmitFeedbackMutation();

  const [category, setCategory] = useState("suggestion");
  const [message, setMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  async function handleFeedbackSubmit(event) {
    event.preventDefault();
    setFeedbackError("");

    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setFeedbackError("Please write at least 10 characters.");
      return;
    }

    try {
      await submitFeedback({ userId: user.id, category, message: trimmed }).unwrap();
      setMessage("");
      showToast("Thanks — we received your feedback.");
      onClose();
    } catch (err) {
      setFeedbackError(err?.message ?? "Could not send feedback.");
    }
  }

  function handleClose() {
    if (feedbackSubmitting) return;
    onClose();
  }

  return createPortal(
    <>
      <button
        type="button"
        className="feedback-widget__backdrop"
        aria-label="Close feedback panel"
        onClick={handleClose}
      />
      <aside id="feedback-widget-panel" className="feedback-widget__panel" aria-label="Send feedback">
        <header className="feedback-widget__panel-head">
          <div>
            <h2 className="feedback-widget__panel-title">We love hearing from you</h2>
            <p className="feedback-widget__panel-lead">
              Your feedback helps us improve Smart Score for every student.
            </p>
          </div>
          <button
            type="button"
            className="feedback-widget__panel-close"
            aria-label="Close"
            onClick={handleClose}
            disabled={feedbackSubmitting}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div
          className={`feedback-widget__panel-body${
            feedbackSubmitting ? " feedback-widget__panel-body--busy" : ""
          }`}
        >
          {feedbackSubmitting && (
            <div className="feedback-widget__panel-overlay" role="status" aria-live="polite">
              <Loader size="md" label="Sending your feedback…" />
            </div>
          )}

          <div className="feedback-widget__panel-scroll">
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
            </section>
          </div>

          <footer className="feedback-widget__panel-footer">
            <AppButton type="button" fullWidth disabled={feedbackSubmitting} onClick={handleFeedbackSubmit}>
              {feedbackSubmitting ? "Sending…" : "Send feedback"}
            </AppButton>
          </footer>
        </div>
      </aside>
    </>,
    document.body,
  );
}
