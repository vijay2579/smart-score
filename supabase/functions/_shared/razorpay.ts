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
// a recurring subscription. How many days that window lasts is set
// per subject by an admin (subject_pricing.validity_days, see
// /admin/pricing) rather than a single fixed constant — this default
// is only used as a last resort if a payment_order somehow doesn't
// carry its own snapshotted value.
export const DEFAULT_VALIDITY_DAYS = 180;

export function computeExpiry(validityDays: number, from: Date = new Date()): string {
  const expires = new Date(from);
  expires.setUTCDate(expires.getUTCDate() + (validityDays || DEFAULT_VALIDITY_DAYS));
  return expires.toISOString();
}

// Marks a payment_order completed. Runs ONCE per order regardless of
// how many subjects it covers (see activateSubjectSubscription below
// for the per-subject side) — split out from the combined "mark order
// + activate subscription" helper this used to be, since one order
// can now unlock several subjects at once and we don't want to
// re-write the same order row once per subject. Idempotent-ish: safe
// to call twice for the same order (e.g. the browser's verify-payment
// call *and* the webhook both firing for one payment) since it's just
// a plain update keyed on order id.
// Marks a payment_order completed. Returns `newlyCompleted: true` only
// when this call flipped the row from pending → completed, so callers
// can grant one-time side effects (e.g. search credits) without
// double-applying if verify-payment and the webhook both fire.
export async function markOrderPaid(
  // deno-lint-ignore no-explicit-any
  db: any,
  {
    orderId,
    amountPaid,
    gatewayPaymentId,
  }: {
    orderId: string;
    amountPaid: number;
    gatewayPaymentId: string;
  },
) {
  const updatedAt = new Date().toISOString();
  const { data, error: orderError } = await db
    .from("payment_order")
    .update({
      status: "completed",
      amount_paid: amountPaid,
      gateway_payment_id: gatewayPaymentId,
      updated_at: updatedAt,
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");
  if (orderError) throw new Error(`Failed to update payment_order: ${orderError.message}`);
  return { newlyCompleted: Boolean(data?.length) };
}

// Adds syllabus-search credits per subject purchased. The per-subject
// amount is read from search_credit_settings (admin /pricing). Safe to
// call only when the order was newly completed (see markOrderPaid).
export async function grantSearchCreditsForSubjects(
  // deno-lint-ignore no-explicit-any
  db: any,
  {
    userId,
    subjectCount,
  }: {
    userId: string;
    subjectCount: number;
  },
) {
  const { data: settings } = await db
    .from("search_credit_settings")
    .select("credits_per_subject")
    .eq("id", 1)
    .maybeSingle();
  const perSubject = Math.max(0, Number(settings?.credits_per_subject ?? 5));
  const credits = Math.max(0, Math.floor(subjectCount)) * perSubject;
  if (credits <= 0) return 0;

  const { error: creditError } = await db.rpc("add_search_credits", {
    p_user_id: userId,
    p_credits: credits,
  });
  if (creditError) throw new Error(`Failed to grant search credits: ${creditError.message}`);

  return credits;
}

// (Re)activates one subject's subscription for the order. Called once
// per payment_order_item — an order covering N subjects calls this N
// times, all against the same orderId. Idempotent-ish: safe to call
// twice for the same (userId, subjectId) since it always upserts on
// that pair rather than inserting a fresh row.
export async function activateSubjectSubscription(
  // deno-lint-ignore no-explicit-any
  db: any,
  {
    userId,
    subjectId,
    orderId,
    validityDays,
  }: {
    userId: string;
    subjectId: string;
    orderId: string;
    validityDays: number;
  },
) {
  const activatedAt = new Date().toISOString();
  const expiresAt = computeExpiry(validityDays);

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
