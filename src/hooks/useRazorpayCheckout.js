import { useState } from "react";
import { useAuth } from "./useAuth";
import { useCreatePaymentOrderMutation, useVerifyPaymentMutation } from "../store/contentApi";
import { loadRazorpayCheckout } from "../utils/razorpay";

function errorMessage(err) {
  return err?.data?.error || err?.message || err?.error || "Something went wrong. Please try again.";
}

// Drives a full subject-unlock purchase end to end: create the
// Razorpay order (create-payment-order), open Checkout.js, then
// confirm the result (verify-payment) once the student pays. The
// `subscription`/`payment_order` rows only ever change once
// verify-payment (or the razorpay-webhook fallback) confirms the
// signature server-side — this hook never grants access itself.
export function useRazorpayCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle"); // idle | processing | error
  const [error, setError] = useState(null);
  const [createPaymentOrder] = useCreatePaymentOrderMutation();
  const [verifyPayment] = useVerifyPaymentMutation();

  async function unlockSubject(subject, { onSuccess } = {}) {
    if (!subject?.id) return;
    setStatus("processing");
    setError(null);

    try {
      const order = await createPaymentOrder(subject.id).unwrap();
      const Razorpay = await loadRazorpayCheckout();

      await new Promise((resolve) => {
        const checkout = new Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          order_id: order.razorpayOrderId,
          name: "Smart Score",
          description: `Unlock ${subject.full_name || subject.canonical_name} — 6 months access`,
          prefill: {
            name: [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.full_name || "",
            contact: profile?.phone || "",
          },
          theme: { color: "#2563eb" },
          handler: async (response) => {
            try {
              const result = await verifyPayment({
                subjectId: subject.id,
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

  return { unlockSubject, status, error, clearError: () => setError(null) };
}
