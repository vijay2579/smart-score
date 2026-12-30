import { invokeEdgeFunction, supabase } from "../../../utils/supabase";
import { studentPageRead } from "../../../utils/studentPageRead";

export function buildSubscriptionEndpoints(builder) {
  return {
    // ── Subject paywall (Razorpay) ───────────────────────────────
    // Publicly readable so pricing can be *displayed* to every
    // student browsing a subject, even before they've paid for it.
    // A subject with no `subject_pricing` row is treated as free —
    // see `useSubjectAccess`, which is what actually decides whether
    // to gate anything.
    getSubjectPricing: builder.query({
      async queryFn(subjectId, api) {
        if (!subjectId) return { data: null };

        const result = await studentPageRead({ action: "subjectPricing", subjectId }, api.signal);
        if (result.error || !result.data) return result;
        return { data: {
          base_amount: result.data.base_amount ?? result.data.baseAmount,
          currency: result.data.currency,
          validity_days: result.data.validity_days ?? result.data.validityDays,
        } };
      },
      providesTags: (result, error, subjectId) => [{ type: "SubjectPricing", id: subjectId }],
    }),

    // Whether the signed-in student currently has a paid, unexpired
    // unlock for this subject. `subscription` rows are only ever
    // written by the create-payment-order/verify-payment/razorpay-
    // webhook Edge Functions (service role) — this is read-only.
    getSubjectAccess: builder.query({
      async queryFn({ subjectId, userId }) {
        if (!subjectId || !userId) return { data: { active: false, expiresAt: null } };

        const { data, error } = await supabase
          .from("subscription")
          .select("status, expires_at")
          .eq("user_id", userId)
          .eq("subject_id", subjectId)
          .eq("status", "active")
          .maybeSingle();

        if (error) return { error };
        const active = Boolean(data) && new Date(data.expires_at) > new Date();
        return { data: { active, expiresAt: data?.expires_at ?? null } };
      },
      providesTags: (result, error, { subjectId }) => [{ type: "Subscription", id: subjectId }],
    }),

    // Every subject the signed-in student currently has active, paid
    // access to — powers the "Your unlocked subjects" list on the
    // Overview page. Filters expiry server-side rather than trusting
    // `status` alone, matching the same "active AND unexpired" check
    // `getSubjectAccess` does per-subject.
    getMyUnlockedSubjects: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("subscription")
          .select("subject_id, activated_at, expires_at, subject:subject_id ( id, canonical_name, full_name )")
          .eq("user_id", userId)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString())
          .order("expires_at", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: (result) => [
        ...(result ?? []).map((row) => ({ type: "Subscription", id: row.subject_id })),
        { type: "Subscription", id: "LIST" },
        { type: "Subscription", id: "MY_LIST" },
      ],
    }),

    getMySubscriptions: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: { active: [], expired: [] } };

        const { data, error } = await supabase
          .from("subscription")
          .select(
            "id, subject_id, status, activated_at, expires_at, order_id, subject:subject_id ( id, canonical_name, full_name )",
          )
          .eq("user_id", userId)
          .order("expires_at", { ascending: false });

        if (error) return { error };

        const now = Date.now();
        const rows = data ?? [];
        const isActiveRow = (row) => row.status === "active" && new Date(row.expires_at).getTime() > now;

        return {
          data: {
            active: rows.filter(isActiveRow),
            expired: rows.filter((row) => !isActiveRow(row)),
          },
        };
      },
      providesTags: [{ type: "Subscription", id: "MY_LIST" }],
    }),

    getMyPayments: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("payment_order")
          .select(
            `id, amount_total, amount_paid, currency, discount_percent, status,
             payment_gateway, gateway_order_id, gateway_payment_id, created_at,
             payment_order_item ( id, base_amount, validity_days, subject:subject_id ( id, canonical_name, full_name ) )`,
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: [{ type: "MyPayments", id: "LIST" }],
    }),

    getMyCreditPayments: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await supabase
          .from("search_credit_order")
          .select(
            `id, credits, amount_total, amount_paid, currency, status,
             payment_gateway, gateway_order_id, gateway_payment_id, created_at,
             pack:pack_id ( id, credits, amount )`,
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);

        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: [{ type: "MyCreditPayments", id: "LIST" }],
    }),

    // Kicks off a single Razorpay order covering every subject in
    // `subjectIds` at once — see create-payment-order for the
    // pricing/discount-tier/order-creation logic. One combined popup
    // opens for the whole batch rather than one per subject.
    createPaymentOrder: builder.mutation({
      async queryFn({ subjectIds }) {
        if (!Array.isArray(subjectIds) || subjectIds.length === 0) {
          return { error: { message: "subjectIds is required" } };
        }

        const { data, error } = await invokeEdgeFunction(
          "create-payment-order",
          { body: { subjectIds } },
          { retries: 2, delayMs: 1000 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
    }),

    // Confirms a completed Razorpay checkout and activates every
    // subject's subscription in that order — see verify-payment for
    // the signature check. `subjectIds` rides along only for
    // `invalidatesTags` below — the Edge Function itself resolves the
    // real subjects from the order's payment_order_item rows, so
    // sending the extra field is harmless.
    verifyPayment: builder.mutation({
      async queryFn(payload) {
        // Retries matter here: Razorpay already charged the student; a
        // cold-start / free-plan blip must not look like a failed payment.
        const { data, error } = await invokeEdgeFunction(
          "verify-payment",
          { body: payload },
          { retries: 3, delayMs: 1200 },
        );
        if (error) return { error };
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
      invalidatesTags: (result, error, { subjectIds }) => [
        ...(subjectIds ?? []).map((subjectId) => ({ type: "Subscription", id: subjectId })),
        { type: "Subscription", id: "LIST" },
        { type: "Subscription", id: "MY_LIST" },
        { type: "MyPayments", id: "LIST" },
        { type: "MyCreditPayments", id: "LIST" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    // ── Multi-subject checkout discount ladder ───────────────────
    // "Buy N different subjects together, save X%" — readable by
    // every signed-in student (the checkout modal previews the
    // discount live as subjects are added to the cart).
    // Discount ladder readable by every signed-in student (checkout
    // previews the discount live); writable only by admins (RLS).
    getDiscountTiers: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("pricing_discount_tier")
          .select("id, min_subjects, discount_percent")
          .order("min_subjects", { ascending: true });

        if (error) return { error };
        return {
          data: (data ?? []).map((t) => ({
            id: t.id,
            minSubjects: t.min_subjects,
            discountPercent: Number(t.discount_percent),
          })),
        };
      },
      providesTags: ["PricingConfig"],
    }),

    // Replaces the whole tier ladder rather than diffing it — this is
    // an infrequent admin action edited as one form, so a delete-all +
    // insert-all is simpler than reconciling adds/edits/removes.
    saveDiscountTiers: builder.mutation({
      async queryFn(tiers) {
        const { error: deleteError } = await supabase
          .from("pricing_discount_tier")
          .delete()
          .gte("min_subjects", 0);
        if (deleteError) return { error: deleteError };

        const rows = (tiers ?? []).map((t) => ({
          min_subjects: t.minSubjects,
          discount_percent: t.discountPercent,
        }));
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from("pricing_discount_tier").insert(rows);
          if (insertError) return { error: insertError };
        }

        return { data: true };
      },
      invalidatesTags: ["PricingConfig"],
    }),
  };
}
