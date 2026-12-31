// Run with: npm test  (node --test tests/)
import assert from "node:assert/strict";
import test from "node:test";
import {
  TRAFFIC_PRESETS,
  bounceRate,
  classifyTrafficSource,
  customRangeFromDates,
  formatDuration,
  isPreviewHost,
  percentChange,
  referrerHost,
} from "../src/utils/trafficSource.js";
import { READINESS_STATUS, buildAdsenseChecklist, isOwnDomain, summarizeChecklist } from "../src/utils/adsenseReadiness.js";

test("referrerHost strips www and rejects non-web referrers", () => {
  assert.equal(referrerHost("https://www.Google.com/search?q=vtu"), "google.com");
  assert.equal(referrerHost("android-app://com.whatsapp"), "");
  assert.equal(referrerHost(""), "");
  assert.equal(referrerHost("not a url"), "");
});

test("classifyTrafficSource uses utm, then referrer, then share-link fallback", () => {
  const host = "smtscore-fmjpyw9k.manus.space";
  assert.equal(classifyTrafficSource({ referrer: "", host, path: "/dashboard" }), "direct");
  assert.equal(classifyTrafficSource({ referrer: "", host, path: "/share/abc" }), "share_link");
  assert.equal(classifyTrafficSource({ referrer: "https://chat.whatsapp.com/X", host, path: "/" }), "whatsapp");
  assert.equal(classifyTrafficSource({ referrer: "https://lm.facebook.com/l.php", host, path: "/" }), "facebook");
  assert.equal(classifyTrafficSource({ referrer: "https://www.google.com/", host, path: "/" }), "google");
  assert.equal(classifyTrafficSource({ referrer: `https://${host}/admin`, host, path: "/admin" }), "internal");
  assert.equal(classifyTrafficSource({ referrer: "https://example.edu/blog", host, path: "/" }), "referral");
  // utm_source wins over the referrer
  assert.equal(classifyTrafficSource({ referrer: "https://www.google.com/", host, path: "/", utmSource: "IG" }), "instagram");
  assert.equal(classifyTrafficSource({ referrer: "", host, path: "/", utmSource: "wa_campaign" }), "whatsapp");
  assert.equal(classifyTrafficSource({ referrer: "", host, path: "/", utmSource: "partner" }), "other");
});

test("isPreviewHost keeps sandbox previews out of real traffic data", () => {
  assert.equal(isPreviewHost("8328-i74v1ngce5j4f3bcu3l0i-61ae08cf.sg1.manus.computer"), true);
  assert.equal(isPreviewHost("localhost"), true);
  assert.equal(isPreviewHost("127.0.0.1"), true);
  assert.equal(isPreviewHost("smtscore-fmjpyw9k.manus.space"), false);
  assert.equal(isPreviewHost("smartscore.in"), false);
});

test("percentChange handles zero baselines", () => {
  assert.equal(percentChange(0, 0), 0);
  assert.equal(percentChange(5, 0), null);
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
});

test("customRangeFromDates builds full local days and validates order", () => {
  assert.equal(customRangeFromDates("", ""), null);
  assert.equal(customRangeFromDates("2026-12-29", "2026-12-28"), null);
  assert.equal(customRangeFromDates("28/12/2026", "2026-12-28"), null);
  const r = customRangeFromDates("2026-12-01", "2026-12-31");
  assert.deepEqual(r, { start: "2026-12-01T00:00:00+05:30", end: "2026-12-31T23:59:59.999+05:30" });
});

test("formatDuration, bounceRate and presets", () => {
  assert.equal(formatDuration(0), "0s");
  assert.equal(formatDuration(45), "45s");
  assert.equal(formatDuration(200), "3m 20s");
  assert.equal(formatDuration(3900), "1h 05m");
  assert.equal(bounceRate({ sessions: 4, bounced_sessions: 1 }), 25);
  assert.equal(bounceRate({ sessions: 0, bounced_sessions: 3 }), 0);
  assert.deepEqual(
    TRAFFIC_PRESETS.map((p) => p.value),
    ["today", "yesterday", "week", "month", "7d", "30d"],
  );
});

test("isOwnDomain rejects hosting subdomains", () => {
  assert.equal(isOwnDomain("smtscore-fmjpyw9k.manus.space"), false);
  assert.equal(isOwnDomain("8328-x.manus.computer"), false);
  assert.equal(isOwnDomain("localhost"), false);
  assert.equal(isOwnDomain("smartscore.in"), true);
});

test("AdSense checklist reflects the traffic snapshot", () => {
  const empty = buildAdsenseChecklist({}, { hostname: "smartscore.in" });
  assert.equal(empty.find((i) => i.id === "legal").status, READINESS_STATUS.done);
  assert.equal(empty.find((i) => i.id === "domain").status, READINESS_STATUS.done);
  assert.equal(empty.find((i) => i.id === "tracked-days").status, READINESS_STATUS.todo);
  assert.equal(empty.find((i) => i.id === "volume").status, READINESS_STATUS.todo);

  const half = buildAdsenseChecklist({ daysWithTraffic14: 7, viewsDaily7: 10 }, { hostname: "a.manus.space" });
  assert.equal(half.find((i) => i.id === "tracked-days").status, READINESS_STATUS.in_progress);
  assert.equal(half.find((i) => i.id === "domain").status, READINESS_STATUS.todo);

  const ready = buildAdsenseChecklist(
    { daysWithTraffic14: 14, viewsDaily7: 80, visitors7: 300, visitorsPrev7: 250, engagedPages: 6, mobileShare: 85 },
    { hostname: "smartscore.in" },
  );
  assert.equal(ready.find((i) => i.id === "tracked-days").status, READINESS_STATUS.done);
  assert.equal(ready.find((i) => i.id === "volume").status, READINESS_STATUS.done);
  assert.equal(ready.find((i) => i.id === "growth").status, READINESS_STATUS.done);
  assert.equal(ready.find((i) => i.id === "engaged").status, READINESS_STATUS.done);
  assert.equal(ready.find((i) => i.id === "mobile").status, READINESS_STATUS.done);
  assert.equal(ready.find((i) => i.id === "ads").status, READINESS_STATUS.todo);

  const summary = summarizeChecklist(ready);
  assert.equal(summary.done, 7);
  assert.equal(summary["to do"], 1);

  const noGrowth = buildAdsenseChecklist({ visitors7: 0, visitorsPrev7: 40 });
  assert.equal(noGrowth.find((i) => i.id === "growth").status, READINESS_STATUS.in_progress);
});
