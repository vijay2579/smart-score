// Verifies a Razorpay payment signature for Predicted Questions (Questions Only or
// Questions + 10-Mark Answers), marks the order completed, and activates entitlement.
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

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

async function computeHmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET");

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !razorpayKeySecret) {
      throw httpError(500, "Server misconfigured: missing payment verification secrets");
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");
    const userId = userData.user.id;

    let dbOrderId: string | undefined;
    let razorpayOrderId: string | undefined;
    let razorpayPaymentId: string | undefined;
    let razorpaySignature: string | undefined;
    try {
      ({ dbOrderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }

    if (!dbOrderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      throw httpError(400, "Missing payment verification fields");
    }

    const expected = await computeHmacHex(razorpayKeySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
    if (!timingSafeEqualHex(expected, String(razorpaySignature).toLowerCase())) {
      throw httpError(400, "Invalid payment signature");
    }

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { data: order, error: orderError } = await db
      .from("predicted_questions_payment_order")
      .select("*")
      .eq("id", dbOrderId)
      .eq("user_id", userId)
      .eq("gateway_order_id", razorpayOrderId)
      .maybeSingle();

    if (orderError) throw httpError(500, orderError.message);
    if (!order) throw httpError(404, "Payment order not found");

    const nowIso = new Date().toISOString();
    const validityDays = Math.max(1, Number(order.validity_days ?? 180));
    const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000).toISOString();

    await db
      .from("predicted_questions_payment_order")
      .update({
        status: "completed",
        amount_paid: order.amount_total,
        gateway_payment_id: razorpayPaymentId,
        updated_at: nowIso,
      })
      .eq("id", order.id);

    const { data: existingAccess } = await db
      .from("predicted_questions_access")
      .select("access_tier, expires_at, status")
      .eq("user_id", userId)
      .eq("subject_id", order.subject_id)
      .maybeSingle();

    const finalTier =
      existingAccess?.status === "active" &&
      existingAccess?.access_tier === "questions_with_answers" &&
      new Date(existingAccess.expires_at).getTime() > Date.now()
        ? "questions_with_answers"
        : order.access_tier;

    const finalExpiry =
      existingAccess?.expires_at && new Date(existingAccess.expires_at).getTime() > new Date(expiresAt).getTime()
        ? existingAccess.expires_at
        : expiresAt;

    const { error: accessError } = await db.from("predicted_questions_access").upsert(
      {
        user_id: userId,
        subject_id: order.subject_id,
        access_tier: finalTier,
        payment_method: "razorpay",
        order_id: order.id,
        status: "active",
        activated_at: nowIso,
        expires_at: finalExpiry,
        updated_at: nowIso,
      },
      { onConflict: "user_id,subject_id" },
    );

    if (accessError) throw httpError(500, `Payment verified, but activation failed: ${accessError.message}`);

    return jsonResponse({
      verified: true,
      subjectId: order.subject_id,
      accessTier: finalTier,
      expiresAt: finalExpiry,
    });
  } catch (err) {
    const status = typeof (err as any)?.status === "number" ? (err as any).status : 500;
    const message = (err as Error)?.message ?? "Could not verify payment";
    console.error("verify-predicted-payment failed", status, message);
    return jsonResponse({ error: message }, status);
  }
});
