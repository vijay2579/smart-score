import { useEffect, useRef, useState } from "react";
import AppButton from "../core/AppButton";
import {
  downloadBothModelPapersPdf,
  downloadModelPaperPdf,
  downloadPredictedQuestionsPdf,
} from "../../utils/predictedQuestionsPdf";
import "../../styles/component/SharedReport.scss";

const DONE_TEXT = {
  shared: "Shared — choose \"Save to Files\" or Drive in the share sheet to keep it.",
  saved: "PDF saved.",
  downloaded: "PDF downloaded. If you don't see it, tap \"Open PDF\".",
  cancelled: "",
};

/**
 * Download buttons for a predicted question set:
 *  - Full predicted questions PDF (module-wise)
 *  - Model Paper A, Model Paper B (40 questions split 4 / 4 per module)
 *  All PDFs carry the Smart Score watermark.
 *  On phones the Android/iOS share sheet is used (works inside in-app browsers);
 *  a direct "Open PDF" link is always offered as a fallback.
 */
export default function ReportPdfActions({ subjectName, questions = [], compact = false }) {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const urls = useRef([]);
  const disabled = questions.length === 0 || Boolean(busy);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function run(key, fn) {
    setBusy(key);
    setResult(null);
    // Let the button repaint before the (synchronous) PDF build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      const out = await fn();
      if (out?.url) urls.current.push(out.url);
      setResult(out);
    } catch (error) {
      setResult({ status: "error", error });
    } finally {
      setBusy("");
    }
  }

  const statusText =
    result?.status === "error"
      ? `Couldn't save the PDF: ${result.error?.message || "unknown error"}.`
      : DONE_TEXT[result?.status] || "";

  return (
    <div className={`report-pdf-actions${compact ? " report-pdf-actions--compact" : ""}`}>
      <div className="report-pdf-actions__group">
        <p className="report-pdf-actions__label">Predicted questions</p>
        <AppButton
          size="sm"
          variant="primary"
          disabled={disabled}
          onClick={() => run("full", () => downloadPredictedQuestionsPdf({ subjectName, questions }))}
        >
          {busy === "full" ? "Preparing…" : `Download all ${questions.length || ""} questions (PDF)`}
        </AppButton>
      </div>

      <div className="report-pdf-actions__group">
        <p className="report-pdf-actions__label">Model papers (split from the 40)</p>
        <div className="report-pdf-actions__row">
          <AppButton
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => run("A", () => downloadModelPaperPdf({ subjectName, questions, paperKey: "A" }))}
          >
            {busy === "A" ? "Preparing…" : "Model Paper A (PDF)"}
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => run("B", () => downloadModelPaperPdf({ subjectName, questions, paperKey: "B" }))}
          >
            {busy === "B" ? "Preparing…" : "Model Paper B (PDF)"}
          </AppButton>
          {!compact && (
            <AppButton
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => run("AB", () => downloadBothModelPapersPdf({ subjectName, questions }))}
            >
              {busy === "AB" ? "Preparing…" : "Both papers in one PDF"}
            </AppButton>
          )}
        </div>
      </div>

      {(statusText || result?.url) && (
        <div className={`report-pdf-actions__status${result?.status === "error" ? " report-pdf-actions__status--error" : ""}`} role="status">
          {statusText && <span>{statusText}</span>}
          {result?.url && (
            <a href={result.url} target="_blank" rel="noopener" download={result.filename}>
              Open {result.filename}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
