import { useState } from "react";
import { useAuth } from "./useAuth";
import { useCreateCreditOrderMutation, useVerifyCreditPaymentMutation } from "../store/contentApi";
import { loadRazorpayCheckout } from "../utils/razorpay";

function errorMessage(err) {
  return err?.data?.error || err?.data?.message || err?.message || err?.error || "Something went wrong. Please try again.";
}

// Buys a syllabus-search credit pack via Razorpay: create-credit-order,
// Checkout.js popup, then verify-credit-payment to add credits.
export function useRazorpayCreditCheckout() {
  const { profile } = useAuth();
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [createCreditOrder] = useCreateCreditOrderMutation();
  const [verifyCreditPayment] = useVerifyCreditPaymentMutation();

  async function buyCreditPack(pack, { onSuccess } = {}) {
    if (!pack?.id) return;

    setStatus("processing");
    setError(null);

    try {
      const order = await createCreditOrder({ packId: pack.id }).unwrap();
      const Razorpay = await loadRazorpayCheckout();

      await new Promise((resolve) => {
        const checkout = new Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          order_id: order.razorpayOrderId,
          name: "Smart Score",
          description: `${pack.credits} syllabus search credits`,
          prefill: {
            name: [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.full_name || "",
            contact: profile?.phone || "",
          },
          theme: { color: "#2563eb" },
          handler: async (response) => {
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

  return { buyCreditPack, status, error, clearError: () => setError(null) };
}
