import { createPortal } from "react-dom";
import useSidebarCollapsed from "../../hooks/useSidebarCollapsed";
import { SIDEBAR_COLLAPSED_WIDTH } from "../../utils/sidebarWidth";
import PredictionAnalysisGeneratingStatus from "./PredictionAnalysisGeneratingStatus";

export default function PredictionAnalysisGeneratingOverlay({
  examLabel,
  isRegenerate = false,
  fullPage = false,
}) {
  const { collapsed } = useSidebarCollapsed();
  const sidebarOffset = collapsed
    ? SIDEBAR_COLLAPSED_WIDTH
    : "var(--app-sidebar-expanded-width, 16rem)";

  const card = (
    <PredictionAnalysisGeneratingStatus
      examLabel={examLabel}
      isRegenerate={isRegenerate}
      variant="overlay"
    />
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
          "--pred-sidebar-offset": sidebarOffset,
          "--pred-header-offset": "3.5rem",
        }}
        aria-hidden="true"
      />
      <div
        className="prediction-analysis__fullscreen-card"
        style={{
          "--pred-sidebar-offset": sidebarOffset,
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
