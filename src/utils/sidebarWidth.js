import {
  ADMIN_NAV_SECTIONS,
  AI_INSIGHT_NAV_ITEMS,
  OVERVIEW_NAV_ITEM,
  PAST_PAPER_NAV_ITEMS,
  SUBSCRIPTIONS_NAV_ITEM,
  VTU_RESULTS_NAV_ITEM,
} from "../config/sidebarNav";
import { AI_INSIGHTS_NAV_LABEL, PAST_PAPERS_NAV_LABEL } from "../routes/paths";

/** Matches `.sidebar--collapsed` / collapsed overlay offset. */
export const SIDEBAR_COLLAPSED_WIDTH = "3.25rem";

/**
 * Pixel width that fits the widest sidebar row (icon + label [+ trailing/chevron]
 * + paddings) for the current nav set. Used so the rail isn’t wider than needed.
 */
export function measureExpandedSidebarWidthPx({
  includeAdmin = false,
  includeSubscriptions = false,
} = {}) {
  if (typeof document === "undefined") return null;

  const rootFs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const fontFamily = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;

  const textW = (text, sizeRem, weight = "600") => {
    ctx.font = `${weight} ${sizeRem * rootFs}px ${fontFamily}`;
    return ctx.measureText(text).width;
  };

  // Keep in sync with Sidebar.scss row metrics.
  const navPadX = 0.625 * 2 * rootFs;
  const icon = 0.875 * rootFs;
  const gap = 0.4 * rootFs;
  const trailing = 0.875 * rootFs;
  const chevron = 0.8125 * rootFs;
  const linkPr = 0.55 * rootFs;
  const nestedPl = 1.35 * rootFs;
  const topPl = 0.55 * rootFs;

  let max = 0;

  const topLevel = (label, { weight = "600", withChevron = false } = {}) => {
    max = Math.max(
      max,
      navPadX +
        topPl +
        linkPr +
        icon +
        gap +
        textW(label, 0.8125, weight) +
        (withChevron ? gap + chevron : 0),
    );
  };

  const nested = (label, { withTrailing = false } = {}) => {
    max = Math.max(
      max,
      navPadX +
        nestedPl +
        linkPr +
        icon +
        gap +
        textW(label, 0.75) +
        (withTrailing ? gap + trailing : 0),
    );
  };

  topLevel(OVERVIEW_NAV_ITEM.label);
  if (includeSubscriptions) topLevel(SUBSCRIPTIONS_NAV_ITEM.label);
  topLevel(VTU_RESULTS_NAV_ITEM.label);
  topLevel(AI_INSIGHTS_NAV_LABEL, { weight: "700", withChevron: true });
  topLevel(PAST_PAPERS_NAV_LABEL, { weight: "700", withChevron: true });
  topLevel("Sign out");

  for (const item of AI_INSIGHT_NAV_ITEMS) {
    nested(item.label, { withTrailing: Boolean(item.trailingIcon) });
  }
  for (const item of PAST_PAPER_NAV_ITEMS) {
    nested(item.label, { withTrailing: Boolean(item.trailingIcon) });
  }
  if (includeAdmin) {
    for (const section of ADMIN_NAV_SECTIONS) {
      topLevel(section.label, { weight: "700", withChevron: true });
      for (const item of section.items) {
        nested(item.label, { withTrailing: Boolean(item.trailingIcon) });
      }
    }
  }

  return Math.ceil(max + 6);
}

export function syncExpandedSidebarWidthCssVar(options) {
  const px = measureExpandedSidebarWidthPx(options);
  if (px == null) return null;
  document.documentElement.style.setProperty("--app-sidebar-expanded-width", `${px}px`);
  return px;
}
