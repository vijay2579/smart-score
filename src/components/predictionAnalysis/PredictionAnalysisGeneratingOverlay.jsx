import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import useSidebarCollapsed from "../../hooks/useSidebarCollapsed";
import { MUST_PREPARE_QUESTIONS_LABEL } from "../../utils/predictionAnalysis";
import { PREDICTED_SHORTLIST_SIZE } from "../../utils/predictedExamPaper";

const COUNTDOWN_SECONDS = 60;
const TIMER_RADIUS = 28;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;

const STEPS = [
  "Matching repeat questions across past papers (0.93 similarity)",
  `Ranking your top ${PREDICTED_SHORTLIST_SIZE} ${MUST_PREPARE_QUESTIONS_LABEL.toLowerCase()}`,
  "Marking which hits appeared on the latest paper",
];

function GeneratingCountdown({ totalSeconds = COUNTDOWN_SECONDS }) {
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);

  useEffect(() => {
    setSecondsLeft(totalSeconds);
    const interval = window.setInterval(() => {
      setSecondsLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [totalSeconds]);

  const progress = secondsLeft / totalSeconds;

  return (
    <div
      className="prediction-analysis__overlay-timer"
      role="timer"
      aria-live="polite"
      aria-label={`${secondsLeft} seconds remaining`}
    >
      <svg className="prediction-analysis__overlay-timer-ring" viewBox="0 0 72 72" aria-hidden="true">
        <circle className="prediction-analysis__overlay-timer-track" cx="36" cy="36" r={TIMER_RADIUS} />
        <circle
          className="prediction-analysis__overlay-timer-progress"
          cx="36"
          cy="36"
          r={TIMER_RADIUS}
          style={{
            strokeDasharray: TIMER_CIRCUMFERENCE,
            strokeDashoffset: TIMER_CIRCUMFERENCE * (1 - progress),
          }}
        />
      </svg>
      <span className="prediction-analysis__overlay-timer-value">{secondsLeft}</span>
    </div>
  );
}

export default function PredictionAnalysisGeneratingOverlay({
  examLabel,
  isRegenerate = false,
  isLoading = false,
  fullPage = false,
}) {
  const { collapsed } = useSidebarCollapsed();
  const eyebrow = isLoading ? "Loading report" : isRegenerate ? "Regenerating report" : "Generating report";
  const copy = isLoading
    ? "Fetching your saved prediction report for this subject."
    : "Comparing the latest paper with past exams to build your must-prepare shortlist. Keep this tab open.";

  const card = (
    <div className="prediction-analysis__overlay-card">
      <span className="prediction-analysis__overlay-glow" aria-hidden="true" />
      <GeneratingCountdown />
      <p className="prediction-analysis__overlay-eyebrow">{eyebrow}</p>
      <h3 className="prediction-analysis__overlay-title">{examLabel}</h3>
      <p className="prediction-analysis__overlay-copy">{copy}</p>
      {!isLoading && (
        <ul className="prediction-analysis__overlay-steps">
          {STEPS.map((step) => (
            <li key={step} className="prediction-analysis__overlay-step">
              <span className="prediction-analysis__overlay-step-dot" aria-hidden="true" />
              {step}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  if (!fullPage) {
    return (
      <div className="prediction-analysis__overlay" role="status" aria-live="polite" aria-busy="true">
        {card}
      </div>
    );
  }

  return createPortal(
    <>
      <div
        className="prediction-analysis__fullscreen-backdrop"
        style={{
          "--pred-sidebar-offset": collapsed ? "3.25rem" : "19rem",
          "--pred-header-offset": "3.5rem",
        }}
        aria-hidden="true"
      />
      <div
        className="prediction-analysis__fullscreen-card"
        style={{
          "--pred-sidebar-offset": collapsed ? "3.25rem" : "19rem",
          "--pred-header-offset": "3.5rem",
        }}
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        {card}
      </div>
    </>,
    document.body,
  );
}
