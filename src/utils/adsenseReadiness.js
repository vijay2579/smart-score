// Builds the "AdSense readiness" checklist from the traffic snapshot
// (admin_get_adsense_readiness) plus a few facts the browser can check
// (domain, legal pages). Pure so it can be unit-tested with Node.
import { percentChange } from "./trafficSource.js";

export const READINESS_STATUS = { done: "done", in_progress: "in progress", todo: "to do" };

// Small thresholds, not Google's official rules (AdSense has none published):
// they tell you whether the data looks like a real, engaged audience.
export const READINESS_TARGETS = {
  trackedDays: 14,
  dailyViews: 50,
  engagedPages: 5,
  mobileShare: 60,
};

function step(progress) {
  if (progress >= 1) return READINESS_STATUS.done;
  if (progress > 0) return READINESS_STATUS.in_progress;
  return READINESS_STATUS.todo;
}

function ratio(value, target) {
  const v = Number(value) || 0;
  return Math.max(0, Math.min(1, target > 0 ? v / target : 0));
}

export function isOwnDomain(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  return !/\.(manus\.space|manus\.computer|manusvm\.space|replit\.|vercel\.app|netlify\.app)$/.test(host);
}

/**
 * @param {object} r readiness snapshot from the RPC
 * @param {{ hostname?: string, hasPrivacyPolicy?: boolean, hasTerms?: boolean }} opts
 */
export function buildAdsenseChecklist(r = {}, opts = {}) {
  const growth = percentChange(r.visitors7, r.visitorsPrev7);
  const dailyViews = Number(r.viewsDaily7) || 0;
  return [
    {
      id: "legal",
      label: "Privacy policy, terms and refund pages",
      detail: "Public pages Google can crawl without signing in.",
      status: opts.hasPrivacyPolicy !== false && opts.hasTerms !== false ? READINESS_STATUS.done : READINESS_STATUS.todo,
      progress: opts.hasPrivacyPolicy !== false && opts.hasTerms !== false ? 1 : 0,
    },
    {
      id: "domain",
      label: "Own domain",
      detail: "AdSense reviews a domain you own, not a temporary hosting subdomain.",
      status: isOwnDomain(opts.hostname) ? READINESS_STATUS.done : READINESS_STATUS.todo,
      progress: isOwnDomain(opts.hostname) ? 1 : 0,
    },
    {
      id: "tracked-days",
      label: `Collect ${READINESS_TARGETS.trackedDays} days of traffic data`,
      detail: `${Number(r.daysWithTraffic14) || 0} of ${READINESS_TARGETS.trackedDays} days with visits in the last 14 days.`,
      status: step(ratio(r.daysWithTraffic14, READINESS_TARGETS.trackedDays)),
      progress: ratio(r.daysWithTraffic14, READINESS_TARGETS.trackedDays),
    },
    {
      id: "volume",
      label: `${READINESS_TARGETS.dailyViews}+ page views per day`,
      detail: `${Math.round(dailyViews)} views/day average over the last 7 days.`,
      status: step(ratio(dailyViews, READINESS_TARGETS.dailyViews)),
      progress: ratio(dailyViews, READINESS_TARGETS.dailyViews),
    },
    {
      id: "growth",
      label: "Audience is growing or steady",
      detail:
        growth == null
          ? "No visits in the week before last week to compare yet."
          : `${growth >= 0 ? "+" : ""}${growth}% visitors this week vs last week.`,
      status: growth != null && growth >= 0 && Number(r.visitors7) > 0 ? READINESS_STATUS.done : READINESS_STATUS.in_progress,
      progress: growth != null && growth >= 0 && Number(r.visitors7) > 0 ? 1 : 0.5,
    },
    {
      id: "engaged",
      label: `${READINESS_TARGETS.engagedPages}+ pages students actually read`,
      detail: "Pages with 5+ views and 30s+ average time (last 28 days).",
      status: step(ratio(r.engagedPages, READINESS_TARGETS.engagedPages)),
      progress: ratio(r.engagedPages, READINESS_TARGETS.engagedPages),
    },
    {
      id: "mobile",
      label: "Mobile audience measured",
      detail: `${Number(r.mobileShare) || 0}% of views from phones. AdSense requires mobile-friendly pages.`,
      status: step(ratio(r.mobileShare, READINESS_TARGETS.mobileShare)),
      progress: ratio(r.mobileShare, READINESS_TARGETS.mobileShare),
    },
    {
      id: "ads",
      label: "Apply to AdSense and add ads.txt",
      detail: "Needs your AdSense account approval and the Google-provided ads.txt line on the domain.",
      status: READINESS_STATUS.todo,
      progress: 0,
      manual: true,
    },
  ];
}

/** "3 / 8 ready, 2 in progress". */
export function summarizeChecklist(items = []) {
  return items.reduce(
    (acc, item) => {
      acc[item.status] = (acc[item.status] ?? 0) + 1;
      return acc;
    },
    { done: 0, "in progress": 0, "to do": 0 },
  );
}
