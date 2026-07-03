import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { getAiPageNotice } from "../../constants/aiPageNotices";
import "../../styles/core/AiPredictionNotice.scss";

const DISMISS_MS = 20_000;
const FADE_MS = 400;

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export default function AiPredictionNotice() {
  const { pathname } = useLocation();
  const notice = getAiPageNotice(pathname);
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const timersRef = useRef({ auto: null, hide: null });

  const clearTimers = useCallback(() => {
    if (timersRef.current.auto) clearTimeout(timersRef.current.auto);
    if (timersRef.current.hide) clearTimeout(timersRef.current.hide);
    timersRef.current = { auto: null, hide: null };
  }, []);

  const dismiss = useCallback(() => {
    clearTimers();
    setFading(true);
    timersRef.current.hide = setTimeout(() => setVisible(false), FADE_MS);
  }, [clearTimers]);

  useEffect(() => {
    if (!notice) {
      clearTimers();
      setVisible(false);
      setFading(false);
      return;
    }

    setVisible(true);
    setFading(false);
    timersRef.current.auto = setTimeout(dismiss, DISMISS_MS);

    return clearTimers;
  }, [pathname, notice, dismiss, clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  if (!notice || !visible) return null;

  return (
    <section
      className={`ai-prediction-notice${fading ? " ai-prediction-notice--fading" : ""}`}
      aria-label="AI disclosure"
    >
      <div className="ai-prediction-notice__inner">
        <button
          type="button"
          className="ai-prediction-notice__close"
          onClick={dismiss}
          aria-label="Dismiss notice"
        >
          <CloseIcon className="ai-prediction-notice__close-icon" />
        </button>

        <span className="ai-prediction-notice__badge">
          <SparkleIcon className="ai-prediction-notice__sparkle" />
          {notice.badge}
        </span>
        <h2 className="ai-prediction-notice__title">{notice.title}</h2>
        <p className="ai-prediction-notice__message">{notice.message}</p>
      </div>
    </section>
  );
}
