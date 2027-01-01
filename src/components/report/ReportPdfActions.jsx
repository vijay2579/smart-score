import AppButton from "../core/AppButton";
import "../../styles/component/SharedReport.scss";

/**
 * Replaces legacy PDF downloads with a web-only Share Link action so friends
 * receive a short preview of questions and land directly on Smart Score
 * (where AdSense slots are displayed) rather than circulating offline PDFs.
 */
export default function ReportPdfActions({ subjectName, questions = [], onShare, compact = false }) {
  if (!onShare || questions.length === 0) return null;

  return (
    <div className={`report-pdf-actions${compact ? " report-pdf-actions--compact" : ""}`}>
      <div className="report-pdf-actions__group">
        <p className="report-pdf-actions__label">Share predicted questions</p>
        <div className="report-pdf-actions__row">
          <AppButton size="sm" variant="primary" onClick={onShare}>
            Share preview link ({questions.length} questions)
          </AppButton>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          Friends see a preview of sample questions for {subjectName || "this subject"} and tap the link to read the full set on Smart Score.
        </p>
      </div>
    </div>
  );
}
