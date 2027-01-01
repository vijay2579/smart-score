import { ROUTES } from "../routes/paths.js";

export const STUDENT_PAGES = Object.freeze([
  { key: "dashboard", path: ROUTES.dashboard, label: "Overview" },
  { key: "mostAppeared", path: ROUTES.mostAppeared, label: "Top Questions" },
  { key: "predictionAnalysis", path: ROUTES.predictionAnalysis, label: "Previous Paper Prediction" },
  { key: "mostTopics", path: ROUTES.mostTopics, label: "AI Key Topics" },
  { key: "mostKeywords", path: ROUTES.mostKeywords, label: "AI Keyword Trends" },
  { key: "predicted", path: ROUTES.predicted, label: "Predicted Questions" },
  { key: "browsePaper", path: ROUTES.browsePaper, label: "Paper Archive" },
  { key: "bookmarks", path: ROUTES.bookmarks, label: "Starred questions" },
  { key: "syllabusSearch", path: ROUTES.syllabusSearch, label: "Syllabus Search" },
  { key: "insights", path: ROUTES.insights, label: "Predicted Questions Reports" },
  { key: "insightReport", path: `${ROUTES.insights}/:reportId`, label: "Personal report detail" },
  { key: "compareQuestionPaper", path: ROUTES.compareQuestionPaper, label: "Compare Question Paper" },
  { key: "vtuResults", path: ROUTES.vtuResults, label: "VTU Results" },
  { key: "subscriptions", path: ROUTES.subscriptions, label: "Subscriptions" },
  { key: "details", path: ROUTES.details, label: "Profile" },
]);

export function pageKeyForPath(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (/^\/insights\/[^/]+$/.test(path)) return "insightReport";
  if (path.startsWith(`${ROUTES.browsePaper}/`)) return "browsePaper";
  if (path.startsWith(`${ROUTES.mostTopics}/`)) return "mostTopics";
  if (path.startsWith(`${ROUTES.mostKeywords}/`)) return "mostKeywords";
  if (path.startsWith(`${ROUTES.questionAppearances}/`)) return "mostAppeared";
  if (path.startsWith(`${ROUTES.predicted}/`)) return "predicted";
  return STUDENT_PAGES.find((page) => page.path === path)?.key ?? null;
}

/** A malformed/missing policy is unavailable, never an implicit public fallback. */
export function normalizePageAccess(rows) {
  if (!Array.isArray(rows) || rows.length !== STUDENT_PAGES.length) return null;
  const result = {};
  for (const row of rows) {
    if (!STUDENT_PAGES.some((page) => page.key === row?.page_key) ||
        typeof row.login_required !== "boolean" || Object.hasOwn(result, row.page_key)) return null;
    result[row.page_key] = row.login_required;
  }
  return result;
}
