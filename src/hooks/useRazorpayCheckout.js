import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCreatePaymentOrderMutation, useVerifyPaymentMutation } from "../store/contentApi";
import { getErrorMessage, openRazorpayCheckout } from "../utils/razorpayCheckout";

function describeCart(subjects) {
  const names = subjects.map((s) => s.full_name || s.canonical_name).filter(Boolean);
  if (names.length === 0) return "Subject unlock";
  if (names.length <= 3) return `Unlock ${names.join(", ")}`;
  return `Unlock ${names.length} subjects`;
}

export function useRazorpayCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [createPaymentOrder] = useCreatePaymentOrderMutation();
  const [verifyPayment] = useVerifyPaymentMutation();

  async function unlockSubjects(subjects, { onSuccess } = {}) {
    if (!Array.isArray(subjects) || subjects.length === 0) return;
    const subjectIds = subjects.map((s) => s.id).filter(Boolean);
    if (subjectIds.length === 0) return;

    setStatus("preparing");
    setError(null);

    try {
      const order = await createPaymentOrder({ subjectIds }).unwrap();

      await openRazorpayCheckout({
        order,
        description: describeCart(subjects),
        profile,
        onOpen: () => setStatus("awaiting_payment"),
        onVerify: async (response) => {
          setStatus("verifying");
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
            setError(getErrorMessage(err));
          }
        },
        onDismiss: () => setStatus((current) => (current === "error" || current === "verifying" ? current : "idle")),
        onFailed: (message) => {
          setStatus("error");
          setError(message);
        },
      });
    } catch (err) {
      setStatus("error");
      setError(getErrorMessage(err));
    }
  }

  function unlockSubject(subject, options) {
    return unlockSubjects(subject ? [subject] : [], options);
  }

  return { unlockSubjects, unlockSubject, status, error, clearError: () => setError(null) };
}
