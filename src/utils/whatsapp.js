/**
 * Normalize a phone number to wa.me format (country code + number, digits only).
 * wa.me links require the full international format — a bare 10-digit Indian
 * number fails with "country code not found". This app is India-only, so a
 * 10-digit number (or 11 digits with a leading 0) gets the +91 prefix.
 */
export function normalizeWhatsappNumber(raw) {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsappUrl(rawNumber, message) {
  const digits = normalizeWhatsappNumber(rawNumber);
  if (!digits) return null;
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${digits}${query}`;
}
