// Starts a subject unlock purchase: reads the subject's price,
// creates a Razorpay Order, and records it as a `pending` row in
// `payment_order`. The actual grant of access happens later, once
// `verify-payment` (or the `razorpay-webhook` fallback) confirms the
// payment really went through — this function never touches
// `subscription` itself.
//
// Deploy: supabase functions deploy create-payment-order
// Secrets:  supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

    let subjectId: string | undefined;
    try {
      ({ subjectId } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (!subjectId) throw httpError(400, "subjectId is required");

    const db = createClient(supabaseUrl, serviceRoleKey);

    // Don't sell a second unlock while one is already active.
    const { data: existingSubscription, error: subscriptionError } = await db
      .from("subscription")
      .select("status, expires_at")
      .eq("user_id", userId)
      .eq("subject_id", subjectId)
      .eq("status", "active")
      .maybeSingle();
    if (subscriptionError) throw httpError(500, `Failed to check existing access: ${subscriptionError.message}`);
    if (existingSubscription && new Date(existingSubscription.expires_at) > new Date()) {
      throw httpError(409, "You already have active access to this subject.");
    }

    const { data: pricing, error: pricingError } = await db
      .from("subject_pricing")
      .select("base_amount, discount_amount, currency")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .maybeSingle();
    if (pricingError) throw httpError(500, `Failed to load pricing: ${pricingError.message}`);
    if (!pricing) throw httpError(404, "Pricing isn't configured for this subject yet.");

    const amountRupees = Math.max(Number(pricing.base_amount) - Number(pricing.discount_amount || 0), 0);
    const amountPaise = Math.round(amountRupees * 100);
    if (amountPaise <= 0) throw httpError(422, "Invalid price configured for this subject.");
    const currency = pricing.currency || "INR";

    const receipt = `subj_${String(subjectId).slice(0, 8)}_${Date.now()}`;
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
        notes: { subject_id: subjectId, user_id: userId },
      }),
    });
    if (!razorpayRes.ok) {
      const errText = await razorpayRes.text();
      throw httpError(502, `Razorpay order creation failed (${razorpayRes.status}): ${errText.slice(0, 400)}`);
    }
    const razorpayOrder = await razorpayRes.json();

    const { data: orderRow, error: insertError } = await db
      .from("payment_order")
      .insert({
        user_id: userId,
        subject_id: subjectId,
        amount_total: amountRupees,
        amount_paid: 0,
        currency,
        status: "pending",
        payment_gateway: "razorpay",
        gateway_order_id: razorpayOrder.id,
      })
      .select("id")
      .single();
    if (insertError) throw httpError(500, `Failed to record order: ${insertError.message}`);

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
