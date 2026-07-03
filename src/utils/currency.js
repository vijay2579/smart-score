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
