import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildSubjectDeepLink,
  cleanSchemeName,
  curatePublicSubjects,
} from "../src/utils/publicVtuBrowse.js";

const rootDir = path.resolve(import.meta.dirname, "..");

// Re-test the exact route guard exported by AdSenseContext by parsing its pure function.
// Because AdSenseContext imports React/Supabase, we verify both index.html/sitemap invariants
// and import isStudentAdRoute directly via a lightweight check or source contract.
const adsenseContextSource = fs.readFileSync(
  path.join(rootDir, "src/context/AdSenseContext.jsx"),
  "utf8",
);

// Extract and evaluate the pure isStudentAdRoute function for direct behavior tests.
const fnMatch = adsenseContextSource.match(
  /export function isStudentAdRoute\([\s\S]*?\n\}/,
);
assert.ok(fnMatch, "isStudentAdRoute must be exported in AdSenseContext.jsx");
const isStudentAdRoute = new Function(
  `${fnMatch[0].replace(/^export /, "")}\nreturn isStudentAdRoute;`,
)();

test("index.html uses google-adsense-account meta instead of global adsbygoogle.js script", () => {
  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  assert.match(html, /meta\s+name="google-adsense-account"\s+content="ca-pub-6180310286202813"/);
  assert.doesNotMatch(html, /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/);
});

test("isStudentAdRoute strictly blocks all admin, auth, account, legal, personal, and 404 routes", () => {
  const blocked = [
    "/admin",
    "/admin/",
    "/admin/signin",
    "/admin/users",
    "/admin/settings",
    "/admin/traffic",
    "/admin/insights",
    "/account/signin",
    "/signin",
    "/privacy-policy",
    "/terms",
    "/refund-policy",
    "/about",
    "/contact",
    "/subscriptions",
    "/details",
    "/bookmarks",
    "/results",
    "/non-existent-404-page",
  ];
  for (const route of blocked) {
    assert.equal(isStudentAdRoute(route, { isAuthenticated: false }), false, `guest blocked: ${route}`);
    assert.equal(isStudentAdRoute(route, { isAuthenticated: true }), false, `auth blocked: ${route}`);
  }
});

test("isStudentAdRoute blocks guest login-wall views on /insights and /compare-question-paper", () => {
  assert.equal(isStudentAdRoute("/insights", { isAuthenticated: false }), false);
  assert.equal(isStudentAdRoute("/insights/abc", { isAuthenticated: false }), false);
  assert.equal(isStudentAdRoute("/compare-question-paper", { isAuthenticated: false }), false);

  assert.equal(isStudentAdRoute("/insights", { isAuthenticated: true }), true);
  assert.equal(isStudentAdRoute("/compare-question-paper", { isAuthenticated: true }), true);
});

test("isStudentAdRoute allows public student content pages", () => {
  const allowed = [
    "/",
    "/dashboard",
    "/questions/most-appeared",
    "/questions/browse-paper",
    "/questions/browse-paper/123",
    "/questions/appearances/q-123",
    "/questions/most-asked-topics",
    "/questions/most-asked-keywords",
    "/questions/predicted",
    "/questions/prediction-analysis",
    "/search/syllabus",
    "/cgpa-calculator",
    "/share/report/token123",
  ];
  for (const route of allowed) {
    assert.equal(isStudentAdRoute(route, { isAuthenticated: false }), true, `allowed: ${route}`);
  }
});

test("curatePublicSubjects strips unverified tags, hides code-only rows, and deduplicates cards", () => {
  assert.equal(cleanSchemeName("2025 Scheme (unverified)"), "2025 Scheme");

  const sample = [
    {
      id: "chem-good",
      canonical_name: "BE-COMMON-SEM1-1BCHES102",
      full_name: "Applied Chemistry for Smart Systems",
      scheme_names: ["2025 Scheme", "2025 Scheme (unverified)"],
    },
    {
      id: "chem-dup",
      canonical_name: "BE-COMMON-SEM1-25CHC1225CHC22",
      full_name: "APPLIED CHEMISTRY FOR SMART SYSTEMS",
      scheme_names: ["2025 Scheme (unverified)"],
    },
    {
      id: "code-only",
      canonical_name: "BE-COMMON-SEM2-BETCKI205",
      full_name: "BETCKI205",
      scheme_names: ["2022 Scheme"],
    },
    {
      id: "bk-short",
      canonical_name: "BE-COMMON-SEM1-BKBKK107",
      full_name: "Balake Kannada",
      scheme_names: ["2022 Scheme"],
    },
    {
      id: "bk-long",
      canonical_name: "BE-COMMON-SEM1-BKBKK107BKBKK207",
      full_name: "Balake Kannada",
      scheme_names: ["2022 Scheme"],
    },
  ];

  const curated = curatePublicSubjects(sample);
  assert.deepEqual(
    curated.map((s) => s.id),
    ["chem-good", "bk-short"],
  );
  assert.deepEqual(curated[0].scheme_names, ["2025 Scheme"]);

  // Explicit search keeps matching rows searchable (while still hiding broken code-only rows).
  const searched = curatePublicSubjects(sample, { search: "25CHC" });
  assert.equal(searched.some((s) => s.id === "chem-dup"), true);
});

test("buildSubjectDeepLink creates clean deep-link query strings", () => {
  assert.equal(
    buildSubjectDeepLink("/questions/most-appeared", {
      branchId: "b1",
      semester: 1,
      subjectId: "s1",
    }),
    "/questions/most-appeared?branch=b1&sem=1&subject=s1",
  );
});

test("public/sitemap.xml excludes login-walled routes and includes deep-linked study pages", () => {
  const xml = fs.readFileSync(path.join(rootDir, "public/sitemap.xml"), "utf8");
  assert.doesNotMatch(xml, /<loc>https:\/\/www\.smart-score\.in\/results<\/loc>/);
  assert.doesNotMatch(xml, /<loc>https:\/\/www\.smart-score\.in\/insights<\/loc>/);
  assert.doesNotMatch(xml, /<loc>https:\/\/www\.smart-score\.in\/compare-question-paper<\/loc>/);
  assert.match(xml, /\/questions\/most-appeared\?branch=/);
  assert.match(xml, /\/questions\/browse-paper\/[0-9a-f-]+/);
});

test("PreviousAppearances navigates to a dedicated page instead of a popup modal", () => {
  const triggerSrc = fs.readFileSync(
    path.join(rootDir, "src/components/core/PreviousAppearances.jsx"),
    "utf8",
  );
  assert.doesNotMatch(triggerSrc, /createPortal|role="dialog"/);
  assert.match(triggerSrc, /ROUTES\.questionAppearances/);

  const pageSrc = fs.readFileSync(
    path.join(rootDir, "src/pages/QuestionAppearancesPage.jsx"),
    "utf8",
  );
  assert.match(pageSrc, /data-testid="appearances-back-button"/);
  assert.match(pageSrc, /placement="top"/);
  assert.match(pageSrc, /placement="infeed"/);
  assert.match(pageSrc, /placement="bottom"/);
});
