import { useMemo, useRef, useState } from "react";
import useIsMobile from "../../hooks/useIsMobile";
import ReportQuestionList from "./ReportQuestionList";
import "../../styles/component/ModuleTabsAccordion.scss";

const labelFor = (unit) => (unit ? `Module ${unit}` : "Other topics");

function EmptyModule({ unit, topics = [] }) {
  return (
    <div className="module-tabs__empty">
      <p>No matched questions from past papers for this module.</p>
      {unit && topics.length > 0 ? (
        <>
          <p className="module-tabs__empty-label">Syllabus topics in this module</p>
          <ul className="module-tabs__topic-list">
            {topics.map((name) => <li key={name}>{name}</li>)}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Every module 1..5 is always shown (empty ones too), plus "Other topics" when needed. */
function withEmptyModules(groups) {
  const byUnit = new Map(groups.map((g) => [g.unit, g]));
  const units = new Set([1, 2, 3, 4, 5]);
  for (const g of groups) if (g.unit) units.add(g.unit);
  const list = Array.from(units).sort((a, b) => a - b);
  let start = 0;
  return list.map((unit) => {
    const items = byUnit.get(unit)?.items ?? [];
    const entry = { unit, items, startIndex: start, empty: items.length === 0 };
    start += items.length;
    return entry;
  }).concat(byUnit.has(0) ? [{ ...byUnit.get(0), startIndex: start, empty: false }] : []);
}

/**
 * Module-wise question groups. Desktop: tab bar with one module at a
 * time. Mobile: collapsible accordion, first module open.
 */
export default function ModuleTabsAccordion({
  groups: moduleGroups = [],
  topicsByUnit = new Map(),
  hideAppearances = false,
  includeEmptyModules = true,
  className = "",
}) {
  const isMobile = useIsMobile();
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(() => new Set([0]));
  const tabRefs = useRef([]);

  const groups = useMemo(
    () => (includeEmptyModules ? withEmptyModules(moduleGroups) : moduleGroups.map((g) => ({ ...g, empty: !g.items?.length }))),
    [includeEmptyModules, moduleGroups],
  );
  if (moduleGroups.length === 0) return null;

  if (isMobile) {
    return (
      <div className={`module-acc ${className}`}>
        {groups.map((group, index) => {
          const isOpen = open.has(index);
          return (
            <div key={group.unit ?? "other"} className={`module-acc__item${isOpen ? " is-open" : ""}`}>
              <button
                type="button"
                className="module-acc__head"
                aria-expanded={isOpen}
                onClick={() => setOpen((prev) => {
                  const next = new Set(prev);
                  if (next.has(index)) next.delete(index);
                  else next.add(index);
                  return next;
                })}
              >
                <span>{labelFor(group.unit)}</span>
                <span className="module-acc__chevron" aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="module-acc__body">
                  {group.empty ? (
                    <EmptyModule unit={group.unit} topics={topicsByUnit.get(group.unit) ?? []} />
                  ) : (
                  <ReportQuestionList
                    questions={group.items}
                    showRank
                    hideAppearances={hideAppearances}
                    startIndex={group.startIndex}
                  />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const safeActive = Math.min(active, groups.length - 1);
  const current = groups[safeActive];
  const onKeyDown = (event) => {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (safeActive + delta + groups.length) % groups.length;
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={`module-tabs ${className}`}>
      <div className="module-tabs__bar" role="tablist" aria-label="Modules" onKeyDown={onKeyDown}>
        {groups.map((group, index) => (
          <button
            key={group.unit ?? "other"}
            ref={(el) => { tabRefs.current[index] = el; }}
            type="button"
            role="tab"
            id={`module-tab-${group.unit ?? "other"}`}
            aria-selected={index === safeActive}
            aria-controls={`module-panel-${group.unit ?? "other"}`}
            tabIndex={index === safeActive ? 0 : -1}
            className={`module-tabs__tab${index === safeActive ? " is-active" : ""}`}
            onClick={() => setActive(index)}
          >
            {labelFor(group.unit)}
          </button>
        ))}
      </div>
      <div
        className="module-tabs__panel"
        role="tabpanel"
        id={`module-panel-${current.unit ?? "other"}`}
        aria-labelledby={`module-tab-${current.unit ?? "other"}`}
      >
        {current.empty ? (
          <EmptyModule unit={current.unit} topics={topicsByUnit.get(current.unit) ?? []} />
        ) : (
          <ReportQuestionList
            questions={current.items}
            showRank
            hideAppearances={hideAppearances}
            startIndex={current.startIndex}
          />
        )}
      </div>
    </div>
  );
}
