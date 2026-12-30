import { ROUTES } from "../routes/paths.js";

const FILTER_BAR_ROUTES = new Set([
  ROUTES.mostAppeared,
  ROUTES.predictionAnalysis,
  ROUTES.mostTopics,
  ROUTES.mostKeywords,
  ROUTES.predicted,
  ROUTES.browsePaper,
  ROUTES.bookmarks,
  ROUTES.syllabusSearch,
]);

export function normalizeStudentPathname(pathname) {
  return typeof pathname === "string" ? pathname.replace(/\/+$/, "") || "/" : "";
}

/** Question filters on syllabus search stay hidden until a report exists (see GlobalFilterBar). */
export function showsGlobalFilterBar(pathname) {
  return FILTER_BAR_ROUTES.has(normalizeStudentPathname(pathname));
}
