import { useEffect, useState } from "react";
import Loader from "../core/Loader";
import { MUST_PREPARE_QUESTIONS_LABEL } from "../../utils/predictionAnalysis";
import { PREDICTED_SHORTLIST_SIZE } from "../../utils/predictedExamPaper";
import {
  getPredictionGeneratingSecondsLeft,
  PREDICTION_GENERATING_COUNTDOWN_SECONDS,
} from "../../utils/predictionAnalysisCountdown";
import "../../styles/component/PredictionAnalysisGeneratingStatus.scss";

const TIMER_RADIUS = 28;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;

export const PREDICTION_GENERATING_STEPS = [
  "Scanning completed past papers for this subject",
  "Finding strong repeat patterns across earlier exams",
  `Building your top ${PREDICTED_SHORTLIST_SIZE} ${MUST_PREPARE_QUESTIONS_LABEL.toLowerCase()}`,
  "Checking which shortlist items appeared on the latest paper",
  "Preparing marks coverage and proof summary",
];

export const PREDICTION_GENERATING_COPY =
  "This usually takes 1–2 minutes. Keep this tab open while we prepare your report.";

export const PREDICTION_GENERATING_ALMOST_DONE_COPY =
  "Almost done — finishing the final ranking and proof checks now. This can take a little longer than the timer suggests.";

function GeneratingCountdown({
  startedAtMs = null,
  totalSeconds = PREDICTION_GENERATING_COUNTDOWN_SECONDS,
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    getPredictionGeneratingSecondsLeft(startedAtMs, totalSeconds),
  );

  useEffect(() => {
    const tick = () => {
      setSecondsLeft(getPredictionGeneratingSecondsLeft(startedAtMs, totalSeconds));
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [startedAtMs, totalSeconds]);

  const progress = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;
  const isAlmostDone = secondsLeft <= 0;

  if (isAlmostDone) {
    return (
      <div className="prediction-analysis-generating__almost-done" role="status" aria-live="polite">
        <div className="prediction-analysis-generating__almost-done-head">
          <Loader size="sm" className="prediction-analysis-generating__almost-done-loader" />
          <p className="prediction-analysis-generating__almost-done-title">Almost done</p>
        </div>
        <p className="prediction-analysis-generating__almost-done-copy">{PREDICTION_GENERATING_ALMOST_DONE_COPY}</p>
      </div>
    );
  }

  return (
    <div
      className="prediction-analysis-generating__timer"
      role="timer"
      aria-live="polite"
      aria-label={`${secondsLeft} seconds remaining`}
    >
      <svg className="prediction-analysis-generating__timer-ring" viewBox="0 0 72 72" aria-hidden="true">
        <circle className="prediction-analysis-generating__timer-track" cx="36" cy="36" r={TIMER_RADIUS} />
        <circle
          className="prediction-analysis-generating__timer-progress"
          cx="36"
          cy="36"
          r={TIMER_RADIUS}
          style={{
            strokeDasharray: TIMER_CIRCUMFERENCE,
            strokeDashoffset: TIMER_CIRCUMFERENCE * (1 - progress),
          }}
        />
      </svg>
      <span className="prediction-analysis-generating__timer-value">{secondsLeft}</span>
    </div>
  );
}

export default function PredictionAnalysisGeneratingStatus({
  examLabel,
  isRegenerate = false,
  startedAtMs = null,
  footerNote = null,
  variant = "compact",
  className = "",
}) {
  const eyebrow = isRegenerate ? "Regenerating report" : "Generating report";
  const title = examLabel || "your latest exam";

  return (
    <div
      className={`prediction-analysis-generating prediction-analysis-generating--${variant} ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="prediction-analysis-generating__card">
        <span className="prediction-analysis-generating__glow" aria-hidden="true" />
        <GeneratingCountdown startedAtMs={startedAtMs} />
        <p className="prediction-analysis-generating__eyebrow">{eyebrow}</p>
        <h3 className="prediction-analysis-generating__title">{title}</h3>
        <p className="prediction-analysis-generating__copy">{PREDICTION_GENERATING_COPY}</p>
        <ul className="prediction-analysis-generating__steps">
          {PREDICTION_GENERATING_STEPS.map((step) => (
            <li key={step} className="prediction-analysis-generating__step">
              <span className="prediction-analysis-generating__step-dot" aria-hidden="true" />
              {step}
            </li>
          ))}
        </ul>
        {footerNote ? <p className="prediction-analysis-generating__footer">{footerNote}</p> : null}
      </div>
    </div>
  );
}
