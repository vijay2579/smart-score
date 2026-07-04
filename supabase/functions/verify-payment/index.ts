// Confirms a Razorpay checkout actually succeeded and, if so, grants
// access to every subject in that order (a single combined payment
// can cover several subjects at once — see payment_order_item).
// Called by the browser from the Checkout.js `handler` callback right
// after payment — `razorpay-webhook` is the durable fallback for the
// (rarer) case where the browser never gets to make this call at all
// (closed tab, crashed page, etc.).
//
// Deploy: supabase functions deploy verify-payment
// Secrets:  supabase secrets set RAZORPAY_KEY_SECRET=xxx
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import {
  activateSubjectSubscription,
  grantSearchCreditsForSubjects,
  hmacHex,
  markOrderPaid,
} from "../_shared/razorpay.ts";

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
      .select("id, user_id, amount_total, status, gateway_order_id")
      .eq("id", dbOrderId)
      .maybeSingle();
    if (orderError) throw httpError(500, `Failed to load order: ${orderError.message}`);
    if (!order) throw httpError(404, "Order not found");
    if (order.user_id !== userId) throw httpError(403, "This order doesn't belong to you");
    if (order.gateway_order_id !== razorpayOrderId) throw httpError(400, "Order mismatch");

    // The per-subject breakdown for this order — one row per subject
    // the student is unlocking in this single combined payment. A
    // legacy single-subject order (created before payment_order_item
    // existed) would have zero rows here; nothing left to activate in
    // that case, so callers just get back an empty `subjects` list
    // instead of crashing.
    const { data: items, error: itemsError } = await db
      .from("payment_order_item")
      .select("subject_id, validity_days")
      .eq("payment_order_id", order.id);
    if (itemsError) throw httpError(500, `Failed to load order items: ${itemsError.message}`);

    // Already confirmed — most likely the webhook beat this call to
    // it. Treat as success rather than re-verifying/erroring.
    if (order.status === "completed") {
      const subjectIds = (items ?? []).map((item) => item.subject_id);
      const { data: subscriptions } = await db
        .from("subscription")
        .select("subject_id, expires_at")
        .eq("user_id", userId)
        .in("subject_id", subjectIds.length > 0 ? subjectIds : [""]);
      const expiresBySubject = new Map((subscriptions ?? []).map((s) => [s.subject_id, s.expires_at]));
      return jsonResponse({
        success: true,
        subjects: subjectIds.map((subjectId) => ({ subjectId, expiresAt: expiresBySubject.get(subjectId) ?? null })),
      });
    }

    const expectedSignature = await hmacHex(razorpayKeySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
    if (expectedSignature !== razorpaySignature) {
      await db.from("payment_order").update({ status: "failed" }).eq("id", dbOrderId);
      throw httpError(400, "Payment verification failed");
    }

    const { newlyCompleted } = await markOrderPaid(db, {
      orderId: order.id,
      amountPaid: order.amount_total,
      gatewayPaymentId: razorpayPaymentId,
    });

    const subjects = [];
    for (const item of items ?? []) {
      const { expiresAt } = await activateSubjectSubscription(db, {
        userId,
        subjectId: item.subject_id,
        orderId: order.id,
        validityDays: item.validity_days,
      });
      subjects.push({ subjectId: item.subject_id, expiresAt });
    }

    // Every subject unlock adds admin-configured syllabus-search credits.
    if (newlyCompleted && subjects.length > 0) {
      await grantSearchCreditsForSubjects(db, { userId, subjectCount: subjects.length });
    }

    return jsonResponse({ success: true, subjects });
  } catch (err) {
    console.error("verify-payment failed", err);
    // deno-lint-ignore no-explicit-any
    const e = err as any;
    return jsonResponse({ error: e?.message ?? "Unexpected error" }, e?.status ?? 500);
  }
});
