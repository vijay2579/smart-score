import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import QuestionSetAnalyticsReport from "../core/QuestionSetAnalyticsReport";
import SearchQueryPanel from "../core/SearchQueryPanel";
import { DASHBOARD_SAMPLE_REPORT } from "../../data/dashboardReportDemo";
import { ROUTES, AI_INSIGHTS_NAV_LABEL } from "../../routes/paths";
import "../../styles/component/DashboardReportPreview.scss";

const REPORT_SECTION_NAV = [
  { id: "report-query", label: "Search query" },
  { id: "report-overview", label: "Overview" },
  { id: "report-coverage", label: "Coverage" },
  { id: "report-time", label: "Time crunch" },
  { id: "report-priority", label: "Priorities" },
  { id: "report-breakdown", label: "Breakdown" },
  { id: "report-plans", label: "Study plans" },
  { id: "report-guide", label: "Guidance" },
];

const SCROLL_SPY_LOCK_MS = 1000;
const SCROLL_OFFSET_GAP = 10;

function getScrollParent(element) {
  const candidates = [];
  let node = element;

  while (node) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
      candidates.push(node);
    }
    node = node.parentElement;
  }

  return candidates[candidates.length - 1] ?? null;
}

function getScrollMarker(scrollRoot, sectionNavEl) {
  if (!sectionNavEl) return 72 + SCROLL_OFFSET_GAP;

  if (scrollRoot) {
    const rootRect = scrollRoot.getBoundingClientRect();
    const navRect = sectionNavEl.getBoundingClientRect();
    return Math.max(navRect.bottom - rootRect.top, sectionNavEl.offsetHeight) + SCROLL_OFFSET_GAP;
  }

  return sectionNavEl.offsetHeight + SCROLL_OFFSET_GAP;
}

function resolveActiveSection(scrollRoot, sectionNavEl) {
  const marker = getScrollMarker(scrollRoot, sectionNavEl);
  const rootRect = scrollRoot?.getBoundingClientRect();
  let activeId = REPORT_SECTION_NAV[0].id;

  for (const section of REPORT_SECTION_NAV) {
    const el = document.getElementById(section.id);
    if (!el) continue;

    const top = rootRect
      ? el.getBoundingClientRect().top - rootRect.top
      : el.getBoundingClientRect().top;

    if (top <= marker) {
      activeId = section.id;
    }
  }

  return activeId;
}

function scrollToReportSection(scrollRoot, sectionId, sectionNavEl) {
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

function scrollChipIntoView(sectionNavEl, chipEl) {
  const chips = sectionNavEl?.querySelector(".dashboard-report-preview__chips");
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

export default function DashboardReportPreview() {
  const sample = DASHBOARD_SAMPLE_REPORT;
  const previewRef = useRef(null);
  const sectionNavRef = useRef(null);
  const scrollRootRef = useRef(null);
  const chipRefs = useRef({});
  const scrollLockRef = useRef(false);
  const [activeSection, setActiveSection] = useState(REPORT_SECTION_NAV[0].id);

  useEffect(() => {
    scrollRootRef.current = getScrollParent(previewRef.current);
    const root = scrollRootRef.current;
    if (!root) return undefined;

    let rafId = 0;

    const syncActiveSection = () => {
      if (scrollLockRef.current) return;

      const nextActive = resolveActiveSection(root, sectionNavRef.current);

      setActiveSection((current) => (current === nextActive ? current : nextActive));
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncActiveSection);
    };

    root.addEventListener("scroll", onScroll, { passive: true });
    syncActiveSection();

    return () => {
      root.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(rafId);
    };
  }, []);

  function handleChipClick(sectionId) {
    const scrollRoot = getScrollParent(previewRef.current) ?? scrollRootRef.current;
    scrollRootRef.current = scrollRoot;

    setActiveSection(sectionId);
    scrollLockRef.current = true;
    scrollToReportSection(scrollRoot, sectionId, sectionNavRef.current);
    scrollChipIntoView(sectionNavRef.current, chipRefs.current[sectionId]);
    window.setTimeout(() => {
      scrollLockRef.current = false;
    }, SCROLL_SPY_LOCK_MS);
  }

  return (
    <div
      ref={previewRef}
      className="dashboard-report-preview"
      aria-label="Sample AI analytics report"
      data-tour="dashboard-ai-insights"
    >
      <header className="dashboard-report-preview__intro">
        <p className="dashboard-report-preview__intro-eyebrow">Preview</p>
        <h2 className="dashboard-report-preview__intro-title">
          This is how AI turns your syllabus into actionable insights — so you can{" "}
          <span className="dashboard-report-preview__intro-highlight">
            score more marks in internals and semester exams
          </span>
        </h2>
        <p className="dashboard-report-preview__intro-text">
          When you search syllabus content in{" "}
          <Link to={ROUTES.syllabusSearch} className="dashboard-report-preview__intro-link">
            {AI_INSIGHTS_NAV_LABEL}
          </Link>
          , Smart Score matches exam questions and generates a full analytics report — priorities,
          time plans, topic breakdowns, and study guidance like the sample below.
        </p>
      </header>

      <div className="dashboard-report-preview__head">
        <div className="dashboard-report-preview__head-copy">
          <span className="dashboard-report-preview__eyebrow">Sample report</span>
          <span className="dashboard-report-preview__subject">{sample.subjectName}</span>
        </div>
        <Link to={ROUTES.syllabusSearch} className="dashboard-report-preview__cta">
          Try {AI_INSIGHTS_NAV_LABEL} →
        </Link>
      </div>

      <nav
        ref={sectionNavRef}
        className="dashboard-report-preview__section-nav"
        data-tour="dashboard-section-picker"
        aria-label="Report sections"
      >
        <p className="dashboard-report-preview__section-nav-label">Report sections</p>
        <div className="dashboard-report-preview__chips" role="tablist">
          {REPORT_SECTION_NAV.map((section) => {
            const isActive = activeSection === section.id;
            return (
              <button
                key={section.id}
                ref={(node) => {
                  chipRefs.current[section.id] = node;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`dashboard-report-preview__chip${isActive ? " dashboard-report-preview__chip--active" : ""}`}
                onClick={() => handleChipClick(section.id)}
              >
                {section.label}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="dashboard-report-preview__frame">
        <div id="report-query" className="dashboard-report-preview__query-wrap">
          <SearchQueryPanel
            syllabusText={sample.syllabusText}
            subjectName={sample.subjectName}
            extractedTopics={sample.extractedTopics}
            extractedKeywords={sample.extractedKeywords}
            meta={sample.queryMeta}
            className="dashboard-report-preview__query"
          />
        </div>

        <QuestionSetAnalyticsReport
          variant="dashboard"
          questions={sample.questions}
          aiReport={sample.aiReport}
          extractedTopics={sample.extractedTopics}
          extractedKeywords={sample.extractedKeywords}
          subjectLabel={sample.subjectName}
          showMatchedQuestions={false}
          className="dashboard-report-preview__report"
        />
      </div>
    </div>
  );
}
