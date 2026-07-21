// Shared by the admin discount-tier editor and the checkout modal's
// live discount preview: the highest tier whose `minSubjects`
// threshold the number of subjects in a purchase clears wins — e.g.
// tiers of 2=>5%, 3=>10%, 5=>20% give a 4-subject checkout 10% off,
// a 2-subject checkout 5% off, a solo purchase 0% off. This is a
// property of the PURCHASE (how many different subjects are being
// bought together), never of any single subject — a subject like
// DBMS having 8 papers doesn't change its own price or discount.
export function tierPercentFor(subjectCount, tiers) {
  let percent = 0;
  for (const tier of tiers ?? []) {
    if (subjectCount >= tier.minSubjects && tier.discountPercent > percent) {
      percent = tier.discountPercent;
    }
  }
  return percent;
}

// The smallest tier a purchase hasn't reached yet, if any — powers a
// "add 1 more subject to save 10%" upsell hint in the checkout modal.
export function nextTierFor(subjectCount, tiers) {
  const upcoming = (tiers ?? [])
    .filter((t) => t.minSubjects > subjectCount)
    .sort((a, b) => a.minSubjects - b.minSubjects);
  return upcoming[0] ?? null;
}

// Renders a validity window (in days) the way a student would expect
// to read it — "6 months access" reads far better than "180 days
// access" for the common case, while still falling back cleanly for
// windows that don't land on a clean month/year boundary.
export function formatValidity(days) {
  const n = Number(days);
  if (!n || n <= 0) return "";
  if (n % 365 === 0) {
    const years = n / 365;
    return years === 1 ? "1 year access" : `${years} years access`;
  }
  if (n % 30 === 0) {
    const months = n / 30;
    return months === 1 ? "1 month access" : `${months} months access`;
  }
  return `${n} day${n === 1 ? "" : "s"} access`;
}
