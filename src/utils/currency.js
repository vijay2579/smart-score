// Shared INR-first currency formatter for anywhere subject pricing is
// displayed (paywalls, the sidebar upgrade picker). Falls back to a
// plain "CODE amount" string for currencies/environments where
// Intl.NumberFormat can't resolve the given currency code.
export function formatCurrency(amount, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/** PDF-safe INR — avoids Intl currency glyphs that Helvetica cannot render. */
export function formatPdfCurrency(amount, currency = "INR", { rupeeSymbol = true } = {}) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";

  const grouped = Math.round(Math.abs(value)).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
  const sign = value < 0 ? "-" : "";

  if (currency === "INR") {
    return rupeeSymbol ? `${sign}₹ ${grouped}` : `${sign}Rs. ${grouped}`;
  }

  return `${sign}${currency} ${grouped}`;
}

/** Payment / invoice display — always shows two decimal places (e.g. ₹ 29.00). */
export function formatInvoiceAmount(amount, currency = "INR") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";

  const grouped = Math.abs(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? "-" : "";

  if (currency === "INR") {
    return `${sign}₹ ${grouped}`;
  }

  return `${sign}${currency} ${grouped}`;
}

/** Alias for payment history, admin consoles, and billing tables. */
export const formatPaymentAmount = formatInvoiceAmount;
