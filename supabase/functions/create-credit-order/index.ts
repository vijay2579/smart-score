// Starts a syllabus-search credit pack purchase: creates a Razorpay
// order for the pack amount and records a pending search_credit_order.
// Credits are granted only after verify-credit-payment confirms payment.
//
// Deploy: supabase functions deploy create-credit-order
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const razorpayKeyId = Deno.env.get("RAZORPAY_KEY_ID");
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }
    if (!razorpayKeyId || !razorpayKeySecret) {
      throw httpError(500, "Server misconfigured: missing Razorpay secrets");
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");
    const userId = userData.user.id;

    let packId: string | undefined;
    try {
      ({ packId } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (!packId || !UUID_RE.test(packId)) throw httpError(400, "packId is required");

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { data: pack, error: packError } = await db
      .from("search_credit_pack")
      .select("id, credits, amount, currency, is_active")
      .eq("id", packId)
      .eq("is_active", true)
      .maybeSingle();
    if (packError) throw httpError(500, packError.message);
    if (!pack) throw httpError(404, "Credit pack not found");

    const amountPaise = Math.round(Number(pack.amount) * 100);
    if (amountPaise <= 0) throw httpError(422, "Invalid pack price");

    const receipt = `credits_${pack.credits}_${Date.now()}`;
    const razorpayRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`,
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: pack.currency || "INR",
        receipt,
        notes: { pack_id: pack.id, credits: String(pack.credits), user_id: userId },
      }),
    });
    if (!razorpayRes.ok) {
      const errText = await razorpayRes.text();
      throw httpError(502, `Razorpay order creation failed (${razorpayRes.status}): ${errText.slice(0, 400)}`);
    }
    const razorpayOrder = await razorpayRes.json();

    const { data: orderRow, error: insertError } = await db
      .from("search_credit_order")
      .insert({
        user_id: userId,
        pack_id: pack.id,
        credits: pack.credits,
        amount_total: Number(pack.amount),
        amount_paid: 0,
        currency: pack.currency || "INR",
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
      credits: pack.credits,
    });
  } catch (err) {
    console.error("create-credit-order failed", err);
    const status = (err as { status?: number })?.status ?? 500;
    const message = (err as Error)?.message ?? "Unexpected error";
    return jsonResponse({ error: message }, status);
  }
});
