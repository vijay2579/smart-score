import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCreatePaymentOrderMutation, useLazyGetMyUnlockedSubjectsQuery, useVerifyPaymentMutation } from "../store/contentApi";
import { getErrorMessage, openRazorpayCheckout } from "../utils/razorpayCheckout";

function describeCart(subjects) {
  const names = subjects.map((s) => s.full_name || s.canonical_name).filter(Boolean);
  if (names.length === 0) return "Subject unlock";
  if (names.length <= 3) return `Unlock ${names.join(", ")}`;
  return `Unlock ${names.length} subjects`;
}

function isTransientPaymentEdgeError(err) {
  const message = String(getErrorMessage(err, "")).toLowerCase();
  return (
    message.includes("failed to send a request to the edge function")
    || message.includes("failed to fetch")
    || message.includes("networkerror")
    || message.includes("network request failed")
    || message.includes("timeout")
    || message.includes("503")
    || message.includes("504")
    || message.includes("546")
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useRazorpayCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [createPaymentOrder] = useCreatePaymentOrderMutation();
  const [verifyPayment] = useVerifyPaymentMutation();
  const [fetchUnlockedSubjects] = useLazyGetMyUnlockedSubjectsQuery();

  async function subjectsAlreadyUnlocked(subjectIds) {
    if (!profile?.id || !Array.isArray(subjectIds) || subjectIds.length === 0) return false;
    try {
      // Webhook may finish unlock before verify-payment responds.
      await sleep(800);
      const unlocked = await fetchUnlockedSubjects(profile.id, true).unwrap();
      const unlockedIds = new Set((unlocked ?? []).map((row) => row.subject_id));
      return subjectIds.every((id) => unlockedIds.has(id));
    } catch {
      return false;
    }
  }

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
            setError(null);
            onSuccess?.(result);
          } catch (err) {
            // Razorpay already charged — webhook may have unlocked access even
            // when this browser call fails (cold start / free-plan blip).
            if (isTransientPaymentEdgeError(err) && (await subjectsAlreadyUnlocked(subjectIds))) {
              setStatus("idle");
              setError(null);
              onSuccess?.({ recovered: true });
              return;
            }

            setStatus("error");
            setError(
              isTransientPaymentEdgeError(err)
                ? "Payment went through, but we couldn't confirm unlock right away. Refresh the page — if subjects stay locked, contact support with your payment ID."
                : getErrorMessage(err),
            );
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
