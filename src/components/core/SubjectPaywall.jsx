import { useUpgradeModal } from "../../hooks/useUpgradeModal";
import { formatCurrency } from "../../utils/currency";
import { formatValidity } from "../../utils/pricing";
import { BADGE, BADGE_VARIANTS, BTN_PRIMARY } from "../../styles/ui";

function LockIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

// Shown once a student hits the free preview limit for a subject
// (`fullLock={false}`) or in place of an entire paid section, e.g.
// Model Papers (`fullLock={true}`). "Unlock" doesn't run checkout
// itself — it opens the single shared SubjectUpgradeModal (see
// UpgradeModalProvider) with this subject pre-added to the cart, so
// the actual payment experience is identical everywhere it's
// triggered from, and a student can add other subjects to the same
// checkout instead of paying for each one separately. Only ever
// rendered when `useSubjectAccess` says a subject is actually paid
// and locked — with `paymentsEnabled: false` in paywallLimits.json,
// every subject is treated as free and this component is never
// reached at all.
export default function SubjectPaywall({ subject, pricing, fullLock = false, className = "" }) {
  const { openUpgradeModal } = useUpgradeModal();

  // Flat, undiscounted price — unlocking multiple subjects together
  // in one checkout can bring this down (see SubjectUpgradeModal),
  // but that only ever becomes known once the cart has more than one
  // subject in it, so this standalone card always shows the solo price.
  const amount = pricing ? Number(pricing.base_amount) : null;
  const subjectLabel = subject?.canonical_name || subject?.full_name || "this subject";

  return (
    <div className={`rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 p-6 text-center ${className}`}>
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-blue-600">
        <LockIcon className="h-5 w-5" />
      </div>

      <h3 className="mt-3 text-sm font-semibold text-slate-900">
        {fullLock ? `Unlock model papers for ${subjectLabel}` : "You've hit the free preview limit"}
      </h3>
      <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
        {fullLock
          ? "Model papers are assembled from this subject's full question bank — unlock the subject to view them."
          : `You've seen every free question for ${subjectLabel}. Unlock full access to see the rest, plus every model paper and archived paper.`}
      </p>

      <div className="mt-4 flex flex-col items-center gap-2">
        {amount != null ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="text-lg font-bold text-slate-900">{formatCurrency(amount, pricing.currency)}</span>
              {formatValidity(pricing.validity_days) && (
                <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>{formatValidity(pricing.validity_days)}</span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Inclusive of GST — unlock more subjects together at checkout to save more.
            </p>
          </>
        ) : (
          <span className="text-xs text-slate-400">Pricing coming soon for this subject.</span>
        )}

        <button
          type="button"
          disabled={!subject}
          onClick={() => openUpgradeModal(subject)}
          className={`${BTN_PRIMARY} w-auto px-6`}
        >
          {`Unlock ${subjectLabel}`}
        </button>
      </div>
    </div>
  );
}
