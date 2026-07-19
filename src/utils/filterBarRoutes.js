import { ROUTES } from "../routes/paths";

export const FILTER_BAR_ROUTES = new Set([
  ROUTES.mostAppeared,
  ROUTES.predictionAnalysis,
  ROUTES.mostTopics,
  ROUTES.mostKeywords,
  ROUTES.predicted,
  ROUTES.browsePaper,
  ROUTES.bookmarks,
  ROUTES.syllabusSearch,
]);

/** Question filters on syllabus search stay hidden until a report exists (see GlobalFilterBar). */
export function showsGlobalFilterBar(pathname) {
  return FILTER_BAR_ROUTES.has(pathname);
}
