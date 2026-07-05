import { SparkleIcon } from "../icons";
import "../../styles/core/AiCreditBadge.scss";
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
