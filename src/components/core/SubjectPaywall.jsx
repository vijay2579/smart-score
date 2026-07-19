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
  className = "",
  title,
  description,
}) {
  const { openUpgradeModal } = useUpgradeModal();

  const amount = pricing ? Number(pricing.base_amount) : null;
  const subjectLabel = subjectDisplayName(subject);
  const resolvedTitle =
    title ??
    (fullLock ? `Unlock model papers for ${subjectLabel}` : "You've hit the free preview limit");
  const resolvedDescription =
    description ??
    (fullLock
      ? "Model papers are assembled from this subject's full question bank — unlock the subject to view them."
      : `You've seen every free question for ${subjectLabel}. Unlock full access to see the rest, plus every model paper and archived paper.`);

  return (
    <div className={`subject-paywall ${className}`.trim()}>
      <div className="subject-paywall__icon-wrap">
        <LockIcon className="subject-paywall__icon" />
      </div>

      <h3 className="subject-paywall__title">{resolvedTitle}</h3>
      <p className="subject-paywall__desc">{resolvedDescription}</p>

      <div className="subject-paywall__pricing">
        {amount != null ? (
          <>
            <div className="subject-paywall__price-row">
              <span className="subject-paywall__price">{formatCurrency(amount, pricing.currency)}</span>
              {formatValidity(pricing.validity_days) && (
                <span className="subject-paywall__validity">{formatValidity(pricing.validity_days)}</span>
              )}
            </div>
            <p className="subject-paywall__gst">Inclusive of GST — bundle more subjects at checkout to save more.</p>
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
          {`Unlock ${subjectLabel}`}
        </AppButton>
      </div>
    </div>
  );
}
