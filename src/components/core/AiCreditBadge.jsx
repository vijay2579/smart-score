import "../../styles/core/AiCreditBadge.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
      <path d="M19.5 15.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" opacity="0.7" />
    </svg>
  );
}

// A small credit pill — visible for 10s each minute, sliding up from
// the bottom, then hiding until the next cycle. Mounted once at the
// app root (see App.jsx) so it survives route changes.
export default function AiCreditBadge() {
  return (
    <div className="ai-credit-badge-shell" aria-live="polite">
      <div className="ai-credit-badge">
        <SparkleIcon className="ai-credit-badge__sparkle" />
        <span className="ai-credit-badge__label">Built using</span>
        <span className="ai-credit-badge__shimmer">Claude, Gemini, Sonnet &amp; Manus AI&apos;s</span>
      </div>
    </div>
  );
}
