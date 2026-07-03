// Starts a (possibly multi-subject) purchase: reads pricing for every
// subject in the cart, creates ONE Razorpay Order for their combined
// discounted total, and records it as a `pending` row in
// `payment_order` plus one `payment_order_item` per subject. The
// actual grant of access happens later, once `verify-payment` (or the
// `razorpay-webhook` fallback) confirms the payment really went
// through — this function never touches `subscription` itself.
//
// Deploy: supabase functions deploy create-payment-order
// Secrets:  supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function httpError(status: number, message: string) {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}

// deno-lint-ignore no-explicit-any
function jsonResponse(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const razorpayKeyId = Deno.env.get("RAZORPAY_KEY_ID");
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }
    if (!razorpayKeyId || !razorpayKeySecret) {
      throw httpError(500, "Server misconfigured: missing Razorpay secrets");
    }

    // Requires a signed-in student — supabase-js's functions.invoke()
    // forwards the caller's session as this header automatically.
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");
    const userId = userData.user.id;

    // The full list of subjects being purchased together in this one
    // checkout — a single Razorpay popup opens for all of them
    // combined, so this is always an array now, even for a cart of
    // one.
    let subjectIds: string[] = [];
    try {
      const body = await req.json();
      if (!Array.isArray(body.subjectIds)) throw new Error("subjectIds must be an array");
      subjectIds = [...new Set(body.subjectIds.filter((id: unknown) => typeof id === "string"))];
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (subjectIds.length === 0) throw httpError(400, "subjectIds is required");
    if (!subjectIds.every((id) => UUID_RE.test(id))) throw httpError(400, "subjectIds must all be valid UUIDs");

    const db = createClient(supabaseUrl, serviceRoleKey);

    // Don't sell a second unlock for subjects already active —
    // silently drop them from the batch rather than failing the whole
    // checkout (defensive/idempotent: e.g. a stale cart in another
    // browser tab that included something already unlocked).
    const { data: existingSubscriptions, error: subscriptionError } = await db
      .from("subscription")
      .select("subject_id, status, expires_at")
      .eq("user_id", userId)
      .eq("status", "active")
      .in("subject_id", subjectIds);
    if (subscriptionError) throw httpError(500, `Failed to check existing access: ${subscriptionError.message}`);

    const now = new Date();
    const alreadyUnlocked = new Set(
      (existingSubscriptions ?? [])
        .filter((s) => new Date(s.expires_at) > now)
        .map((s) => s.subject_id),
    );
    const payableSubjectIds = subjectIds.filter((id) => !alreadyUnlocked.has(id));
    if (payableSubjectIds.length === 0) {
      throw httpError(400, "You already have access to all selected subjects.");
    }

    const { data: pricingRows, error: pricingError } = await db
      .from("subject_pricing")
      .select("subject_id, base_amount, currency, validity_days")
      .eq("is_active", true)
      .in("subject_id", payableSubjectIds);
    if (pricingError) throw httpError(500, `Failed to load pricing: ${pricingError.message}`);

    const pricingBySubject = new Map((pricingRows ?? []).map((row) => [row.subject_id, row]));
    const missingPricing = payableSubjectIds.filter((id) => !pricingBySubject.has(id));
    if (missingPricing.length > 0) {
      throw httpError(404, `Pricing isn't configured yet for subject(s): ${missingPricing.join(", ")}`);
    }

    // cartSize is simply the number of subjects actually being paid
    // for in this checkout — no longer sent by the client, since the
    // Edge Function now sees the whole batch directly.
    const cartSize = payableSubjectIds.length;

    // Multi-subject discount: buying several DIFFERENT subjects
    // together (cartSize) unlocks a % off every one of them — this is
    // never a property of a single subject (e.g. DBMS having 8 papers
    // doesn't change its price), so it's looked up fresh here rather
    // than read off subject_pricing.
    const { data: tiers, error: tiersError } = await db
      .from("pricing_discount_tier")
      .select("min_subjects, discount_percent");
    if (tiersError) throw httpError(500, `Failed to load discount tiers: ${tiersError.message}`);

    const discountPercent = (tiers ?? []).reduce(
      (best, tier) => (cartSize >= tier.min_subjects && Number(tier.discount_percent) > best ? Number(tier.discount_percent) : best),
      0,
    );

    // All subjects share the same currency in practice (single-market
    // app) — take it from the first pricing row rather than requiring
    // every row to repeat it in the response shape.
    const currency = pricingRows?.[0]?.currency || "INR";

    const rawTotal = payableSubjectIds.reduce((sum, id) => sum + Number(pricingBySubject.get(id)!.base_amount), 0);
    const discountedTotal = Math.max(rawTotal - (rawTotal * discountPercent) / 100, 0);
    const amountPaise = Math.round(discountedTotal * 100);
    if (amountPaise <= 0) throw httpError(422, "Invalid price configured for the selected subjects.");

    const receipt = `cart_${payableSubjectIds.length}_${Date.now()}`;
    const razorpayRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`,
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt,
        notes: { subject_ids: payableSubjectIds.join(","), user_id: userId },
      }),
    });
    if (!razorpayRes.ok) {
      const errText = await razorpayRes.text();
      throw httpError(502, `Razorpay order creation failed (${razorpayRes.status}): ${errText.slice(0, 400)}`);
    }
    const razorpayOrder = await razorpayRes.json();

    // subject_id/validity_days stay NULL on the order itself now — the
    // per-subject breakdown (including each subject's own snapshotted
    // base_amount/validity_days) lives in payment_order_item instead,
    // inserted right below.
    const { data: orderRow, error: insertError } = await db
      .from("payment_order")
      .insert({
        user_id: userId,
        subject_id: null,
        amount_total: discountedTotal,
        amount_paid: 0,
        currency,
        validity_days: null,
        discount_percent: discountPercent,
        status: "pending",
        payment_gateway: "razorpay",
        gateway_order_id: razorpayOrder.id,
      })
      .select("id")
      .single();
    if (insertError) throw httpError(500, `Failed to record order: ${insertError.message}`);

    const orderItems = payableSubjectIds.map((subjectId) => {
      const pricing = pricingBySubject.get(subjectId)!;
      return {
        payment_order_id: orderRow.id,
        subject_id: subjectId,
        base_amount: Number(pricing.base_amount),
        validity_days: pricing.validity_days,
      };
    });
    const { error: itemsError } = await db.from("payment_order_item").insert(orderItems);
    if (itemsError) throw httpError(500, `Failed to record order items: ${itemsError.message}`);

    return jsonResponse({
      keyId: razorpayKeyId,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      dbOrderId: orderRow.id,
    });
  } catch (err) {
    console.error("create-payment-order failed", err);
    // deno-lint-ignore no-explicit-any
    const e = err as any;
    return jsonResponse({ error: e?.message ?? "Unexpected error" }, e?.status ?? 500);
  }
});
