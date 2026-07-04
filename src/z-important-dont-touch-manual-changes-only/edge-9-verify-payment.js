// Confirms a Razorpay checkout and grants subject access + search credits.
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_VALIDITY_DAYS = 180;

function httpError(status: number, message: string) {
  const err: any = new Error(message);
  err.status = status;
  return err;
}

function jsonResponse(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function hmacHex(secret: string, payload: string): Promise<string> {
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

function computeExpiry(validityDays: number, from: Date = new Date()): string {
  const expires = new Date(from);
  expires.setUTCDate(expires.getUTCDate() + (validityDays || DEFAULT_VALIDITY_DAYS));
  return expires.toISOString();
}

async function markOrderPaid(
  db: any,
  {
    orderId,
    amountPaid,
    gatewayPaymentId,
  }: { orderId: string; amountPaid: number; gatewayPaymentId: string },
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

async function grantSearchCreditsForSubjects(
  db: any,
  { userId, subjectCount }: { userId: string; subjectCount: number },
) {
  const { data: settings } = await db
    .from("search_credit_settings")
    .select("credits_per_subject")
    .eq("id", 1)
    .maybeSingle();
  const perSubject = Math.max(0, Number(settings?.credits_per_subject ?? 5));
  const credits = Math.max(0, Math.floor(subjectCount)) * perSubject;
  if (credits <= 0) return 0;

  const updatedAt = new Date().toISOString();
  await db.from("user_search_credit").upsert(
    { user_id: userId, balance: 0, included_granted: 0, updated_at: updatedAt },
    { onConflict: "user_id", ignoreDuplicates: true },
  );

  const { data: current, error: currentError } = await db
    .from("user_search_credit")
    .select("balance")
    .eq("user_id", userId)
    .single();
  if (currentError) throw new Error(`Failed to load search credits: ${currentError.message}`);

  const nextBalance = Number(current.balance) + credits;
  const { error: creditError } = await db
    .from("user_search_credit")
    .update({ balance: nextBalance, updated_at: updatedAt })
    .eq("user_id", userId);
  if (creditError) throw new Error(`Failed to grant search credits: ${creditError.message}`);

  return credits;
}

async function activateSubjectSubscription(
  db: any,
  {
    userId,
    subjectId,
    orderId,
    validityDays,
  }: { userId: string; subjectId: string; orderId: string; validityDays: number },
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

    const { data: items, error: itemsError } = await db
      .from("payment_order_item")
      .select("subject_id, validity_days")
      .eq("payment_order_id", order.id);
    if (itemsError) throw httpError(500, `Failed to load order items: ${itemsError.message}`);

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
        subjects: subjectIds.map((subjectId) => ({
          subjectId,
          expiresAt: expiresBySubject.get(subjectId) ?? null,
        })),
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

    if (newlyCompleted && subjects.length > 0) {
      await grantSearchCreditsForSubjects(db, { userId, subjectCount: subjects.length });
    }

    return jsonResponse({ success: true, subjects });
  } catch (err) {
    console.error("verify-payment failed", err);
    const e = err as any;
    return jsonResponse({ error: e?.message ?? "Unexpected error" }, e?.status ?? 500);
  }
});