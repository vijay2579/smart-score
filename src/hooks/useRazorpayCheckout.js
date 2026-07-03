import { useState } from "react";
import { useAuth } from "./useAuth";
import { useCreatePaymentOrderMutation, useVerifyPaymentMutation } from "../store/contentApi";
import { loadRazorpayCheckout } from "../utils/razorpay";

function errorMessage(err) {
  return err?.data?.error || err?.message || err?.error || "Something went wrong. Please try again.";
}

// Builds the Razorpay popup's "description" line from whatever's in
// the cart — every subject's name when the list is short enough to
// read comfortably, otherwise a plain count so the popup doesn't turn
// into an unreadable wall of text.
function describeCart(subjects) {
  const names = subjects.map((s) => s.full_name || s.canonical_name).filter(Boolean);
  if (names.length === 0) return "Subject unlock";
  if (names.length <= 3) return `Unlock ${names.join(", ")}`;
  return `Unlock ${names.length} subjects`;
}

// Drives a full multi-subject unlock purchase end to end: create ONE
// combined Razorpay order for every subject in the cart
// (create-payment-order), open a single Checkout.js popup for that
// combined total, then confirm the result (verify-payment) once the
// student pays. The `subscription`/`payment_order` rows only ever
// change once verify-payment (or the razorpay-webhook fallback)
// confirms the signature server-side — this hook never grants access
// itself.
export function useRazorpayCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle"); // idle | processing | error
  const [error, setError] = useState(null);
  const [createPaymentOrder] = useCreatePaymentOrderMutation();
  const [verifyPayment] = useVerifyPaymentMutation();

  // `subjects` is every cart line item being paid for together in
  // this one checkout — a single Razorpay popup opens for their
  // combined discounted total, and a single successful payment
  // unlocks all of them at once.
  async function unlockSubjects(subjects, { onSuccess } = {}) {
    if (!Array.isArray(subjects) || subjects.length === 0) return;
    const subjectIds = subjects.map((s) => s.id).filter(Boolean);
    if (subjectIds.length === 0) return;

    setStatus("processing");
    setError(null);

    try {
      const order = await createPaymentOrder({ subjectIds }).unwrap();
      const Razorpay = await loadRazorpayCheckout();

      await new Promise((resolve) => {
        const checkout = new Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          order_id: order.razorpayOrderId,
          name: "Smart Score",
          description: describeCart(subjects),
          prefill: {
            name: [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.full_name || "",
            contact: profile?.phone || "",
          },
          theme: { color: "#2563eb" },
          handler: async (response) => {
            try {
              const result = await verifyPayment({
                subjectIds,
                dbOrderId: order.dbOrderId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }).unwrap();
              setStatus("idle");
              onSuccess?.(result);
            } catch (err) {
              setStatus("error");
              setError(errorMessage(err));
            }
            resolve();
          },
          modal: {
            ondismiss: () => {
              setStatus((current) => (current === "error" ? current : "idle"));
              resolve();
            },
          },
        });

        checkout.on("payment.failed", (response) => {
          setStatus("error");
          setError(response?.error?.description || "Payment failed. Please try again.");
          resolve();
        });

        checkout.open();
      });
    } catch (err) {
      setStatus("error");
      setError(errorMessage(err));
    }
  }

  // Thin backward-compatible wrapper for any single-subject "Unlock
  // this subject" flow — just runs the batch path with a one-item
  // cart.
  function unlockSubject(subject, { onSuccess } = {}) {
    return unlockSubjects(subject ? [subject] : [], { onSuccess });
  }

  return { unlockSubjects, unlockSubject, status, error, clearError: () => setError(null) };
}
