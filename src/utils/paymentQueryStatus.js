import { paymentOrderReferences } from "./invoice";
import { paymentQueryStatusOrDefault } from "../store/contentApi/endpoints/paymentQueries";

export const STUDENT_DISPUTE_STATUS_META = {
  pending: {
    label: "Pending review",
    tone: "amber",
    message: "We received your request and will get back to you soon.",
  },
  in_progress: {
    label: "In progress",
    tone: "blue",
    message: "Our team is looking into this dispute and will get back to you within the next 24 hours.",
  },
  resolved: {
    label: "Resolved",
    tone: "green",
    message: "This dispute has been resolved.",
  },
  dismissed: {
    label: "Closed",
    tone: "neutral",
    message: "This request was closed. Contact us again if you still need help.",
  },
};

export function studentDisputeStatusMeta(status) {
  const normalized = paymentQueryStatusOrDefault(status);
  return STUDENT_DISPUTE_STATUS_META[normalized] ?? STUDENT_DISPUTE_STATUS_META.pending;
}

export function paymentLinkedKey(kind, paymentId) {
  if (!kind || !paymentId) return null;
  return `${kind}:${paymentId}`;
}

function isNewer(candidate, existing) {
  return new Date(candidate.created_at).getTime() > new Date(existing.created_at).getTime();
}

export function buildPaymentQueryByPaymentLookup(queries) {
  const byLinked = new Map();
  const byOrderRef = new Map();
  const byPaymentId = new Map();

  for (const query of queries ?? []) {
    const normalized = {
      ...query,
      status: paymentQueryStatusOrDefault(query.status),
    };

    if (query.linked_payment_id) {
      const paymentId = String(query.linked_payment_id);
      const existingById = byPaymentId.get(paymentId);
      if (!existingById || isNewer(normalized, existingById)) {
        byPaymentId.set(paymentId, normalized);
      }
    }

    if (query.linked_payment_id && query.linked_payment_kind) {
      const key = paymentLinkedKey(query.linked_payment_kind, query.linked_payment_id);
      const existing = byLinked.get(key);
      if (!existing || isNewer(normalized, existing)) {
        byLinked.set(key, normalized);
      }
    }

    const ref = query.order_reference?.trim();
    if (ref) {
      const existing = byOrderRef.get(ref);
      if (!existing || isNewer(normalized, existing)) {
        byOrderRef.set(ref, normalized);
      }
    }
  }

  return { byLinked, byOrderRef, byPaymentId };
}

export function findPaymentQueryForPayment(lookup, payment) {
  if (!lookup || !payment) return null;

  const linkedKey = paymentLinkedKey(payment.kind, payment.id);
  if (linkedKey && lookup.byLinked.has(linkedKey)) {
    return lookup.byLinked.get(linkedKey);
  }

  const paymentId = payment.id ? String(payment.id) : null;
  if (paymentId && lookup.byPaymentId?.has(paymentId)) {
    return lookup.byPaymentId.get(paymentId);
  }

  for (const ref of paymentOrderReferences(payment)) {
    if (lookup.byOrderRef.has(ref)) {
      return lookup.byOrderRef.get(ref);
    }
  }

  return null;
}

export function canRaisePaymentDispute(query) {
  if (!query) return true;
  return query.status === "dismissed";
}
