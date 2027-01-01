import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "../core/AppButton";
import { CloseIcon } from "../icons";
import { useToast } from "../../context/ToastContext";
import {
  createReportShareLink,
  fetchSharedReport,
  reportShareUrl,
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
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleCopy() {
    if (!shareText || !share) return;
    const ok = await copyText(shareText);
    showToast(ok ? "Link copied — paste it in any chat" : "Couldn't copy automatically.", ok ? undefined : { type: "error" });
  }

  const message = share
    ? [
        `${share.subjectName} – ${share.count} VTU Predicted Questions:`,
        ...(share.sampleQuestions || []).map((q, i) => `Q${i + 1}. ${q}`),
      ].join("\n")
    : "";
  const shareText = url ? `${message}\n${url}` : "";

  function handleWhatsApp() {
    if (!url || !shareText || !share) return;
    const target = new URL("https://wa.me/");
    target.searchParams.set("text", shareText);
    window.open(target.href, "_blank", "noopener,noreferrer");
  }

  return createPortal(
    <div
      className="share-dialog__backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
        <div className="share-dialog__head">
          <h2 id="share-dialog-title" className="share-dialog__title">
            {share ? `Share ${share.count} predicted questions` : "Share predicted questions"}
          </h2>
          <button type="button" className="share-dialog__close" onClick={onClose} aria-label="Close">
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="share-dialog__text">Friends see a few questions preview and land on smart-score.in.</p>

        {loading ? (
          <p className="share-dialog__text share-dialog__muted">Creating link…</p>
        ) : url && share ? (
          <div className="share-dialog__row">
            <AppButton size="sm" onClick={handleWhatsApp}>Share on WhatsApp</AppButton>
            <AppButton size="sm" variant="secondary" onClick={handleCopy}>Copy link</AppButton>
          </div>
        ) : null}

        {error && <p className="share-dialog__error" role="alert">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
