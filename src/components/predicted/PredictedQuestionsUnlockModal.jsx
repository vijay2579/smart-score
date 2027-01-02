import { PREDICTED_ANSWERS_VISIBLE } from "../../utils/predictedFeatures";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROUTES } from "../../routes/paths";
import {
  useCreatePredictedPaymentOrderMutation,
  useSubmitPredictedQrRequestMutation,
  useVerifyPredictedPaymentMutation,
} from "../../store/contentApi";
import { getErrorMessage, openRazorpayCheckout } from "../../utils/razorpayCheckout";
import { subjectDisplayName } from "../../utils/subjectDisplay";

function formatInr(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

function sanitizeWhatsappNumber(raw) {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export default function PredictedQuestionsUnlockModal({
  open,
  onClose,
  subject,
  initialTier = "questions_with_answers",
  settings,
  access,
  onUnlocked,
}) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const questionsOnlyPaywallEnabled = settings?.questionsOnlyPaywallEnabled ?? true;
  const answersPaywallEnabled = settings?.answersPaywallEnabled ?? true;
  const questionsOnlyAmount = Number(settings?.questionsOnlyAmount ?? 99);
  const questionsWithAnswersAmount = Number(settings?.questionsWithAnswersAmount ?? 249);
  const validityDays = Number(settings?.validityDays ?? 180);
  const guaranteeMarks = Number(settings?.refundGuaranteeMarks ?? 110);
  const guaranteeTotal = Number(settings?.refundGuaranteeTotalMarks ?? 200);
  const refundHours = Number(settings?.refundWindowHours ?? 24);
  const refundGuaranteeVisible = settings?.refundGuaranteeVisible !== false;

  const hasQuestionsAccess = Boolean(access?.hasQuestionsAccess);
  const hasAnswersAccess = Boolean(access?.hasAnswersAccess);
  const isUpgradeFromQuestions = hasQuestionsAccess && !hasAnswersAccess && access?.activeTier === "questions";

  const showQuestionsOnlyOption = questionsOnlyPaywallEnabled && !hasQuestionsAccess;
  const showAnswersOption = PREDICTED_ANSWERS_VISIBLE && answersPaywallEnabled && !hasAnswersAccess;

  const defaultTier = useMemo(() => {
    if (initialTier === "questions" && showQuestionsOnlyOption) return "questions";
    if (initialTier === "questions_with_answers" && showAnswersOption) return "questions_with_answers";
    if (showAnswersOption) return "questions_with_answers";
    return "questions";
  }, [initialTier, showAnswersOption, showQuestionsOnlyOption]);

  const [selectedTier, setSelectedTier] = useState(defaultTier);
  const [prevOpenKey, setPrevOpenKey] = useState(`${open}:${defaultTier}`);
  const [paymentTab, setPaymentTab] = useState("razorpay");
  const [upiReference, setUpiReference] = useState("");
  const [studentNote, setStudentNote] = useState("");
  const [qrSubmittedOrder, setQrSubmittedOrder] = useState(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [createOrder] = useCreatePredictedPaymentOrderMutation();
  const [verifyPayment] = useVerifyPredictedPaymentMutation();
  const [submitQrRequest, { isLoading: isSubmittingQr }] = useSubmitPredictedQrRequestMutation();

  const openKey = `${open}:${defaultTier}`;
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (open) {
      setSelectedTier(defaultTier);
      setErrorMessage("");
      setQrSubmittedOrder(null);
    }
  }

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !checkoutBusy) onClose?.();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [checkoutBusy, onClose, open]);

  if (!open || !subject) return null;

  const subjectName = subjectDisplayName(subject);
  const answersPayableAmount = isUpgradeFromQuestions
    ? Math.max(0, questionsWithAnswersAmount - questionsOnlyAmount)
    : questionsWithAnswersAmount;

  const payableAmount =
    selectedTier === "questions" ? questionsOnlyAmount : answersPayableAmount;
  const selectedTierLabel =
    selectedTier === "questions"
      ? "40 Predicted Questions Only"
      : isUpgradeFromQuestions
        ? "Upgrade to Questions and Answers"
        : "40 Predicted Questions and Answers";

  const contactEmail = settings?.contactEmail || "ashwinidn1994@gmail.com";
  const whatsappDigits = sanitizeWhatsappNumber(settings?.contactWhatsapp);
  const userEmail = user?.email || profile?.email || "";

  const contactMessage = [
    `Hi Smart Score team, I paid ${formatInr(payableAmount)} via UPI QR for Predicted Questions.`,
    `Subject: ${subjectName}`,
    `Plan: ${selectedTierLabel}`,
    userEmail ? `Account Email: ${userEmail}` : null,
    upiReference.trim() ? `UPI UTR / Ref: ${upiReference.trim()}` : null,
    qrSubmittedOrder?.id ? `Request ID: ${qrSubmittedOrder.id}` : null,
    "Please enable my access.",
  ]
    .filter(Boolean)
    .join("\n");

  const mailtoHref = `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent(
    `Predicted Questions QR Activation – ${subjectName}`,
  )}&body=${encodeURIComponent(contactMessage)}`;

  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(contactMessage)}`
    : null;

  function handleSignInRedirect() {
    onClose?.();
    navigate(ROUTES.signIn, {
      state: { from: `${location.pathname}${location.search}` },
    });
  }

  async function handleCopyUpi() {
    if (!settings?.upiId) return;
    try {
      await navigator.clipboard.writeText(settings.upiId);
      showToast("UPI ID copied.");
    } catch {
      showToast("Could not copy UPI ID.", { type: "error" });
    }
  }

  async function handleRazorpayPay() {
    if (!user) {
      handleSignInRedirect();
      return;
    }

    setErrorMessage("");
    setCheckoutBusy(true);
    try {
      const order = await createOrder({
        subjectId: subject.id,
        accessTier: selectedTier,
      }).unwrap();

      if (order?.alreadyUnlocked || order?.freeUnlocked) {
        showToast("Predicted Questions access is now active!");
        onUnlocked?.();
        onClose?.();
        return;
      }

      await openRazorpayCheckout({
        order,
        description: `${selectedTierLabel} – ${subjectName}`,
        profile,
        onVerify: async (response) => {
          try {
            await verifyPayment({
              orderId: order.orderId,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }).unwrap();
            showToast("Payment verified! Access unlocked.");
            onUnlocked?.();
            onClose?.();
          } catch (verifyErr) {
            setErrorMessage(
              getErrorMessage(
                verifyErr,
                "Payment succeeded, but verification failed. Please contact support with your payment ID.",
              ),
            );
          }
        },
        onDismiss: () => {
          setCheckoutBusy(false);
        },
        onFailed: (message) => {
          setErrorMessage(message || "Payment failed. Please try again.");
        },
      });
    } catch (err) {
      setErrorMessage(getErrorMessage(err, "Could not start Razorpay checkout."));
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleSubmitQrRequest(event) {
    event.preventDefault();
    if (!user) {
      handleSignInRedirect();
      return;
    }

    setErrorMessage("");
    try {
      const created = await submitQrRequest({
        subjectId: subject.id,
        accessTier: selectedTier,
        upiReference,
        studentNote,
      }).unwrap();
      setQrSubmittedOrder(created);
      showToast("QR payment request submitted. Contact us to speed up activation.");
    } catch (err) {
      setErrorMessage(getErrorMessage(err, "Could not record your QR payment request."));
    }
  }

  return (
    <div
      className="predicted-unlock-modal__backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="predicted-unlock-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !checkoutBusy) onClose?.();
      }}
    >
      <div className="predicted-unlock-modal__dialog">
        <div className="predicted-unlock-modal__header">
          <div>
            <p className="predicted-unlock-modal__eyebrow">Unlock Predicted Questions</p>
            <h2 id="predicted-unlock-title" className="predicted-unlock-modal__title">
              {subjectName}
            </h2>
            <p className="predicted-unlock-modal__subtitle">
              Unlocks both 2022 and 2025 scheme prediction lists for {validityDays} days.
            </p>
          </div>
          <button
            type="button"
            className="predicted-unlock-modal__close"
            onClick={onClose}
            disabled={checkoutBusy}
            aria-label="Close unlock dialog"
          >
            ✕
          </button>
        </div>

        {refundGuaranteeVisible ? (
          <div
            className="predicted-unlock-modal__guarantee"
            data-testid="modal-refund-guarantee"
          >
            <strong>100% Money-Back Guarantee:</strong> If you don&apos;t get{" "}
            <strong>
              {guaranteeMarks}+ marks out of {guaranteeTotal}
            </strong>
            , the <strong>entire amount will be returned within {refundHours} hours</strong>{PREDICTED_ANSWERS_VISIBLE ? <> — available for{" "}<strong>both Questions Only and Questions and Answers</strong>.</> : "."}
          </div>
        ) : null}

        <div className="predicted-unlock-modal__tiers" role="radiogroup" aria-label="Choose access tier">
          {showQuestionsOnlyOption ? (
            <button
              type="button"
              role="radio"
              aria-checked={selectedTier === "questions"}
              className={`predicted-unlock-modal__tier${
                selectedTier === "questions" ? " predicted-unlock-modal__tier--active" : ""
              }`}
              onClick={() => {
                setSelectedTier("questions");
                setQrSubmittedOrder(null);
              }}
            >
              <div className="predicted-unlock-modal__tier-top">
                <span className="predicted-unlock-modal__tier-name">Questions Only</span>
                <span className="predicted-unlock-modal__tier-price">
                  {formatInr(questionsOnlyAmount)}
                </span>
              </div>
              <p className="predicted-unlock-modal__tier-desc">
                All 40 syllabus-predicted questions + Multiple ways each question can be asked.
                {refundGuaranteeVisible ? (
                  <>
                    {" "}
                    <strong>100% refund within {refundHours}h if &lt; {guaranteeMarks}/{guaranteeTotal} marks.</strong>
                  </>
                ) : null}
              </p>
            </button>
          ) : null}

          {showAnswersOption ? (
            <button
              type="button"
              role="radio"
              aria-checked={selectedTier === "questions_with_answers"}
              className={`predicted-unlock-modal__tier${
                selectedTier === "questions_with_answers" ? " predicted-unlock-modal__tier--active" : ""
              }`}
              onClick={() => {
                setSelectedTier("questions_with_answers");
                setQrSubmittedOrder(null);
              }}
            >
              <div className="predicted-unlock-modal__tier-top">
                <span className="predicted-unlock-modal__tier-name">
                  {isUpgradeFromQuestions ? "Add Answers" : "Questions and Answers"}
                  <span className="predicted-unlock-modal__tier-badge">Best Value</span>
                </span>
                <span className="predicted-unlock-modal__tier-price">
                  {formatInr(answersPayableAmount)}
                </span>
              </div>
              <p className="predicted-unlock-modal__tier-desc">
                {isUpgradeFromQuestions
                  ? "Upgrade your existing unlock to read structured 10-mark VTU answers for all 40 questions."
                  : "All 40 predicted questions + Multiple ways asked + full 10-mark VTU model answers for all 40 questions."}
                {refundGuaranteeVisible ? (
                  <>
                    {" "}
                    <strong>100% refund within {refundHours}h if &lt; {guaranteeMarks}/{guaranteeTotal} marks.</strong>
                  </>
                ) : null}
              </p>
            </button>
          ) : null}
        </div>

        <div className="predicted-unlock-modal__tabs" role="tablist" aria-label="Payment method">
          <button
            type="button"
            role="tab"
            aria-selected={paymentTab === "razorpay"}
            className={`predicted-unlock-modal__tab${
              paymentTab === "razorpay" ? " predicted-unlock-modal__tab--active" : ""
            }`}
            onClick={() => {
              setPaymentTab("razorpay");
              setErrorMessage("");
            }}
          >
            Pay via Razorpay (Instant)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={paymentTab === "qr"}
            className={`predicted-unlock-modal__tab${
              paymentTab === "qr" ? " predicted-unlock-modal__tab--active" : ""
            }`}
            onClick={() => {
              setPaymentTab("qr");
              setErrorMessage("");
            }}
          >
            Pay via UPI QR &amp; Contact Us
          </button>
        </div>

        {errorMessage ? (
          <div className="predicted-unlock-modal__error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        {!user ? (
          <div className="predicted-unlock-modal__signin-box">
            <p>
              Sign in with your Smart Score account first so your purchase is linked to your profile across devices.
            </p>
            <button
              type="button"
              className="predicted-unlock-modal__primary-btn"
              onClick={handleSignInRedirect}
            >
              Sign in to continue ({formatInr(payableAmount)})
            </button>
          </div>
        ) : paymentTab === "razorpay" ? (
          <div className="predicted-unlock-modal__panel">
            <p className="predicted-unlock-modal__note">
              Pay securely using UPI, Debit/Credit Card, or NetBanking via Razorpay. Your access unlocks automatically right after payment.
            </p>
            <button
              type="button"
              className="predicted-unlock-modal__primary-btn"
              onClick={handleRazorpayPay}
              disabled={checkoutBusy}
              data-testid="predicted-razorpay-pay-btn"
            >
              {checkoutBusy
                ? "Opening Razorpay…"
                : `Pay ${formatInr(payableAmount)} with Razorpay`}
            </button>
          </div>
        ) : (
          <div className="predicted-unlock-modal__panel">
            <div className="predicted-unlock-modal__qr-grid">
              <div className="predicted-unlock-modal__qr-box">
                {settings?.qrImageUrl ? (
                  <img
                    src={settings.qrImageUrl}
                    alt="UPI QR code for Predicted Questions payment"
                    className="predicted-unlock-modal__qr-img"
                  />
                ) : (
                  <div className="predicted-unlock-modal__qr-placeholder">
                    QR image will appear here once uploaded by admin.
                  </div>
                )}
                <div className="predicted-unlock-modal__qr-amount">
                  Amount: <strong>{formatInr(payableAmount)}</strong>
                </div>
                {settings?.upiId ? (
                  <div className="predicted-unlock-modal__upi-row">
                    <span>UPI ID: <code>{settings.upiId}</code></span>
                    <button
                      type="button"
                      className="predicted-unlock-modal__copy-btn"
                      onClick={handleCopyUpi}
                    >
                      Copy
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="predicted-unlock-modal__qr-form-col">
                <p className="predicted-unlock-modal__note">
                  {settings?.qrInstructions ||
                    "Scan the QR code to pay via UPI, then submit your UTR reference below and contact us so we can enable your access."}
                </p>

                {qrSubmittedOrder ? (
                  <div className="predicted-unlock-modal__qr-success" role="status">
                    <strong>Activation request recorded!</strong>
                    <p>
                      Our team can now approve your unlock for <strong>{subjectName}</strong>. Share your payment screenshot via Email or WhatsApp for fastest activation.
                    </p>
                  </div>
                ) : (
                  <form className="predicted-unlock-modal__qr-form" onSubmit={handleSubmitQrRequest}>
                    <label className="predicted-unlock-modal__field">
                      <span>UPI UTR / Transaction ID</span>
                      <input
                        type="text"
                        value={upiReference}
                        onChange={(event) => setUpiReference(event.target.value)}
                        placeholder="e.g. 401234567890"
                        maxLength={80}
                        required
                      />
                    </label>
                    <label className="predicted-unlock-modal__field">
                      <span>Optional note (phone / screenshot details)</span>
                      <input
                        type="text"
                        value={studentNote}
                        onChange={(event) => setStudentNote(event.target.value)}
                        placeholder="e.g. Paid via GPay from 98xxx"
                        maxLength={160}
                      />
                    </label>
                    <button
                      type="submit"
                      className="predicted-unlock-modal__primary-btn"
                      disabled={isSubmittingQr || !upiReference.trim()}
                    >
                      {isSubmittingQr ? "Submitting request…" : "Submit QR Payment Request"}
                    </button>
                  </form>
                )}

                <div className="predicted-unlock-modal__contact-actions">
                  <a href={mailtoHref} className="predicted-unlock-modal__secondary-btn">
                    Email Support ({contactEmail})
                  </a>
                  {whatsappHref ? (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="predicted-unlock-modal__secondary-btn predicted-unlock-modal__secondary-btn--whatsapp"
                    >
                      WhatsApp Us
                    </a>
                  ) : null}
                  <Link
                    to={ROUTES.contact}
                    className="predicted-unlock-modal__link"
                    onClick={onClose}
                  >
                    Open Contact Us page →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
