// Confirms a credit-pack Razorpay payment and adds credits to the
// buyer's balance. Uses complete_search_credit_order so mark-paid and
// balance update are atomic (no completed order with 0 credits).
//
// Deploy: supabase functions deploy verify-credit-payment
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

    // Atomic: mark order completed + increment balance in one transaction.
    const { data: completedRows, error: completeError } = await db.rpc("complete_search_credit_order", {
      p_order_id: dbOrderId,
      p_user_id: userId,
      p_razorpay_order_id: razorpayOrderId,
      p_razorpay_payment_id: razorpayPaymentId,
    });
    if (completeError) throw httpError(500, completeError.message);

    // JSONB object, or legacy array-of-rows shape.
    let completed: Record<string, unknown> | null = null;
    if (Array.isArray(completedRows)) {
      completed = (completedRows[0] as Record<string, unknown>) ?? null;
    } else if (typeof completedRows === "string") {
      try {
        completed = JSON.parse(completedRows);
      } catch {
        completed = null;
      }
    } else if (completedRows && typeof completedRows === "object") {
      completed = completedRows as Record<string, unknown>;
    }

    const creditsAdded = Number(completed?.credits_added ?? 0);
    let creditsRemaining = Number(completed?.balance ?? 0);

    // Prefer live balance from the table (source of truth).
    const { data: creditRow } = await db
      .from("user_search_credit")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();
    if (creditRow?.balance != null) {
      creditsRemaining = Number(creditRow.balance);
    }

    return jsonResponse({
      ok: true,
      creditsAdded,
      creditsRemaining,
    });
  } catch (err) {
    console.error("verify-credit-payment failed", err);
    const status = (err as { status?: number })?.status ?? 500;
    const message = (err as Error)?.message ?? "Unexpected error";
    return jsonResponse({ error: message }, status);
  }
});
