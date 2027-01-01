// Starts a Predicted Questions tier purchase (Questions Only or Questions + 10-Mark Answers)
// via Razorpay and records a pending predicted_questions_payment_order.
// Access is activated only after verify-predicted-payment confirms the HMAC signature.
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
      throw httpError(
        503,
        "Online Razorpay checkout is not configured yet. Please use the QR Code payment option and contact us to activate access.",
      );
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");
    const userId = userData.user.id;

    let subjectId: string | undefined;
    let accessTier: string | undefined;
    try {
      ({ subjectId, accessTier } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }

    if (!subjectId || !UUID_RE.test(subjectId)) throw httpError(400, "A valid subjectId is required");
    if (accessTier !== "questions" && accessTier !== "questions_with_answers") {
      throw httpError(400, "accessTier must be 'questions' or 'questions_with_answers'");
    }

    const db = createClient(supabaseUrl, serviceRoleKey);
    const [{ data: settings, error: settingsError }, { data: subject, error: subjectError }, { data: existingAccess }] =
      await Promise.all([
        db.from("predicted_questions_settings").select("*").eq("id", 1).single(),
        db.from("subject").select("id, canonical_name, full_name").eq("id", subjectId).maybeSingle(),
        db
          .from("predicted_questions_access")
          .select("id, access_tier, expires_at")
          .eq("user_id", userId)
          .eq("subject_id", subjectId)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle(),
      ]);

    if (settingsError || !settings) throw httpError(500, "Could not load predicted questions pricing settings");
    if (subjectError || !subject) throw httpError(404, "Subject not found");

    if (accessTier === "questions" && !settings.questions_only_paywall_enabled) {
      throw httpError(422, "Predicted questions are currently unlocked without payment.");
    }
    if (accessTier === "questions_with_answers" && !settings.answers_paywall_enabled) {
      throw httpError(422, "Predicted questions with answers are currently unlocked without payment.");
    }

    if (existingAccess?.access_tier === "questions_with_answers") {
      throw httpError(409, "You already have Predicted Questions + 10-Mark Answers unlocked for this subject.");
    }
    if (existingAccess?.access_tier === "questions" && accessTier === "questions") {
      throw httpError(409, "You already have Predicted Questions unlocked for this subject.");
    }

    const questionsAmount = Number(settings.questions_only_amount ?? 99);
    const answersAmount = Number(settings.questions_with_answers_amount ?? 249);
    const amountRupees =
      accessTier === "questions"
        ? questionsAmount
        : existingAccess?.access_tier === "questions"
          ? Math.max(0, answersAmount - questionsAmount)
          : answersAmount;

    const amountPaise = Math.round(amountRupees * 100);
    if (amountPaise <= 0) {
      throw httpError(422, "Configured price must be greater than ₹0 for online checkout.");
    }

    const currency = settings.currency || "INR";
    const validityDays = Number(settings.validity_days ?? 180);
    const receipt = `pq_${accessTier === "questions" ? "q" : "qa"}_${Date.now()}`;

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
        notes: {
          product: "predicted_questions",
          subject_id: subject.id,
          access_tier: accessTier,
          user_id: userId,
        },
      }),
    });

    if (!razorpayRes.ok) {
      const errText = await razorpayRes.text();
      throw httpError(502, `Razorpay order creation failed (${razorpayRes.status}): ${errText.slice(0, 300)}`);
    }
    const razorpayOrder = await razorpayRes.json();

    const { data: orderRow, error: insertError } = await db
      .from("predicted_questions_payment_order")
      .insert({
        user_id: userId,
        subject_id: subject.id,
        access_tier: accessTier,
        amount_total: amountRupees,
        amount_paid: 0,
        currency,
        validity_days: validityDays,
        payment_gateway: "razorpay",
        status: "pending",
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
      accessTier,
      subjectName: subject.full_name || subject.canonical_name,
    });
  } catch (err) {
    const status = typeof (err as any)?.status === "number" ? (err as any).status : 500;
    const message = (err as Error)?.message ?? "Could not start checkout";
    console.error("create-predicted-payment-order failed", status, message);
    return jsonResponse({ error: message }, status);
  }
});
