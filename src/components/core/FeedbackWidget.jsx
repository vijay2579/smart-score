import { useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import Loader from "./Loader";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useGetMyFeedbackQuery, useSubmitFeedbackMutation } from "../../store/contentApi";
import { BANNER_ERROR, FORM_INPUT, FORM_LABEL } from "../../styles/ui";
import { formatDate } from "../../utils/date";
import { FeedbackIcon } from "../icons/sidebar";
import "../../styles/core/FeedbackWidget.scss";

const FEEDBACK_CATEGORIES = [
  { id: "suggestion", label: "Suggestion" },
  { id: "complaint", label: "Complaint" },
  { id: "other", label: "Other" },
];

const CATEGORY_LABELS = Object.fromEntries(FEEDBACK_CATEGORIES.map((c) => [c.id, c.label]));

function FeedbackPanel({ open, onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { data: myFeedback = [], isFetching } = useGetMyFeedbackQuery(user?.id, {
    skip: !user?.id || !open,
  });
  const [submitFeedback, { isLoading: submitting }] = useSubmitFeedbackMutation();

  const [category, setCategory] = useState("suggestion");
  const [message, setMessage] = useState("");
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setLocalError("");

    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setLocalError("Please write at least 10 characters.");
      return;
    }

    try {
      await submitFeedback({ userId: user.id, category, message: trimmed }).unwrap();
      setMessage("");
      showToast("Thanks — we received your feedback.");
    } catch (err) {
      setLocalError(err?.message ?? "Could not send feedback.");
    }
  }

  if (!open) return null;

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
            <h2 className="feedback-widget__panel-title">Feedback</h2>
            <p className="feedback-widget__panel-lead">
              Suggestions, complaints, or anything we should fix.
            </p>
          </div>
          <button type="button" className="feedback-widget__panel-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="feedback-widget__panel-body">
          {localError && <div className={`${BANNER_ERROR} mb-3`}>{localError}</div>}

          <form onSubmit={handleSubmit}>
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

            <label className={`${FORM_LABEL} block`}>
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

            <div className="mt-3">
              <AppButton type="submit" fullWidth disabled={submitting}>
                {submitting ? "Sending…" : "Send feedback"}
              </AppButton>
            </div>
          </form>

          {isFetching && (
            <div className="feedback-widget__loading">
              <Loader size="sm" label="Loading…" />
            </div>
          )}

          {!isFetching && myFeedback.length > 0 && (
            <div className="feedback-widget__history">
              <h3 className="feedback-widget__history-title">Your recent messages</h3>
              {myFeedback.map((item) => (
                <article key={item.id} className="feedback-widget__history-item">
                  <div className="feedback-widget__history-meta">
                    <span>{CATEGORY_LABELS[item.category] ?? item.category}</span>
                    <span>{formatDate(item.created_at)}</span>
                  </div>
                  <p className="feedback-widget__history-message">{item.message}</p>
                </article>
              ))}
            </div>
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
