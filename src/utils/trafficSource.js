// Pure helpers for the admin "Traffic & visitors" page and the visit tracker.
// Kept free of React/Supabase imports so they can be unit-tested with Node.

export const TRAFFIC_SOURCE_LABELS = {
  direct: "Direct",
  whatsapp: "WhatsApp",
  share_link: "Shared report link",
  google: "Google",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  telegram: "Telegram",
  x: "X / Twitter",
  linkedin: "LinkedIn",
  email: "Email",
  internal: "In-app navigation",
  referral: "Other websites",
  other: "Other",
};

const SOURCE_PATTERNS = [
  [/whatsapp|wa\.me/, "whatsapp"],
  [/instagram/, "instagram"],
  [/facebook|fb\.(com|me)/, "facebook"],
  [/google|googleusercontent/, "google"],
  [/youtube|youtu\.be/, "youtube"],
  [/telegram|t\.me/, "telegram"],
  [/linkedin/, "linkedin"],
  [/twitter|(^|\.)x\.com|t\.co/, "x"],
  [/mail|outlook|gmail/, "email"],
];

const UTM_ALIASES = {
  wa: "whatsapp",
  whatsapp: "whatsapp",
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  fb: "facebook",
  facebook: "facebook",
  google: "google",
  yt: "youtube",
  youtube: "youtube",
  tg: "telegram",
  telegram: "telegram",
  twitter: "x",
  x: "x",
  linkedin: "linkedin",
  email: "email",
  newsletter: "email",
};

/** Hostname without "www." and port, or "" when not a valid http(s) URL. */
export function referrerHost(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Which channel brought this page view.
 * utm_source wins; then same-site referrer; then known networks; then "referral".
 * Views of a shared report (/share/:token) with no referrer come from a
 * pasted/shared link, usually WhatsApp, so they are labelled share_link.
 */
export function classifyTrafficSource({ referrer, host, path, utmSource } = {}) {
  const utm = String(utmSource ?? "").trim().toLowerCase();
  if (utm) {
    if (UTM_ALIASES[utm]) return UTM_ALIASES[utm];
    if (utm.startsWith("wa")) return "whatsapp";
    return "other";
  }
  const refHost = referrerHost(referrer);
  const own = String(host ?? "").toLowerCase().replace(/^www\./, "");
  if (refHost && own && (refHost === own || refHost.endsWith(`.${own}`))) return "internal";
  if (refHost) {
    for (const [pattern, source] of SOURCE_PATTERNS) {
      if (pattern.test(refHost)) return source;
    }
    return "referral";
  }
  if (typeof path === "string" && path.startsWith("/share/")) return "share_link";
  return "direct";
}

/** Percent change from previous to current, or null when previous is 0. */
export function percentChange(current, previous) {
  const c = Number(current) || 0;
  const p = Number(previous) || 0;
  if (p === 0) return c === 0 ? 0 : null;
  return Math.round(((c - p) / p) * 1000) / 10;
}

/** "45s", "3m 20s", "1h 05m". */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export const TRAFFIC_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

/**
 * Turns two <input type="date"> values (YYYY-MM-DD, site timezone) into
 * timestamps at local midnight / end of day. Returns null unless both parse.
 */
export function customRangeFromDates(startDate, endDate, offset = "+05:30") {
  const ok = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  if (!ok(startDate) || !ok(endDate) || endDate < startDate) return null;
  return {
    start: `${startDate}T00:00:00${offset}`,
    end: `${endDate}T23:59:59.999${offset}`,
  };
}

/** Bounce rate (%) from an overview row. */
export function bounceRate(overview) {
  const sessions = Number(overview?.sessions) || 0;
  if (!sessions) return 0;
  return Math.round(((Number(overview?.bounced_sessions) || 0) / sessions) * 1000) / 10;
}

/** "31 Dec 2026" for a timestamp, in India time (admin page shows IST). */
export function formatDayIST(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

// Sandbox preview / local hosts: never counted as real traffic.
const PREVIEW_HOST_RE = /(^localhost$|\.manus\.computer$|^127\.0\.0\.1$)/i;

export function isPreviewHost(hostname) {
  return PREVIEW_HOST_RE.test(String(hostname || ""));
}

