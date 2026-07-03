import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../hooks/useAuth";
import { useRazorpayCheckout } from "../../hooks/useRazorpayCheckout";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useGetMyUnlockedSubjectsQuery, useLazyGetSubjectOptionsQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import { formatCurrency } from "../../utils/currency";
import { BADGE, BADGE_VARIANTS, BTN_PRIMARY, EMPTY_STATE, FORM_LABEL } from "../../styles/ui";

function subjectLabel(subject) {
  return subject?.canonical_name ?? "";
}

function subjectDescription(subject) {
  return subject?.full_name ?? "";
}

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function CheckIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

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

// One line item in the cart: resolves its own price/access
// independently (the same `useSubjectAccess` every paywall uses) and
// reports the result up to the parent's `priceMap` so the order
// summary can total every row without the parent having to know how
// pricing/access work.
function CartLineItem({ subject, onRemove, onStatusChange, purchaseStatus, disabled }) {
  const { isPaidSubject, hasAccess, pricing, isLoading } = useSubjectAccess(subject.id);

  const amount = pricing ? Math.max(Number(pricing.base_amount) - Number(pricing.discount_amount || 0), 0) : null;
  const hasDiscount = pricing && Number(pricing.discount_amount) > 0;
  const alreadyUnlocked = isPaidSubject && hasAccess;
  const isFree = !isPaidSubject;
  const needsPayment = isPaidSubject && !hasAccess;
  const currency = pricing?.currency ?? "INR";

  useEffect(() => {
    onStatusChange(subject.id, { isLoading, needsPayment, amount: needsPayment ? amount : 0, currency });
  }, [subject.id, isLoading, needsPayment, amount, currency, onStatusChange]);

  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{subject.canonical_name}</p>
        <p className="truncate text-xs text-slate-500">{subject.full_name}</p>
        <div className="mt-1">
          {purchaseStatus === "processing" && (
            <span className="text-xs font-medium text-blue-600">Waiting for payment…</span>
          )}
          {purchaseStatus === "paid" && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
              <CheckIcon className="h-3 w-3" /> Paid
            </span>
          )}
          {purchaseStatus === "cancelled" && <span className="text-xs font-medium text-red-600">Not completed</span>}
          {!purchaseStatus && isLoading && <span className="text-xs text-slate-400">Checking access…</span>}
          {!purchaseStatus && !isLoading && alreadyUnlocked && (
            <span className="text-xs font-medium text-green-600">Already unlocked</span>
          )}
          {!purchaseStatus && !isLoading && isFree && <span className="text-xs text-slate-400">Free subject</span>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {!isLoading && needsPayment && amount != null && (
          <div className="text-right">
            <p className="text-sm font-bold text-slate-900">{formatCurrency(amount, currency)}</p>
            {hasDiscount && (
              <p className="text-[11px] text-slate-400 line-through">{formatCurrency(pricing.base_amount, currency)}</p>
            )}
          </div>
        )}
        {!isLoading && needsPayment && amount == null && <span className="text-xs text-slate-400">TBD</span>}

        <button
          type="button"
          onClick={() => onRemove(subject.id)}
          disabled={disabled}
          aria-label={`Remove ${subject.canonical_name}`}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

// The single, shared checkout surface for unlocking subjects —
// mounted once by UpgradeModalProvider and opened via
// `useUpgradeModal().openUpgradeModal(subject)` from anywhere
// (Sidebar's generic "Upgrade", Header/PaperPicker's contextual
// "Unlock", SubjectPaywall's paywall cards, ...) so the actual
// payment experience always looks and behaves identically no matter
// where a student triggers it. `initialSubject`, when given, is added
// to the cart up front — the search box is still there to add more.
//
// Razorpay itself has no notion of a multi-item cart, so "checking
// out" still opens one Checkout.js popup per paid subject, back to
// back — this modal's job is giving the student one clear, consistent
// view of everything they're about to pay for (and its total) up
// front, with each line item's live status as it works through them.
export default function SubjectUpgradeModal({ initialSubject = null, onClose }) {
  const { profile } = useAuth();
  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();
  const { data: unlockedSubjects = [] } = useGetMyUnlockedSubjectsQuery(profile?.id, { skip: !profile?.id });
  const [selectedSubjects, setSelectedSubjects] = useState(() => (initialSubject ? [initialSubject] : []));
  const [priceMap, setPriceMap] = useState({});
  const [purchaseStatus, setPurchaseStatus] = useState({});
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const { unlockSubject, error, clearError } = useRazorpayCheckout();

  const fetchOptions = useCallback(
    async (search) => {
      if (!profile?.branch_id) return [];
      try {
        const results = await fetchSubjectOptions({ branchId: profile.branch_id, search }).unwrap();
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
        existing.currency === info.currency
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
    setPurchaseStatus((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== subjectId)));
  }

  const payableSubjects = selectedSubjects.filter((s) => priceMap[s.id]?.needsPayment);
  const remainingToPay = payableSubjects.filter((s) => purchaseStatus[s.id] !== "paid");
  const anyLoading = selectedSubjects.some((s) => priceMap[s.id]?.isLoading);
  const currency = priceMap[payableSubjects[0]?.id]?.currency ?? "INR";
  const totalAmount = payableSubjects.reduce((sum, s) => sum + (priceMap[s.id]?.amount ?? 0), 0);
  const allPaid = payableSubjects.length > 0 && remainingToPay.length === 0;

  async function handleCheckoutAll() {
    setIsProcessingQueue(true);
    for (const subj of remainingToPay) {
      setPurchaseStatus((prev) => ({ ...prev, [subj.id]: "processing" }));
      let succeeded = false;
      clearError();
      await unlockSubject(subj, {
        onSuccess: () => {
          succeeded = true;
        },
      });
      setPurchaseStatus((prev) => ({ ...prev, [subj.id]: succeeded ? "paid" : "cancelled" }));
      if (!succeeded) break;
    }
    setIsProcessingQueue(false);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isProcessingQueue) onClose();
      }}
    >
      <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl max-h-[95vh] md:max-h-[90vh]">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white">
              <LockIcon className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Unlock subjects</h2>
              <p className="text-xs text-slate-500">6 months access per subject, inclusive of GST.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessingQueue}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          <div className="min-h-0 flex-1 p-4 sm:p-6 md:basis-3/5 md:overflow-y-auto">
            <label className={`${FORM_LABEL} block`}>
              Add a subject
              <SearchableSelect
                key={selectedSubjects.length}
                displayValue=""
                onChange={handleAdd}
                fetchOptions={fetchOptions}
                getOptionKey={(option) => option.id}
                getOptionLabel={subjectLabel}
                getOptionDescription={subjectDescription}
                placeholder="Search subjects by name"
                disabled={isProcessingQueue}
                className="mt-1.5"
              />
            </label>

            {!profile?.branch_id && (
              <p className="mt-3 text-xs text-slate-500">
                Your branch isn&apos;t set yet — update it from &quot;My details&quot; to see your subjects.
              </p>
            )}

            {selectedSubjects.length === 0 ? (
              <div className={`${EMPTY_STATE} mt-5`}>Search above and add every subject you want to unlock.</div>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {selectedSubjects.map((subject) => (
                  <CartLineItem
                    key={subject.id}
                    subject={subject}
                    onRemove={handleRemove}
                    onStatusChange={handlePriceInfo}
                    purchaseStatus={purchaseStatus[subject.id]}
                    disabled={isProcessingQueue}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-200 bg-slate-50 p-4 sm:p-6 md:w-2/5 md:basis-2/5 md:overflow-y-auto md:border-l md:border-t-0">
            <h3 className="text-sm font-semibold text-slate-900">Order summary</h3>

            {selectedSubjects.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Your total will show up here once you add a subject.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-1.5">
                  {payableSubjects.map((subject) => (
                    <li key={subject.id} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="truncate">{subject.canonical_name}</span>
                      <span className="shrink-0 font-medium text-slate-900">
                        {priceMap[subject.id]?.amount != null
                          ? formatCurrency(priceMap[subject.id].amount, priceMap[subject.id].currency)
                          : "—"}
                      </span>
                    </li>
                  ))}
                  {selectedSubjects.length > payableSubjects.length && (
                    <li className="text-xs text-slate-400">
                      {selectedSubjects.length - payableSubjects.length} subject
                      {selectedSubjects.length - payableSubjects.length > 1 ? "s" : ""} already free or unlocked.
                    </li>
                  )}
                </ul>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
                  <span className="text-sm font-semibold text-slate-900">Total</span>
                  <span className="text-2xl font-extrabold text-slate-900">
                    {anyLoading ? "…" : formatCurrency(totalAmount, currency)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">Inclusive of GST — no hidden fees.</p>

                {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

                {allPaid ? (
                  <div className={`${BADGE} ${BADGE_VARIANTS.green} mt-4 w-full justify-center py-2 text-sm`}>
                    <CheckIcon className="h-3.5 w-3.5" /> All set — you&apos;re unlocked.
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={payableSubjects.length === 0 || anyLoading || isProcessingQueue}
                    onClick={handleCheckoutAll}
                    className={`${BTN_PRIMARY} mt-4`}
                  >
                    {isProcessingQueue
                      ? "Processing…"
                      : payableSubjects.length === 0
                        ? "Nothing to pay for yet"
                        : `Pay ${formatCurrency(totalAmount, currency)}`}
                  </button>
                )}
                {!allPaid && payableSubjects.length > 1 && (
                  <p className="mt-2 text-center text-[11px] text-slate-400">
                    You&apos;ll confirm payment for each subject one after another.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
