// Confirms a Razorpay checkout actually succeeded and, if so, grants
// the subject unlock. Called by the browser from the Checkout.js
// `handler` callback right after payment — `razorpay-webhook` is the
// durable fallback for the (rarer) case where the browser never gets
// to make this call at all (closed tab, crashed page, etc.).
//
// Deploy: supabase functions deploy verify-payment
// Secrets:  supabase secrets set RAZORPAY_KEY_SECRET=xxx
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { activateSubscription, hmacHex } from "../_shared/razorpay.ts";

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
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }
    if (!razorpayKeySecret) throw httpError(500, "Server misconfigured: missing RAZORPAY_KEY_SECRET secret");

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");
    const userId = userData.user.id;

    let body: {
      dbOrderId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };
    try {
      body = await req.json();
    } catch {
      throw httpError(400, "Invalid request body");
    }
    const { dbOrderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
    if (!dbOrderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      throw httpError(400, "Missing required payment fields");
    }

    const db = createClient(supabaseUrl, serviceRoleKey);

    const { data: order, error: orderError } = await db
      .from("payment_order")
      .select("id, user_id, subject_id, amount_total, status, gateway_order_id")
      .eq("id", dbOrderId)
      .maybeSingle();
    if (orderError) throw httpError(500, `Failed to load order: ${orderError.message}`);
    if (!order) throw httpError(404, "Order not found");
    if (order.user_id !== userId) throw httpError(403, "This order doesn't belong to you");
    if (order.gateway_order_id !== razorpayOrderId) throw httpError(400, "Order mismatch");

    // Already confirmed — most likely the webhook beat this call to
    // it. Treat as success rather than re-verifying/erroring.
    if (order.status === "completed") {
      const { data: subscription } = await db
        .from("subscription")
        .select("expires_at")
        .eq("user_id", userId)
        .eq("subject_id", order.subject_id)
        .maybeSingle();
      return jsonResponse({ success: true, expiresAt: subscription?.expires_at ?? null });
    }

    const expectedSignature = await hmacHex(razorpayKeySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
    if (expectedSignature !== razorpaySignature) {
      await db.from("payment_order").update({ status: "failed" }).eq("id", dbOrderId);
      throw httpError(400, "Payment verification failed");
    }

    const { expiresAt } = await activateSubscription(db, {
      userId,
      subjectId: order.subject_id,
      orderId: order.id,
      gatewayPaymentId: razorpayPaymentId,
      amountTotal: order.amount_total,
    });

    return jsonResponse({ success: true, expiresAt });
  } catch (err) {
    console.error("verify-payment failed", err);
    // deno-lint-ignore no-explicit-any
    const e = err as any;
    return jsonResponse({ error: e?.message ?? "Unexpected error" }, e?.status ?? 500);
  }
});
