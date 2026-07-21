import { buildPredictionStaleReportMessage } from "../../utils/predictionAnalysis";

export default function PredictionStaleReportBanner({ analysis }) {
  const message = buildPredictionStaleReportMessage(analysis);

  if (!message) return null;

  return (
    <div className="pred-stale-report-banner" role="status">
      <p className="pred-stale-report-banner__message">{message}</p>
    </div>
  );
}
