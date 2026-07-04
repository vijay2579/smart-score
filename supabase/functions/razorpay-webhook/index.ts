// Durable fallback for `verify-payment`: Razorpay calls this
// directly from its own servers once a payment is captured/fails, so
// access still gets granted even if the student's browser never
// makes it back to call verify-payment (closed tab, crashed page,
// flaky network right after paying).
//
// Not user-authenticated (Razorpay's servers call this, not a signed-
// in browser) — trust is instead established purely by verifying the
// `x-razorpay-signature` header against the raw request body.
//
// Deploy: supabase functions deploy razorpay-webhook --no-verify-jwt
// Secrets:  supabase secrets set RAZORPAY_WEBHOOK_SECRET=xxx
// Setup: Razorpay Dashboard -> Settings -> Webhooks -> Add New Webhook
//   URL: https://<project-ref>.supabase.co/functions/v1/razorpay-webhook
//   Events: payment.captured, payment.failed
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import {
  activateSubjectSubscription,
  grantSearchCreditsForSubjects,
  hmacHex,
  markOrderPaid,
} from "../_shared/razorpay.ts";

// Webhooks should ack quickly and with 2xx whenever the failure is
// "nothing to do" rather than "something's actually wrong" — Razorpay
// retries on non-2xx, and a story-book pending order for an unrelated
// order id, for example, isn't an error worth retrying over.
function ackResponse(body: Record<string, unknown> = { ok: true }) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

    const webhookSecret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
      console.error("razorpay-webhook misconfigured: missing secrets");
      return new Response("Server misconfigured", { status: 500 });
    }

    // Signature is computed over the exact raw bytes Razorpay sent —
    // must read as text before any JSON.parse of the same payload.
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") ?? "";
    const expectedSignature = await hmacHex(webhookSecret, rawBody);
    if (!signature || expectedSignature !== signature) {
      console.error("razorpay-webhook: signature mismatch");
      return new Response("Invalid signature", { status: 400 });
    }

    // deno-lint-ignore no-explicit-any
    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return ackResponse({ ok: true, note: "unparseable payload, ignored" });
    }

    const event = payload?.event;
    const paymentEntity = payload?.payload?.payment?.entity;
    if (!paymentEntity?.order_id) return ackResponse({ ok: true, note: "no payment entity" });

    const db = createClient(supabaseUrl, serviceRoleKey);

    const { data: order, error: orderError } = await db
      .from("payment_order")
      .select("id, user_id, amount_total, status")
      .eq("gateway_order_id", paymentEntity.order_id)
      .maybeSingle();
    if (orderError) {
      console.error("razorpay-webhook: failed to load order", orderError.message);
      return ackResponse({ ok: true, note: "order lookup failed, logged" });
    }
    if (!order) return ackResponse({ ok: true, note: "unknown order, ignored" });

    if (event === "payment.captured" && order.status !== "completed") {
      // Per-subject breakdown for this (possibly multi-subject) order.
      // A legacy single-subject order predating payment_order_item
      // would have zero rows here — nothing to activate, so this just
      // marks the order paid and no-ops on the loop rather than
      // crashing.
      const { data: items, error: itemsError } = await db
        .from("payment_order_item")
        .select("subject_id, validity_days")
        .eq("payment_order_id", order.id);
      if (itemsError) {
        console.error("razorpay-webhook: failed to load order items", itemsError.message);
        return ackResponse({ ok: true, note: "order items lookup failed, logged" });
      }

      const { newlyCompleted } = await markOrderPaid(db, {
        orderId: order.id,
        amountPaid: order.amount_total,
        gatewayPaymentId: paymentEntity.id,
      });

      for (const item of items ?? []) {
        await activateSubjectSubscription(db, {
          userId: order.user_id,
          subjectId: item.subject_id,
          orderId: order.id,
          validityDays: item.validity_days,
        });
      }

      // Every subject unlock adds admin-configured syllabus-search credits.
      if (newlyCompleted && (items ?? []).length > 0) {
        await grantSearchCreditsForSubjects(db, {
          userId: order.user_id,
          subjectCount: items.length,
        });
      }
    } else if (event === "payment.failed" && order.status === "pending") {
      await db.from("payment_order").update({ status: "failed" }).eq("id", order.id);
    }

    return ackResponse();
  } catch (err) {
    console.error("razorpay-webhook failed", err);
    // Ack anyway — this is logged for debugging, and Razorpay retrying
    // a webhook that hit an unexpected server-side bug won't fix
    // itself on retry, it'll just spam the logs further.
    return ackResponse({ ok: true, note: "handler error, logged" });
  }
});
