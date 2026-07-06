import { formatPaymentAmount as formatPaymentAmountValue } from "./currency";
import { formatDate } from "./date";
import { subjectDisplayLines, subjectInvoiceLines, subjectPaymentLabel } from "./subjectDisplay";

const SELLER = {
  name: "Smart Score",
  tagline: "Exam preparation platform for engineering students",
  supportEmail: "support@smartscore.app",
};

function shortInvoiceNumber(id) {
  if (!id) return "—";
  return String(id).replace(/-/g, "").slice(0, 8).toUpperCase();
}

export function customerFromProfile(profile, user) {
  const name =
    profile?.full_name ||
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
    "Student";

  return {
    name,
    email: user?.email ?? "",
    phone: profile?.phone ?? "",
  };
}

export function invoiceFromSubscriptionOrder(order, { profile, user }) {
  const items = (order.payment_order_item ?? []).map((item) => {
    const { description, descriptionSub } = subjectInvoiceLines(item.subject, item.validity_days ?? 180);
    return {
      description,
      descriptionSub,
      quantity: 1,
      unitPrice: Number(item.base_amount ?? 0),
      amount: Number(item.base_amount ?? 0),
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const total = Number(order.amount_paid ?? order.amount_total ?? 0);
  const discountAmount = Math.max(0, Math.round((subtotal - total) * 100) / 100);
  const discountPercent = Number(order.discount_percent ?? 0);

  return {
    invoiceNumber: shortInvoiceNumber(order.id),
    orderId: order.id,
    invoiceDate: order.created_at,
    type: "subscription",
    typeLabel: "Subject subscription",
    seller: SELLER,
    customer: customerFromProfile(profile, user),
    lineItems:
      items.length > 0
        ? items
        : [
            {
              description: "Subject subscription unlock",
              descriptionSub: null,
              quantity: 1,
              unitPrice: total,
              amount: total,
            },
          ],
    subtotal: items.length > 0 ? subtotal : total,
    discountLabel: discountAmount > 0 ? `Bundle discount (${discountPercent}%)` : null,
    discountAmount,
    total,
    currency: order.currency ?? "INR",
    paymentMethod: order.payment_gateway || "Razorpay (Online)",
    gatewayOrderId: order.gateway_order_id ?? null,
    gatewayPaymentId: order.gateway_payment_id ?? null,
    status: order.status === "completed" ? "Paid" : order.status,
  };
}

export function invoiceFromCreditOrder(order, { profile, user }) {
  const credits = Number(order.credits ?? 0);
  const total = Number(order.amount_paid ?? order.amount_total ?? 0);

  return {
    invoiceNumber: shortInvoiceNumber(order.id),
    orderId: order.id,
    invoiceDate: order.created_at,
    type: "credit",
    typeLabel: "Search credits",
    seller: SELLER,
    customer: customerFromProfile(profile, user),
    lineItems: [
      {
        description: `Units & Modules search credits — ${credits} credit${credits === 1 ? "" : "s"}`,
        quantity: 1,
        unitPrice: total,
        amount: total,
      },
    ],
    subtotal: total,
    discountLabel: null,
    discountAmount: 0,
    total,
    currency: order.currency ?? "INR",
    paymentMethod: order.payment_gateway || "Razorpay (Online)",
    gatewayOrderId: order.gateway_order_id ?? null,
    gatewayPaymentId: order.gateway_payment_id ?? null,
    status: order.status === "completed" ? "Paid" : order.status,
  };
}

export function paymentDescription(payment) {
  if (payment.kind === "credit") {
    const credits = payment.credits ?? 0;
    return `${credits} search credit${credits === 1 ? "" : "s"}`;
  }

  const subjects = (payment.payment_order_item ?? [])
    .map((item) => subjectPaymentLabel(item.subject))
    .filter(Boolean);

  return subjects.length > 0 ? subjects.join(", ") : "Subject unlock";
}

export function subjectUnlockCreditLine(creditsPerSubject, subject) {
  const amount = Math.max(0, Number(creditsPerSubject) || 0);
  if (amount === 0) return null;

  const code = subject?.canonical_name?.trim() || subject?.full_name?.trim() || "this subject";
  const creditWord = amount === 1 ? "credit" : "credits";

  return `${amount} search ${creditWord} added for buying ${code}`;
}

export function paymentTypeLabel(kind) {
  return kind === "credit" ? "Search credits" : "Subscription";
}

export function formatPaymentAmount(payment) {
  const amount = payment.amount_paid ?? payment.amount_total ?? 0;
  return formatPaymentAmountValue(amount, payment.currency ?? "INR");
}

export function invoiceForPayment(payment, { profile, user }) {
  return payment.kind === "credit"
    ? invoiceFromCreditOrder(payment, { profile, user })
    : invoiceFromSubscriptionOrder(payment, { profile, user });
}

export function formatPaymentDate(payment) {
  return formatDate(payment.created_at);
}

export function paymentOrderReference(payment) {
  return payment.gateway_payment_id || payment.gateway_order_id || payment.id || "";
}

export function paymentOrderReferences(payment) {
  const refs = [payment.gateway_payment_id, payment.gateway_order_id, payment.id]
    .filter(Boolean)
    .map((value) => String(value).trim())
    .filter(Boolean);

  return [...new Set(refs)];
}

export function paymentDisputePrefill(payment) {
  const date = formatPaymentDate(payment);
  const amount = formatPaymentAmount(payment);
  const description = paymentDescription(payment);
  const reference = paymentOrderReference(payment);

  return {
    category: "dispute",
    orderReference: reference,
    paymentOnFile: true,
    linkedPaymentId: payment.id,
    linkedPaymentKind: payment.kind,
    paymentSummary: `${date} · ${amount} · ${description}`,
  };
}
