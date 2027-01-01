import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import { useToast } from "../../context/ToastContext";
import {
  createReportShareLink,
  fetchSharedReport,
  reportShareUrl,
  revokeReportShareLink,
} from "../../utils/reportShare";
import { isValidReportId } from "../../utils/shareValidation";
import "../../styles/component/SharedReport.scss";

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }
}

export default function ShareReportDialog({ reportId, onClose }) {
  const { showToast } = useToast();
  const [url, setUrl] = useState("");
  const [share, setShare] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function checkExisting() {
      if (!isValidReportId(reportId)) {
        setError("This report cannot be shared.");
        setLoading(false);
        return;
      }
      try {
        // Re-creating is idempotent: the RPC re-uses an existing token.
        const token = await createReportShareLink(reportId);
        const shared = await fetchSharedReport(token);
        if (cancelled) return;
        if (shared && shared.reportId.toLowerCase() === reportId.toLowerCase() && !shared.locked) {
          setUrl(reportShareUrl(token));
          const sampleQuestions = (shared.questions || [])
            .slice(0, 2)
            .map((q) => String(q?.question_text || "").replace(/\s+/g, " ").trim())
            .filter(Boolean)
            .map((text) => (text.length > 95 ? `${text.slice(0, 95)}…` : text));
          setShare({
            subjectName: shared.subjectName,
            count: shared.questionCount || shared.questions.length || 40,
            sampleQuestions,
          });
        }
        else setError("This report is unavailable for sharing.");
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not create a share link.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    checkExisting();
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && !working) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, working]);

  async function handleCopy() {
    if (!url || !share) return;
    const ok = await copyText(url);
    if (ok) showToast("Share link copied");
    else showToast("Couldn't copy automatically — long-press the link to copy it.", { type: "error" });
  }

  const message = share
    ? [
        `${share.subjectName} – ${share.count} VTU Predicted Questions on Smart Score:`,
        ...(share.sampleQuestions || []).map((q, i) => `Q${i + 1}. ${q}`),
        `View all ${share.count} questions on Smart Score:`,
      ].join("\n")
    : "";
  const shareText = url ? `${message}\n${url}` : "";

  function handleWhatsApp() {
    if (!url || !shareText || !share) return;
    const target = new URL("https://wa.me/");
    target.searchParams.set("text", shareText);
    window.open(target.href, "_blank", "noopener,noreferrer");
  }

  async function handleCopyMessage() {
    if (!shareText || !share) return;
    const ok = await copyText(shareText);
    showToast(ok ? "Message + link copied — paste it in WhatsApp, Telegram or any chat" : "Couldn't copy automatically — long-press the link to copy it.", ok ? undefined : { type: "error" });
  }

  async function handleStop() {
    setWorking(true);
    setError("");
    try {
      await revokeReportShareLink(reportId);
      showToast("Sharing stopped. The old link no longer works.");
      onClose();
    } catch (err) {
      setError(err.message || "Could not stop sharing.");
    } finally {
      setWorking(false);
    }
  }

  return createPortal(
    <div
      className="share-dialog__backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !working) onClose();
      }}
    >
      <div className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
        <h2 id="share-dialog-title" className="share-dialog__title">Share predicted questions</h2>
        <p className="share-dialog__text">
          Anyone with this link sees a limited preview. Opening it takes them to the shared page in Smart Score;
          signing in is required to view the full report. This shares a link only—no PDFs or question papers are
          attached or downloaded. The current report link contains questions only, not model-answer text. It has
          no automatic expiry; anyone with the link can access it until you stop sharing. The shared report remains
          available beyond its normal report-history window while sharing is active.
        </p>

        {loading ? (
          <p className="share-dialog__text share-dialog__muted">Creating link…</p>
        ) : url ? (
          <>
            {share && (
              <div className="share-dialog__preview" aria-label="Link preview">
                <img src="/og/share-predicted.png" alt="" />
                <div className="share-dialog__preview-body">
                  <p className="share-dialog__preview-title">{share.subjectName} · {share.count} Predicted Questions</p>
                  <p className="share-dialog__preview-desc">
                    Preview selected questions, then open the shared report in Smart Score. Sign in to view the full set.
                  </p>
                  <p className="share-dialog__preview-domain">www.smart-score.in</p>
                </div>
              </div>
            )}
            <div className="share-dialog__link">
              <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Share link" />
              <AppButton size="sm" disabled={!share} onClick={handleCopy}>Copy link</AppButton>
            </div>
            <div className="share-dialog__row">
              <AppButton size="sm" variant="secondary" disabled={!share} onClick={handleWhatsApp}>Share on WhatsApp</AppButton>
              <AppButton size="sm" variant="outline" disabled={!share} onClick={handleCopyMessage}>Copy message + link</AppButton>
            </div>
          </>
        ) : null}

        {error && <p className="share-dialog__error" role="alert">{error}</p>}

        <div className="share-dialog__actions">
          {url && (
            <AppButton variant="danger" size="sm" disabled={working} onClick={handleStop}>
              {working ? "Working…" : "Stop sharing"}
            </AppButton>
          )}
          <AppButton variant="secondary" size="sm" disabled={working} onClick={onClose}>Done</AppButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
