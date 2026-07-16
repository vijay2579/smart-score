import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { useRazorpayCheckout } from "../../hooks/useRazorpayCheckout";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useGetDiscountTiersQuery, useGetMyUnlockedSubjectsQuery, useLazyGetSubjectOptionsQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import { formatPaymentAmount } from "../../utils/currency";
import { formatValidity, nextTierFor, tierPercentFor } from "../../utils/pricing";
import PaymentProcessingOverlay from "./PaymentProcessingOverlay";
import AppButton from "./AppButton";
import SubjectLines from "./SubjectLines";
import LegalLinkButton from "../legal/LegalLinkButton";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/SubjectUpgradeModal.scss";

// Students recognize subjects by name, not by their internal code
// (e.g. "BE-CN") — so the real name is the primary label shown both in
// the dropdown list and as the committed selection, with the code as a
// secondary hint (only when it actually differs from the name).
function subjectLabel(subject) {
  return subject?.full_name?.trim() || subject?.canonical_name?.trim() || "";
}

function subjectDescription(subject) {
  const code = subject?.canonical_name?.trim();
  const name = subject?.full_name?.trim();
  return code && name && code !== name ? code : "";
}

function CloseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function CheckIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function LockIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function ShieldIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

const PERKS = ["All top questions", "Model papers", "Full paper archive"];

