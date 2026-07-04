// Confirms a credit-pack Razorpay payment and adds credits to the
// buyer's balance. Idempotent if verify is called twice for the same order.
//
// Deploy: supabase functions deploy verify-credit-payment
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { hmacHex } from "../_shared/razorpay.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function httpError(status: number, message: string) {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function jsonResponse(body: unknown, status = 200) {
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

    const expected = await hmacHex(razorpayKeySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
    if (expected !== razorpaySignature) throw httpError(400, "Invalid payment signature");

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { data: order, error: orderError } = await db
      .from("search_credit_order")
      .select("id, user_id, credits, amount_total, status, gateway_order_id")
      .eq("id", dbOrderId)
      .maybeSingle();
    if (orderError) throw httpError(500, orderError.message);
    if (!order) throw httpError(404, "Order not found");
    if (order.user_id !== userId) throw httpError(403, "Order does not belong to you");
    if (order.gateway_order_id !== razorpayOrderId) throw httpError(400, "Order mismatch");

    if (order.status === "completed") {
      const { data: creditRows } = await userClient.rpc("get_my_search_credits");
      const creditInfo = Array.isArray(creditRows) ? creditRows[0] : creditRows;
      return jsonResponse({ ok: true, creditsRemaining: Number(creditInfo?.balance ?? 0) });
    }

    const updatedAt = new Date().toISOString();
    const { data: markedRows, error: markError } = await db
      .from("search_credit_order")
      .update({
        status: "completed",
        amount_paid: order.amount_total,
        gateway_payment_id: razorpayPaymentId,
        updated_at: updatedAt,
      })
      .eq("id", order.id)
      .eq("status", "pending")
      .select("id");
    if (markError) throw httpError(500, markError.message);

    // Another verify already completed this order — return current balance.
    if (!markedRows?.length) {
      const { data: creditRows } = await userClient.rpc("get_my_search_credits");
      const creditInfo = Array.isArray(creditRows) ? creditRows[0] : creditRows;
      return jsonResponse({
        ok: true,
        creditsRemaining: Number(creditInfo?.balance ?? 0),
        creditsAdded: 0,
      });
    }

    // Ensure the balance row exists, then add purchased credits.
    await db.from("user_search_credit").upsert(
      { user_id: userId, balance: 0, included_granted: 0, updated_at: updatedAt },
      { onConflict: "user_id", ignoreDuplicates: true },
    );

    const { data: current, error: currentError } = await db
      .from("user_search_credit")
      .select("balance")
      .eq("user_id", userId)
      .single();
    if (currentError) throw httpError(500, currentError.message);

    const nextBalance = Number(current.balance) + Number(order.credits);
    const { error: creditError } = await db
      .from("user_search_credit")
      .update({ balance: nextBalance, updated_at: updatedAt })
      .eq("user_id", userId);
    if (creditError) throw httpError(500, creditError.message);

    return jsonResponse({ ok: true, creditsRemaining: nextBalance, creditsAdded: order.credits });
  } catch (err) {
    console.error("verify-credit-payment failed", err);
    const status = (err as { status?: number })?.status ?? 500;
    const message = (err as Error)?.message ?? "Unexpected error";
    return jsonResponse({ error: message }, status);
  }
});
