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

export function showsGlobalFilterBar(pathname) {
  return FILTER_BAR_ROUTES.has(pathname);
}
