import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { formatCurrency } from "../../utils/currency";
import { formatValidity } from "../../utils/pricing";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import AppButton from "./AppButton";
import "../../styles/core/SubjectPaywall.scss";

function LockIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function SubjectPaywall({
  subject,
  pricing,
  fullLock = false,
  variant = "limit",
  compact = false,
  className = "",
  title,
  description,
}) {
  const { openUpgradeModal } = useUpgradeModal();

  const amount = pricing ? Number(pricing.base_amount) : null;
  const subjectLabel = subjectDisplayName(subject);
  const isPreviewVariant = variant === "preview";
  const isCompact = compact === true;
  const resolvedTitle =
    title ??
    (fullLock
      ? `Unlock the predicted exam paper for ${subjectLabel}`
      : isPreviewVariant
        ? `Unlock full access to ${subjectLabel}`
        : "You've reached the free preview limit");
  const resolvedDescription =
    description ??
    (fullLock
      ? "Unlock this subject to view your predicted exam paper, the full archive, and AI reports."
      : isPreviewVariant
        ? `Free preview only. Unlock ${subjectLabel} for all questions, filters, downloads, and AI insights.`
        : `Free limit reached. Unlock ${subjectLabel} for the full bank, predicted exam paper, and premium reports.`);

  const paywallBody = isCompact ? (
    <>
      <div className="subject-paywall__icon-wrap">
        <LockIcon className="subject-paywall__icon" />
      </div>
      <h3 className="subject-paywall__title">{resolvedTitle}</h3>
      <p className="subject-paywall__desc">{resolvedDescription}</p>
    </>
  ) : (
    <div className="subject-paywall__head">
      <div className="subject-paywall__icon-wrap">
        <LockIcon className="subject-paywall__icon" />
      </div>
      <div className="subject-paywall__copy">
        <span className="subject-paywall__badge">Premium unlock</span>
        <h3 className="subject-paywall__title">{resolvedTitle}</h3>
        <p className="subject-paywall__desc">{resolvedDescription}</p>
      </div>
    </div>
  );

  return (
    <div
      className={`subject-paywall${
        isCompact ? " subject-paywall--compact" : " subject-paywall--prominent"
      } ${className}`.trim()}
      role="region"
      aria-label={`Unlock ${subjectLabel}`}
    >
      {paywallBody}

      <div className="subject-paywall__pricing">
        {amount != null ? (
          <>
            <div className="subject-paywall__price-row">
              <span className="subject-paywall__price">{formatCurrency(amount, pricing.currency)}</span>
              {formatValidity(pricing.validity_days) && (
                <span className="subject-paywall__validity">{formatValidity(pricing.validity_days)}</span>
              )}
            </div>
            <p className="subject-paywall__gst">GST included · bundle subjects at checkout to save.</p>
          </>
        ) : (
          <span className="subject-paywall__pending">Pricing coming soon for this subject.</span>
        )}

        <AppButton
          type="button"
          fullWidth
          disabled={!subject}
          onClick={() => openUpgradeModal(subject)}
          className="subject-paywall__cta"
        >
          {isCompact ? `Unlock ${subjectLabel}` : "Unlock now"}
        </AppButton>
      </div>
    </div>
  );
}
