import { useId, useRef, useState, useSyncExternalStore } from "react";
import "../../styles/core/ResponsiveFilterDisclosure.scss";

const MOBILE_QUERY = "(max-width: 767px)";

function subscribeToViewport(callback) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function isMobileViewport() {
  return typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches;
}

/**
 * One mobile disclosure for academic filters. Children stay mounted, preserving
 * picker hydration and filter state. Desktop always exposes the full controls.
 * selectionKey resets only the presentation default, never academic selections.
 */
export default function ResponsiveFilterDisclosure({
  title,
  context,
  compactContext,
  detail,
  kicker = "Study filters",
  activeFilterCount = 0,
  showFilterCount = true,
  selectionComplete = false,
  selectionKey = "",
  closedLabel = "Filters",
  returnLabel = "Back to questions",
  children,
}) {
  const panelId = useId();
  const toggleRef = useRef(null);
  const [disclosure, setDisclosure] = useState({ key: selectionKey, open: null });
  const isMobile = useSyncExternalStore(subscribeToViewport, isMobileViewport, () => false);
  const override = disclosure.key === selectionKey ? disclosure.open : null;
  const expanded = override ?? !selectionComplete;
  const panelVisible = !isMobile || expanded;

  function setExpanded(open) {
    setDisclosure({ key: selectionKey, open });
    if (!open && isMobile) {
      window.requestAnimationFrame(() => toggleRef.current?.focus({ preventScroll: true }));
    }
  }

  return (
    <div className={`responsive-filter-disclosure${expanded ? " responsive-filter-disclosure--open" : ""}`}>
      <div className="responsive-filter-disclosure__summary">
        <div className="responsive-filter-disclosure__copy">
          <span className="responsive-filter-disclosure__kicker">{kicker}</span>
          <strong className="responsive-filter-disclosure__title" title={title}>{title}</strong>
          {context ? <span className="responsive-filter-disclosure__context">{context}</span> : null}
          {compactContext ? (
            <span className="responsive-filter-disclosure__context-compact">{compactContext}</span>
          ) : null}
          {detail ? <span className="responsive-filter-disclosure__detail">{detail}</span> : null}
          {showFilterCount ? (
            <span
              className={`responsive-filter-disclosure__count${
                activeFilterCount > 0 ? " responsive-filter-disclosure__count--active" : ""
              }`}
              aria-live="polite"
            >
              {activeFilterCount > 0
                ? `${activeFilterCount} filter${activeFilterCount === 1 ? "" : "s"} on`
                : "No filters"}
            </span>
          ) : null}
        </div>
        <button
          ref={toggleRef}
          type="button"
          className="responsive-filter-disclosure__toggle"
          aria-expanded={panelVisible}
          aria-controls={panelId}
          aria-label={expanded ? "Hide filters" : closedLabel}
          data-testid="mobile-filter-toggle"
          onClick={() => setExpanded(!expanded)}
        >
          <span className="responsive-filter-disclosure__toggle-label">{expanded ? "Hide" : closedLabel}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={expanded ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
          </svg>
        </button>
      </div>
      <div
        id={panelId}
        className="responsive-filter-disclosure__panel"
        data-testid="mobile-filter-panel"
        hidden={!panelVisible}
        inert={!panelVisible ? true : undefined}
      >
        {typeof children === "function" ? children({ panelVisible, expanded, isMobile }) : children}
        <button
          type="button"
          className="responsive-filter-disclosure__return"
          aria-controls={panelId}
          onClick={() => setExpanded(false)}
        >
          {returnLabel}
        </button>
      </div>
    </div>
  );
}
