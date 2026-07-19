export const REPORT_SECTION_IDS = {
  query: "report-query",
  overview: "report-overview",
  coverage: "report-coverage",
  time: "report-time",
  priority: "report-priority",
  breakdown: "report-breakdown",
  plans: "report-plans",
  guide: "report-guide",
  questions: "report-questions",
  paywall: "report-paywall",
};

/** Sections visible without unlocking the subject (search query + overview + coverage). */
export const REPORT_PAYWALL_PREVIEW_SECTION_IDS = new Set([
  REPORT_SECTION_IDS.query,
  REPORT_SECTION_IDS.overview,
  REPORT_SECTION_IDS.coverage,
]);

export const SCROLL_SPY_LOCK_MS = 1000;
const SCROLL_OFFSET_GAP = 10;
const SECTION_ACTIVATION_BUFFER = 40;

export function buildReportSectionNav({
  isPreview = false,
  hasGuide = true,
  paywallPreview = false,
} = {}) {
  const sections = [
    { id: REPORT_SECTION_IDS.query, label: "Search query" },
    { id: REPORT_SECTION_IDS.overview, label: "Overview" },
  ];

  if (!isPreview || paywallPreview) {
    sections.push({ id: REPORT_SECTION_IDS.coverage, label: "Coverage" });
  }

  const lockedSections = [
    { id: REPORT_SECTION_IDS.time, label: "Time crunch" },
    { id: REPORT_SECTION_IDS.priority, label: "Priorities" },
    { id: REPORT_SECTION_IDS.breakdown, label: "Breakdown" },
  ];

  if (!isPreview) {
    lockedSections.push({ id: REPORT_SECTION_IDS.plans, label: "Study plans" });
  }

  if (hasGuide) {
    lockedSections.push({ id: REPORT_SECTION_IDS.guide, label: "Guidance" });
  }

  if (paywallPreview) {
    sections.push(...lockedSections.map((section) => ({ ...section, locked: true })));
    return sections;
  }

  sections.push(...lockedSections);
  return sections;
}

export function isReportSectionLocked(sectionId, { paywallPreview = false } = {}) {
  if (!paywallPreview) return false;
  return !REPORT_PAYWALL_PREVIEW_SECTION_IDS.has(sectionId);
}

export function getScrollParent(element) {
  let node = element;

  while (node) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
      return node;
    }
    node = node.parentElement;
  }

  return document.scrollingElement ?? document.documentElement;
}

export function getScrollMarker(_scrollRoot, sectionNavEl) {
  if (!sectionNavEl) return 72 + SCROLL_OFFSET_GAP;
  return sectionNavEl.offsetHeight + SCROLL_OFFSET_GAP;
}

export function resolveActiveSection(scrollRoot, sectionNavEl, sections) {
  const marker = getScrollMarker(scrollRoot, sectionNavEl) + SECTION_ACTIVATION_BUFFER;
  const rootRect = scrollRoot?.getBoundingClientRect();
  let activeId = sections[0]?.id;

  for (const section of sections) {
    const el = document.getElementById(section.id);
    if (!el) continue;

    const top = rootRect
      ? el.getBoundingClientRect().top - rootRect.top
      : el.getBoundingClientRect().top;

    if (top <= marker) {
      activeId = section.id;
    }
  }

  return activeId ?? sections[0]?.id;
}

export function scrollToReportSection(scrollRoot, sectionId, sectionNavEl) {
  const target = document.getElementById(sectionId);
  if (!target) return;

  const marker = getScrollMarker(scrollRoot, sectionNavEl);
  const previousMargin = target.style.scrollMarginTop;
  target.style.scrollMarginTop = `${marker}px`;
  target.scrollIntoView({ behavior: "smooth", block: "start" });

  window.setTimeout(() => {
    target.style.scrollMarginTop = previousMargin;
  }, SCROLL_SPY_LOCK_MS);
}

export function scrollChipIntoView(sectionNavEl, chipEl) {
  const chips = sectionNavEl?.querySelector(".report-section-nav__chips");
  if (!chips || !chipEl) return;

  const chipLeft = chipEl.offsetLeft;
  const chipRight = chipLeft + chipEl.offsetWidth;
  const viewLeft = chips.scrollLeft;
  const viewRight = viewLeft + chips.clientWidth;

  if (chipLeft < viewLeft) {
    chips.scrollTo({ left: chipLeft - 8, behavior: "smooth" });
  } else if (chipRight > viewRight) {
    chips.scrollTo({ left: chipRight - chips.clientWidth + 8, behavior: "smooth" });
  }
}
