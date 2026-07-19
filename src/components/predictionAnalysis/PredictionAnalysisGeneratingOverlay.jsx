import { createPortal } from "react-dom";
import Loader from "../core/Loader";
import useSidebarCollapsed from "../../hooks/useSidebarCollapsed";

const STEPS = [
  "Matching repeats with 0.93 similarity",
  "Scoring top 20, 30, and 40 study tiers",
  "Marking hits on the latest paper",
];

export default function PredictionAnalysisGeneratingOverlay({
  examLabel,
  isRegenerate = false,
  isLoading = false,
  fullPage = false,
}) {
  const { collapsed } = useSidebarCollapsed();
  const eyebrow = isLoading ? "Loading report" : isRegenerate ? "Regenerating report" : "Generating report";
  const copy = isLoading
    ? "Fetching prediction analysis for this subject."
    : "Usually 15–30 seconds. Please keep this tab open.";

  const card = (
    <div className="prediction-analysis__overlay-card">
      <span className="prediction-analysis__overlay-glow" aria-hidden="true" />
      <Loader size="lg" label="" className="prediction-analysis__overlay-loader" />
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
          "--pred-sidebar-offset": collapsed ? "3.25rem" : "16rem",
          "--pred-header-offset": "3.5rem",
        }}
        aria-hidden="true"
      />
      <div
        className="prediction-analysis__fullscreen-card"
        style={{
          "--pred-sidebar-offset": collapsed ? "3.25rem" : "16rem",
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
