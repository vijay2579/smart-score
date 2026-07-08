const MS_PER_DAY = 1000 * 60 * 60 * 24;

// Shared "26 Jan 2027"-style date formatter for anywhere a
// subscription/expiry date is displayed (access badges, the overview
// page's unlocked-subjects list).
export function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Admin tables show an em dash when a date is missing. */
export function formatDateOrDash(iso) {
  return iso ? formatDate(iso) : "—";
}

/** Date + time for admin audit tables. */
export function formatDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDateTimeOrDash(iso) {
  return iso ? formatDateTime(iso) : "—";
}

export function daysUntil(iso) {
  if (!iso) return null;
  return Math.max(Math.ceil((new Date(iso).getTime() - Date.now()) / MS_PER_DAY), 0);
}

// Compact copy for the filter-bar access badge — emphasises what's
// included and how much time is left rather than a bare expiry date.
export function subjectAccessBadge({ expiresAt }) {
  const days = daysUntil(expiresAt);

  if (days === null) {
    return { text: "Full access — questions, papers & predictions", variant: "green" };
  }
  if (days === 0) {
    return { text: "Access expires today — renew to keep studying", variant: "amber" };
  }
  if (days <= 14) {
    return {
      text: `${days} day${days === 1 ? "" : "s"} left — renew before ${formatDate(expiresAt)}`,
      variant: "amber",
    };
  }
  if (days <= 60) {
    return { text: `${days} days of full access left`, variant: "green" };
  }
  return { text: "Full access — questions, papers & predictions", variant: "green" };
}
