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

function formatShareExpiry(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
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
      try {
        // Re-creating is idempotent: the RPC re-uses an existing token.
        const token = await createReportShareLink(reportId);
        const shared = await fetchSharedReport(token);
        if (cancelled) return;
        if (shared) {
          setUrl(reportShareUrl(token));
          setShare({
            subjectName: shared.subjectName,
            count: shared.questionCount || shared.questions.length || 40,
            expiresAt: shared.shareExpiresAt,
          });
        }
        else setError("This report can no longer be shared (expired).");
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
    const ok = await copyText(url);
    if (ok) showToast("Share link copied");
    else showToast("Couldn't copy automatically — long-press the link to copy it.", { type: "error" });
  }

  const shareExpired = Boolean(share?.expiresAt && new Date(share.expiresAt).getTime() <= Date.now());
  const message = share
    ? `🎯 ${share.subjectName} – ${share.count} Predicted Questions (VTU)\nTop questions module-wise from past papers, plus 2 model papers (A & B).\nFree preview — sign in to see all 👇`
    : "";
  const shareText = url ? `${message}\n${url}` : "";

  function handleWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  }

  async function handleCopyMessage() {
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
          Anyone with this link sees a preview (2 questions per module) and a sign-in prompt. Signed-in
          students on Smart Score see all the questions and can download the PDFs. Links stop working
          24 hours after they are created — share a new link after that.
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
                    Module-wise top {share.count} predicted questions from VTU past papers, with 2 model papers. Free preview — log in to see all.
                  </p>
                  <p className="share-dialog__preview-domain">smtscore</p>
                </div>
              </div>
            )}
            <div className="share-dialog__link">
              <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Share link" />
              <AppButton size="sm" onClick={handleCopy}>Copy link</AppButton>
            </div>
            {share?.expiresAt && !shareExpired ? (
              <p className="share-dialog__text share-dialog__muted">
                This link expires on {formatShareExpiry(share.expiresAt)} (24 hours after it was created).
              </p>
            ) : null}
            <div className="share-dialog__row">
              <AppButton size="sm" variant="secondary" onClick={handleWhatsApp}>Share on WhatsApp</AppButton>
              <AppButton size="sm" variant="outline" onClick={handleCopyMessage}>Copy message + link</AppButton>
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