function CartLineItem({ subject, onRemove, onStatusChange, paymentStatus, disabled }) {
  const { isPaidSubject, hasAccess, pricing, isLoading } = useSubjectAccess(subject.id);

  const amount = pricing ? Number(pricing.base_amount) : null;
  const alreadyUnlocked = isPaidSubject && hasAccess;
  const isFree = !isPaidSubject;
  const needsPayment = isPaidSubject && !hasAccess;
  const currency = pricing?.currency ?? "INR";

  useEffect(() => {
    onStatusChange(subject.id, { isLoading, needsPayment, amount: needsPayment ? amount : 0, currency, validityDays: pricing?.validity_days ?? null });
  }, [subject.id, isLoading, needsPayment, amount, currency, pricing, onStatusChange]);

  const showPaid = needsPayment && paymentStatus === "paid";
  const showProcessing = needsPayment && paymentStatus === "processing";

  let statusClass = "checkout-cart-item__status--muted";
  let statusContent = null;

  if (showProcessing) {
    statusClass = "checkout-cart-item__status--processing";
    statusContent = "Waiting for payment…";
  } else if (showPaid) {
    statusClass = "checkout-cart-item__status--paid";
    statusContent = (
      <>
        <CheckIcon className="h-3 w-3" /> Paid
      </>
    );
  } else if (isLoading) {
    statusContent = "Checking access…";
  } else if (alreadyUnlocked) {
    statusClass = "checkout-cart-item__status--paid";
    statusContent = "Already unlocked";
  } else if (isFree) {
    statusClass = "checkout-cart-item__status--free";
    statusContent = "Free subject";
  }

  return (
    <li className="checkout-cart-item">
      <div className="checkout-cart-item__main">
        <SubjectLines
          subject={subject}
          codeClassName="checkout-cart-item__code"
          nameClassName="checkout-cart-item__name"
        />

        {!isLoading && needsPayment && formatValidity(pricing?.validity_days) && (
          <p className="checkout-modal__callout checkout-modal__callout--access">
            {formatValidity(pricing.validity_days)}
          </p>
        )}

        {statusContent && <div className={`checkout-cart-item__status ${statusClass}`}>{statusContent}</div>}
      </div>

      <div className="checkout-cart-item__trailing">
        {!isLoading && needsPayment && amount != null && (
          <span className="checkout-cart-item__amount">{formatPaymentAmount(amount, currency)}</span>
        )}
        {!isLoading && needsPayment && amount == null && (
          <span className="checkout-cart-item__status checkout-cart-item__status--muted">TBD</span>
        )}
        <button
          type="button"
          onClick={() => onRemove(subject.id)}
          disabled={disabled}
          aria-label={`Remove ${subject.canonical_name}`}
          className="checkout-cart-item__remove"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

export default function SubjectUpgradeModal({ initialSubject = null, onClose }) {
  const { profile } = useAuth();
  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();
  const { data: unlockedSubjects = [] } = useGetMyUnlockedSubjectsQuery(profile?.id, { skip: !profile?.id });
  const { data: tiers = [] } = useGetDiscountTiersQuery();
  const [selectedSubjects, setSelectedSubjects] = useState(() => (initialSubject ? [initialSubject] : []));
  const [priceMap, setPriceMap] = useState({});
  const [paymentStatus, setPaymentStatus] = useState("idle");
  const { unlockSubjects, status: checkoutStatus, error, clearError } = useRazorpayCheckout();
  const isProcessing = paymentStatus === "processing";
  const isVerifying = checkoutStatus === "verifying";

  const fetchOptions = useCallback(
    async (search) => {
      if (!profile?.branch_id) return [];
      try {
        const results = await fetchSubjectOptions({
          branchId: profile.branch_id,
          programId: profile.program_id,
          search,
        }).unwrap();
        const alreadyAdded = new Set(selectedSubjects.map((s) => s.id));
        const alreadyUnlocked = new Set(unlockedSubjects.map((u) => u.subject_id));
        return results.filter((option) => !alreadyAdded.has(option.id) && !alreadyUnlocked.has(option.id));
      } catch (err) {
        console.error("Failed to load subjects", err);
        return [];
      }
    },
    [fetchSubjectOptions, profile, selectedSubjects, unlockedSubjects],
  );

  const handlePriceInfo = useCallback((subjectId, info) => {
    setPriceMap((prev) => {
      const existing = prev[subjectId];
      if (
        existing &&
        existing.isLoading === info.isLoading &&
        existing.needsPayment === info.needsPayment &&
        existing.amount === info.amount &&
        existing.currency === info.currency &&
        existing.validityDays === info.validityDays
      ) {
        return prev;
      }
      return { ...prev, [subjectId]: info };
    });
  }, []);

  function handleAdd(option) {
    if (!option) return;
    setSelectedSubjects((prev) => (prev.some((s) => s.id === option.id) ? prev : [...prev, option]));
  }

  function handleRemove(subjectId) {
    setSelectedSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    setPriceMap((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== subjectId)));
  }

  const payableSubjects = selectedSubjects.filter((s) => priceMap[s.id]?.needsPayment);
  const anyLoading = selectedSubjects.some((s) => priceMap[s.id]?.isLoading);
  const currency = priceMap[payableSubjects[0]?.id]?.currency ?? "INR";
  const subtotal = payableSubjects.reduce((sum, s) => sum + (priceMap[s.id]?.amount ?? 0), 0);
  const allPaid = payableSubjects.length > 0 && paymentStatus === "paid";
  const discountPercent = tierPercentFor(payableSubjects.length, tiers);
  const discountAmount = Math.round(((subtotal * discountPercent) / 100) * 100) / 100;
  const totalAmount = Math.max(subtotal - discountAmount, 0);
  const upsellTier = nextTierFor(payableSubjects.length, tiers);

  async function handleCheckoutAll() {
    setPaymentStatus("processing");
    clearError();
    let succeeded = false;
    await unlockSubjects(payableSubjects, {
      onSuccess: () => {
        succeeded = true;
      },
    });
    if (succeeded) {
      onClose();
      return;
    }
    setPaymentStatus("idle");
  }

  return createPortal(
    <>
      {isVerifying && (
        <PaymentProcessingOverlay
          label="Confirming your payment…"
          detail="Please wait while we unlock your subjects. This usually takes a few seconds."
        />
      )}
    <div
      className="checkout-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isProcessing) onClose();
      }}
    >
      <div className="checkout-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <header className="checkout-modal__header">
          <h2 id="checkout-title" className="checkout-modal__header-title">
            <LockIcon className="checkout-modal__header-title-icon" />
            Unlock your subjects
          </h2>
          <button type="button" onClick={onClose} disabled={isProcessing} aria-label="Close" className="checkout-modal__close">
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        <div className="checkout-modal__body">
          <div className="checkout-modal__cart">
            <div className="checkout-modal__perks">
              {PERKS.map((perk) => (
                <span key={perk} className="checkout-modal__perk">
                  {perk}
                </span>
              ))}
            </div>

            <label className="checkout-modal__search-label">
              Add subjects to your cart
              <div className="checkout-modal__search-wrap">
                <SearchableSelect
                  key={selectedSubjects.length}
                  displayValue=""
                  onChange={handleAdd}
                  fetchOptions={fetchOptions}
                  getOptionKey={(option) => option.id}
                  getOptionLabel={subjectLabel}
                  getOptionDescription={subjectDescription}
                  placeholder="Search by subject name…"
                  disabled={isProcessing}
                  className={`${FORM_INPUT} checkout-modal__search-input`}
                />
              </div>
            </label>

            {!profile?.branch_id && (
              <p className="checkout-modal__hint">
                Your branch isn&apos;t set yet — update it from Profile to see your subjects.
              </p>
            )}

            {selectedSubjects.length === 0 ? (
              <div className="checkout-modal__empty">Search above and add every subject you want to unlock.</div>
            ) : (
              <ul className="checkout-modal__cart-list">
                {selectedSubjects.map((subject) => (
                  <CartLineItem
                    key={subject.id}
                    subject={subject}
                    onRemove={handleRemove}
                    onStatusChange={handlePriceInfo}
                    paymentStatus={paymentStatus}
                    disabled={isProcessing}
                  />
                ))}
              </ul>
            )}
          </div>

          <aside className="checkout-modal__summary">
            <div className="checkout-modal__summary-glow" aria-hidden="true" />
            <div className="checkout-modal__summary-inner">
              <div className="checkout-modal__summary-banner">
                <h3 className="checkout-modal__summary-title">Order summary</h3>
                {payableSubjects.length > 0 && (
                  <span className="checkout-modal__summary-count">
                    {payableSubjects.length} item{payableSubjects.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>

            {selectedSubjects.length === 0 ? (
              <p className="checkout-modal__summary-empty">Your total appears here once you add a subject.</p>
            ) : (
              <>
                {(discountPercent > 0 || selectedSubjects.length > payableSubjects.length) && (
                  <div className="checkout-modal__summary-card">
                    {discountPercent > 0 && (
                      <div className="checkout-modal__discount-block">
                        <div className="checkout-modal__discount-row">
                          <span>Subtotal</span>
                          <span>{formatPaymentAmount(subtotal, currency)}</span>
                        </div>
                        <div className="checkout-modal__discount-row">
                          <span>Bundle discount ({discountPercent}%)</span>
                          <span className="checkout-modal__discount-amount">
                            −{formatPaymentAmount(discountAmount, currency)}
                          </span>
                        </div>
                      </div>
                    )}
                    {selectedSubjects.length > payableSubjects.length && (
                      <p className="checkout-modal__line-note">
                        {selectedSubjects.length - payableSubjects.length} subject
                        {selectedSubjects.length - payableSubjects.length > 1 ? "s" : ""} already free or unlocked.
                      </p>
                    )}
                  </div>
                )}

                <div className="checkout-modal__total-box">
                  <div className="checkout-modal__total-row">
                    <span className="checkout-modal__total-label">Total due</span>
                    <span className="checkout-modal__total-amount">{anyLoading ? "…" : formatPaymentAmount(totalAmount, currency)}</span>
                  </div>
                  <p className="checkout-modal__gst-note">Inclusive of GST — no hidden fees.</p>
                </div>

                {upsellTier && (
                  <p className="checkout-modal__callout checkout-modal__callout--upsell">
                    Add {upsellTier.minSubjects - payableSubjects.length} more subject
                    {upsellTier.minSubjects - payableSubjects.length > 1 ? "s" : ""} to save {upsellTier.discountPercent}%
                  </p>
                )}

                {error && <p className="checkout-modal__error">{error}</p>}

                {allPaid ? (
                  <div className="checkout-modal__paid">
                    <CheckIcon className="h-4 w-4" />
                    All set — you&apos;re unlocked.
                  </div>
                ) : (
                  <AppButton
                    type="button"
                    fullWidth
                    disabled={payableSubjects.length === 0 || anyLoading || isProcessing}
                    onClick={handleCheckoutAll}
                    className="checkout-modal__pay-btn"
                  >
                    {isProcessing
                      ? "Processing…"
                      : payableSubjects.length === 0
                        ? "Add subjects to continue"
                        : `Pay ${formatPaymentAmount(totalAmount, currency)}`}
                  </AppButton>
                )}

                {!allPaid && payableSubjects.length > 1 && (
                  <p className="checkout-modal__pay-note">One payment unlocks all {payableSubjects.length} subjects together.</p>
                )}

                <p className="checkout-modal__secure">
                  <ShieldIcon className="checkout-modal__secure-icon" />
                  Secured by Razorpay
                </p>

                <p className="checkout-modal__legal">
                  By paying, you agree to our <LegalLinkButton doc="terms">Terms</LegalLinkButton> and{" "}
                  <LegalLinkButton doc="refund">Refund Policy</LegalLinkButton>.
                </p>
              </>
            )}
            </div>
          </aside>
        </div>
      </div>
    </div>
    </>,
    document.body,
  );
}
