import { loadRazorpayCheckout } from "./razorpay";

export const RAZORPAY_THEME_COLOR = "#2563eb";

export function getErrorMessage(err, fallback = "Something went wrong. Please try again.") {
  return err?.data?.error || err?.data?.message || err?.message || err?.error || fallback;
}

export function buildRazorpayPrefill(profile) {
  return {
    name: [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || profile?.full_name || "",
    contact: profile?.phone || "",
  };
}

/**
 * Opens Razorpay Checkout and runs verifyHandler after payment success.
 * Returns a promise that resolves when the modal closes (paid or dismissed).
 */
export async function openRazorpayCheckout({
  order,
  description,
  profile,
  onVerify,
  onDismiss,
  onFailed,
  onOpen,
}) {
  const Razorpay = await loadRazorpayCheckout();

  return new Promise((resolve) => {
    const checkout = new Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      order_id: order.razorpayOrderId,
      name: "Smart Score",
      description,
      prefill: buildRazorpayPrefill(profile),
      theme: { color: RAZORPAY_THEME_COLOR },
      handler: async (response) => {
        try {
          await onVerify(response);
        } finally {
          resolve();
        }
      },
      modal: {
        ondismiss: () => {
          onDismiss?.();
          resolve();
        },
      },
    });

    checkout.on("payment.failed", (response) => {
      onFailed?.(response?.error?.description || "Payment failed. Please try again.");
      resolve();
    });

    checkout.open();
    onOpen?.();
  });
}
