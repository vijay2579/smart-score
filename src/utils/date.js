// Shared "26 Jan 2027"-style date formatter for anywhere a
// subscription/expiry date is displayed (access badges, the overview
// page's unlocked-subjects list).
export function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
