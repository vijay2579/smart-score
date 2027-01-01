import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const SITE_ORIGIN = "https://www.smart-score.in";

const DEFAULT_META = {
  title: "Smart Score – VTU Predicted Questions & Past Papers",
  description:
    "Browse VTU 2022 & 2025 scheme previous question papers, module-wise top repeated questions, AI key topics, syllabus search, and CGPA calculator.",
};

const NOT_FOUND_META = {
  title: "Page Not Found | Smart Score",
  description: "The requested page could not be found on Smart Score.",
};

const NOINDEX_PREFIXES = ["/admin", "/account"];
const NOINDEX_EXACT_PATHS = new Set([
  "/signin",
  "/subscriptions",
  "/details",
  "/bookmarks",
  "/results",
  "/insights",
  "/compare-question-paper",
]);

function isNoIndexPath(cleanPath, matchedEntry) {
  if (NOINDEX_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`))) {
    return true;
  }
  if (NOINDEX_EXACT_PATHS.has(cleanPath) || cleanPath.startsWith("/insights/")) {
    return true;
  }
  if (cleanPath.startsWith("/share/report/")) {
    return false;
  }
  return !matchedEntry;
}

const ROUTE_META = [
  {
    match: (p) => p === "/" || p === "/dashboard",
    title: "Smart Score – VTU 2022 & 2025 Past Papers, Top Questions & Exam Prep",
    description:
      "Browse VTU Bachelor of Engineering subjects by branch, semester, and scheme (2022 & 2025). View repeated questions, previous papers, syllabus search, and CGPA tools free without sign-in.",
  },
  {
    match: (p) => p === "/questions/most-appeared",
    title: "VTU Top Repeated Questions (Module-Wise) | Smart Score",
    description:
      "Study the most frequently repeated VTU exam questions filtered by module and scheme, ranked by appearance count across previous semester papers.",
  },
  {
    match: (p) => p.startsWith("/questions/browse-paper/"),
    title: "VTU Previous Question Paper Viewer | Smart Score",
    description:
      "Read a full VTU previous semester question paper module by module with marks weightage and direct links to related exam sessions.",
  },
  {
    match: (p) => p === "/questions/browse-paper",
    title: "VTU Previous Question Papers Archive (2022 & 2025 Scheme) | Smart Score",
    description:
      "Browse and open past VTU exam question papers organized by branch, semester, subject code, and exam session.",
  },
  {
    match: (p) => p.startsWith("/questions/appearances/"),
    title: "VTU Question Previous Appearances & Exam History | Smart Score",
    description:
      "See every past VTU exam session where this question appeared, including exam date, question number, scheme, marks, and exact wording.",
  },
  {
    match: (p) => p.startsWith("/questions/most-asked-topics/"),
    title: "VTU High-Weightage Syllabus Topic Questions | Smart Score",
    description:
      "Focused VTU exam questions and marks analysis for a specific high-weightage syllabus topic across past semester papers.",
  },
  {
    match: (p) => p === "/questions/most-asked-topics",
    title: "VTU AI Key Topics & High-Weightage Concepts | Smart Score",
    description:
      "Discover the highest-weightage VTU syllabus topics ranked by past exam paper frequency so you revise what matters most first.",
  },
  {
    match: (p) => p.startsWith("/questions/most-asked-keywords/"),
    title: "VTU Recurring Exam Keyword Questions | Smart Score",
    description:
      "Explore every past VTU question containing this recurring exam keyword, grouped by exam session and marks weightage.",
  },
  {
    match: (p) => p === "/questions/most-asked-keywords",
    title: "VTU AI Keyword Trends Across Past Papers | Smart Score",
    description:
      "See the most common technical keywords and concepts appearing across VTU engineering question papers.",
  },
  {
    match: (p) => /^\/questions\/predicted\/[^/]+\/ways$/.test(p),
    title: "Multiple Ways Asked – VTU Predicted Question | Smart Score",
    description:
      "See how a predicted VTU exam question can be asked in multiple different ways across past papers and upcoming exams.",
  },
  {
    match: (p) => /^\/questions\/predicted\/[^/]+\/answer$/.test(p),
    title: "10-Mark Model Answer – VTU Predicted Question | Smart Score",
    description:
      "Read a structured 10-mark VTU exam answer with mark split, key technical points, diagram guide, and examiner tips.",
  },
  {
    match: (p) => p === "/questions/predicted",
    title: "VTU AI Predicted Questions (2022 & 2025 Scheme) | Smart Score",
    description:
      "Study 40 syllabus-aligned VTU predicted questions for 2022 and 2025 schemes with multiple ways each question can be asked and 10-mark model answers.",
  },
  {
    match: (p) => p === "/questions/prediction-analysis",
    title: "VTU Prediction Analysis Reports | Smart Score",
    description:
      "Review module-by-module VTU exam prediction reports and probable question sets generated from past papers.",
  },
  {
    match: (p) => p === "/search/syllabus",
    title: "VTU Official Syllabus & Past Paper Search | Smart Score",
    description:
      "Search official VTU 2022 and 2025 scheme syllabus modules and instantly match topics against previous university exam questions.",
  },
  {
    match: (p) => p === "/cgpa-calculator",
    title: "VTU SGPA & CGPA Calculator (2022 & 2025 CBCS Scheme) | Smart Score",
    description:
      "Calculate your VTU semester SGPA, cumulative CGPA, and percentage conversion accurately using official VTU CBCS grading rules.",
  },
  {
    match: (p) => p === "/results",
    title: "VTU CBCS Exam Results Checker & Guide | Smart Score",
    description:
      "Access official VTU CBCS semester results portals quickly and convert your marks into SGPA and CGPA.",
  },
  {
    match: (p) => p === "/insights" || p.startsWith("/insights/"),
    title: "VTU Exam Pattern Insights & Analytics | Smart Score",
    description:
      "Explore data-driven VTU exam trends, module marks weightage, and subject difficulty insights across engineering branches.",
  },
  {
    match: (p) => p === "/compare-question-paper",
    title: "Compare VTU Question Papers Side by Side | Smart Score",
    description:
      "Compare two VTU exam question papers or test your custom paper against past university exams to spot overlaps.",
  },
  {
    match: (p) => p === "/bookmarks",
    title: "Starred VTU Study Questions | Smart Score",
    description:
      "Revisit your bookmarked VTU exam questions for fast last-minute revision.",
  },
  {
    match: (p) => p === "/privacy-policy",
    title: "Privacy Policy | Smart Score",
    description:
      "Read how Smart Score collects, uses, and protects user data, including Google AdSense advertising cookie disclosures.",
  },
  {
    match: (p) => p === "/about",
    title: "About Smart Score | VTU Exam Preparation",
    description: "Learn how Smart Score helps VTU engineering students use past-paper patterns for focused revision.",
  },
  {
    match: (p) => p === "/contact",
    title: "Contact Smart Score | VTU Student Support",
    description: "Contact Smart Score about VTU subjects, past papers, account support, payments, or privacy requests.",
  },
  {
    match: (p) => p === "/terms",
    title: "Terms of Service | Smart Score",
    description:
      "Review the Terms of Service governing use of the Smart Score VTU exam preparation platform.",
  },
  {
    match: (p) => p === "/refund-policy",
    title: "Refund & Cancellation Policy | Smart Score",
    description:
      "Read Smart Score's refund, cancellation, and payment support policy for optional paid plans.",
  },
];

function upsertMeta(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/**
 * Keeps per-route document title, meta description, Open Graph tags, and
 * canonical URL accurate across public student & legal routes so Googlebot
 * and Mediapartners-Google (AdSense) index each study tool clearly.
 * Leaves /admin/* routes untouched.
 */
export default function StudentRouteMeta() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
    if (cleanPath.startsWith("/admin")) {
      upsertMeta("name", "robots", "noindex, nofollow");
      return;
    }

    const matched = ROUTE_META.find((item) => item.match(cleanPath)) || null;
    const isSharedReport = cleanPath.startsWith("/share/report/");
    const noIndex = isNoIndexPath(cleanPath, matched);
    const entry = matched || (isSharedReport ? DEFAULT_META : noIndex ? NOT_FOUND_META : DEFAULT_META);

    document.title = entry.title;
    upsertMeta("name", "robots", noIndex ? "noindex, nofollow" : "index, follow");
    upsertMeta("name", "description", entry.description);
    upsertMeta("property", "og:title", entry.title);
    upsertMeta("property", "og:description", entry.description);
    upsertMeta("name", "twitter:title", entry.title);
    upsertMeta("name", "twitter:description", entry.description);

    const params = new URLSearchParams(search);
    const canonicalParams = new URLSearchParams();
    if (cleanPath.startsWith("/questions/") || cleanPath === "/search/syllabus") {
      for (const key of ["branch", "sem", "subject"]) {
        const val = params.get(key)?.trim();
        if (val) canonicalParams.set(key, val);
      }
    }
    const querySuffix = canonicalParams.toString() ? `?${canonicalParams.toString()}` : "";
    upsertCanonical(`${SITE_ORIGIN}${cleanPath === "/" ? "/dashboard" : cleanPath}${querySuffix}`);
  }, [pathname, search]);

  return null;
}
