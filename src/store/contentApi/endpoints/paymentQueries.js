import { supabase } from "../../../utils/supabase";
import { uploadPaymentQueryAttachment } from "../../../utils/paymentQueryAttachment";

export const PAYMENT_QUERY_CATEGORY_IDS = [
  "dispute",
  "not_activated",
  "wrong_amount",
  "refund",
  "other",
];

const PAYMENT_QUERY_CATEGORIES = new Set(PAYMENT_QUERY_CATEGORY_IDS);

export const PAYMENT_QUERY_CATEGORIES_UI = [
  { id: "dispute", label: "Payment dispute" },
  { id: "not_activated", label: "Service not activated" },
  { id: "wrong_amount", label: "Wrong amount charged" },
  { id: "refund", label: "Refund request" },
  { id: "other", label: "Other payment issue" },
];

export const PAYMENT_QUERY_STATUS_IDS = ["pending", "in_progress", "resolved", "dismissed"];

export const PAYMENT_QUERY_STATUSES_UI = [
  { id: "pending", label: "Pending" },
  { id: "in_progress", label: "In progress" },
  { id: "resolved", label: "Resolved" },
  { id: "dismissed", label: "Dismissed" },
];

const PAYMENT_QUERY_STATUSES = new Set(PAYMENT_QUERY_STATUS_IDS);

const PAYMENT_QUERY_CORE_SELECT =
  "id, category, message, order_reference, attachment_path, created_at";
const PAYMENT_QUERY_WITH_STATUS = `${PAYMENT_QUERY_CORE_SELECT}, status`;
const PAYMENT_QUERY_WITH_LINKED = `${PAYMENT_QUERY_CORE_SELECT}, linked_payment_kind, linked_payment_id`;
const PAYMENT_QUERY_FULL_SELECT = `${PAYMENT_QUERY_WITH_STATUS}, linked_payment_kind, linked_payment_id`;

const PAYMENT_QUERY_SELECT_VARIANTS = [
  PAYMENT_QUERY_FULL_SELECT,
  PAYMENT_QUERY_WITH_STATUS,
  PAYMENT_QUERY_WITH_LINKED,
  PAYMENT_QUERY_CORE_SELECT,
];

export function isMissingLinkedPaymentColumnError(error) {
  const message = error?.message ?? "";
  return message.includes("linked_payment_id") || message.includes("linked_payment_kind");
}

export function isMissingStatusColumnError(error) {
  const message = error?.message ?? "";
  return (
    message.includes("status") &&
    (message.includes("user_payment_query") || message.includes("schema cache") || message.includes("column"))
  );
}

export function isRecoverablePaymentQuerySelectError(error) {
  return isMissingLinkedPaymentColumnError(error) || isMissingStatusColumnError(error);
}

export function paymentQueryStatusOrDefault(status) {
  return PAYMENT_QUERY_STATUSES.has(status) ? status : "pending";
}

function normalizePaymentQueryRows(rows) {
  return (rows ?? []).map((row) => ({
    ...row,
    status: paymentQueryStatusOrDefault(row.status),
  }));
}

async function selectPaymentQueries({ userId, limit = 100 }) {
  if (!userId) return { data: [], error: null };

  let lastError = null;

  for (const fields of PAYMENT_QUERY_SELECT_VARIANTS) {
    let request = supabase
      .from("user_payment_query")
      .select(fields)
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (limit != null) {
      request = request.limit(limit);
    }

    const result = await request;
    if (!result.error) {
      return { data: normalizePaymentQueryRows(result.data), error: null };
    }

    lastError = result.error;
    if (!isRecoverablePaymentQuerySelectError(result.error)) {
      return { data: null, error: result.error };
    }
  }

  return { data: null, error: lastError };
}

export function buildPaymentQueryEndpoints(builder) {
  return {
    getMyPaymentQueries: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };

        const { data, error } = await selectPaymentQueries({ userId });
        if (error) return { error };
        return { data: data ?? [] };
      },
      providesTags: ["UserPaymentQuery"],
    }),

    submitPaymentQuery: builder.mutation({
      async queryFn({
        userId,
        category,
        message,
        orderReference,
        attachmentFile,
        linkedPaymentId,
        linkedPaymentKind,
      }) {
        if (!userId) return { error: { message: "Not signed in." } };

        const trimmed = message?.trim() ?? "";
        const orderRef = orderReference?.trim() ?? "";

        if (!PAYMENT_QUERY_CATEGORIES.has(category)) {
          return { error: { message: "Please choose an issue type." } };
        }
        if (trimmed.length < 10) {
          return { error: { message: "Please write at least 10 characters." } };
        }

        let attachmentPath = null;
        if (attachmentFile) {
          try {
            attachmentPath = await uploadPaymentQueryAttachment(userId, attachmentFile);
          } catch (err) {
            return { error: { message: err?.message ?? "Could not upload attachment." } };
          }
        }

        const insertRow = {
          user_id: userId,
          category,
          message: trimmed,
          order_reference: orderRef || null,
          attachment_path: attachmentPath,
          linked_payment_id: linkedPaymentId || null,
          linked_payment_kind: linkedPaymentKind || null,
        };

        let { data, error } = await supabase
          .from("user_payment_query")
          .insert(insertRow)
          .select(PAYMENT_QUERY_FULL_SELECT)
          .single();

        if (error && isMissingLinkedPaymentColumnError(error)) {
          const { linked_payment_id: _id, linked_payment_kind: _kind, ...legacyRow } = insertRow;
          ({ data, error } = await supabase
            .from("user_payment_query")
            .insert(legacyRow)
            .select(PAYMENT_QUERY_WITH_STATUS)
            .single());
        }

        if (error && isMissingStatusColumnError(error)) {
          const { linked_payment_id: _id, linked_payment_kind: _kind, ...legacyRow } = insertRow;
          ({ data, error } = await supabase
            .from("user_payment_query")
            .insert(legacyRow)
            .select(PAYMENT_QUERY_WITH_LINKED)
            .single());
        }

        if (error) return { error };
        return { data: data ? normalizePaymentQueryRows([data])[0] : data };
      },
      invalidatesTags: ["UserPaymentQuery", "AdminPaymentQueries"],
    }),
  };
}
