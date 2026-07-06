import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCreateCreditOrderMutation, useVerifyCreditPaymentMutation } from "../store/contentApi";
import { getErrorMessage, openRazorpayCheckout } from "../utils/razorpayCheckout";

export function useRazorpayCreditCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [createCreditOrder] = useCreateCreditOrderMutation();
  const [verifyCreditPayment] = useVerifyCreditPaymentMutation();

  async function buyCreditPack(pack, { onSuccess } = {}) {
    if (!pack?.id) return;

    setStatus("preparing");
    setError(null);

    try {
      const order = await createCreditOrder({ packId: pack.id }).unwrap();

      await openRazorpayCheckout({
        order,
        description: `${pack.credits} syllabus search credits`,
        profile,
        onOpen: () => setStatus("awaiting_payment"),
        onVerify: async (response) => {
          setStatus("verifying");
          try {
            const result = await verifyCreditPayment({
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

  return { buyCreditPack, status, error, clearError: () => setError(null) };
}
