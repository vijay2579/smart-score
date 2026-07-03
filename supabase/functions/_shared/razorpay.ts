// Shared helpers for the Razorpay integration, imported by both
// verify-payment (called directly by the browser right after
// checkout) and razorpay-webhook (called by Razorpay's servers as a
// durable fallback if the browser call never happens — closed tab,
// dropped network, etc.). Both paths need to do the exact same
// "mark this order paid + activate the subscription" work, so it
// lives here once instead of drifting between two copies.

// Subtle Crypto (available in the Deno edge runtime) rather than a
// npm crypto import — HMAC-SHA256 is all Razorpay's signature scheme
// needs, and this avoids pulling in a whole Node polyfill for it.
export async function hmacHex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

// A subject unlock is a one-time payment good for a fixed window, not
// a recurring subscription — 6 months comfortably covers a full
// semester's exam-prep burst without needing renewal/cancellation
// billing logic.
export const SUBSCRIPTION_DURATION_DAYS = 180;

export function computeExpiry(from: Date = new Date()): string {
  const expires = new Date(from);
  expires.setUTCDate(expires.getUTCDate() + SUBSCRIPTION_DURATION_DAYS);
  return expires.toISOString();
}

// Marks a payment_order completed and (re)activates the matching
// subscription row. Idempotent-ish: safe to call twice for the same
// order (e.g. the browser's verify-payment call *and* the webhook
// both firing for one payment) since it always upserts on
// (user_id, subject_id) rather than inserting a fresh row.
export async function activateSubscription(
  // deno-lint-ignore no-explicit-any
  db: any,
  {
    userId,
    subjectId,
    orderId,
    gatewayPaymentId,
    amountTotal,
  }: { userId: string; subjectId: string; orderId: string; gatewayPaymentId: string; amountTotal: number },
) {
  const activatedAt = new Date().toISOString();
  const expiresAt = computeExpiry();

  const { error: orderError } = await db
    .from("payment_order")
    .update({
      status: "completed",
      amount_paid: amountTotal,
      gateway_payment_id: gatewayPaymentId,
      updated_at: activatedAt,
    })
    .eq("id", orderId);
  if (orderError) throw new Error(`Failed to update payment_order: ${orderError.message}`);

  const { error: subscriptionError } = await db.from("subscription").upsert(
    {
      user_id: userId,
      subject_id: subjectId,
      order_id: orderId,
      status: "active",
      activated_at: activatedAt,
      expires_at: expiresAt,
      updated_at: activatedAt,
    },
    { onConflict: "user_id,subject_id" },
  );
  if (subscriptionError) throw new Error(`Failed to activate subscription: ${subscriptionError.message}`);

  return { expiresAt };
}
