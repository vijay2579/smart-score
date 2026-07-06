import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/MultiSelectFilter.scss";

function ChevronIcon({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// A searchable, checkbox-based multi-select dropdown used for filter
// bars (marks / topic / type / appearance count, etc). `options` is an
// array of `{ value, label }`; `selected` is the array of currently
// checked `value`s. `fill` stretches the trigger to share a row evenly.
// `accent` tints option rows: marks | topic | type | appearance
export default function MultiSelectFilter({
  label,
  options,
  selected,
  onChange,
  disabled = false,
  fill = false,
  accent = "marks",
  showSearch = false,
  onQueryChange,
  onOpen,
  searchPlaceholder,
  loading = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [popupPosition, setPopupPosition] = useState(null);
  const containerRef = useRef(null);
  const popupRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;

    const VIEWPORT_PAD = 8;
    const GAP = 6;
    const FALLBACK_WIDTH = 248;

    function updatePosition() {
      const rect = containerRef.current?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!rect) return;

      const width = popup?.offsetWidth ?? FALLBACK_WIDTH;
      const height = popup?.offsetHeight ?? 280;

      let left = rect.left;
      if (left + width > window.innerWidth - VIEWPORT_PAD) {
        left = rect.right - width;
      }
      left = Math.max(VIEWPORT_PAD, Math.min(left, window.innerWidth - width - VIEWPORT_PAD));

      let top = rect.bottom + GAP;
      if (top + height > window.innerHeight - VIEWPORT_PAD) {
        top = rect.top - height - GAP;
      }
      top = Math.max(VIEWPORT_PAD, top);

      setPopupPosition({
        top,
        left,
        minWidth: Math.ceil(rect.width),
      });
    }

    updatePosition();
    requestAnimationFrame(updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, options.length, query]);

  useEffect(() => {
    onQueryChange?.(query);
  }, [query, onQueryChange]);

  useEffect(() => {
    function handleClickOutside(event) {
      const inContainer = containerRef.current && containerRef.current.contains(event.target);
      const inPopup = popupRef.current && popupRef.current.contains(event.target);
      if (!inContainer && !inPopup) {
        setOpen(false);
        setQuery("");
        setPopupPosition(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const trimmedQuery = query.trim().toLowerCase();
  const filteredOptions = onQueryChange
    ? options
    : trimmedQuery
      ? options.filter((option) => option.label.toLowerCase().includes(trimmedQuery))
      : options;

  function toggle(value) {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  }

  const isActive = selected.length > 0;

  return (
    <div className={`relative min-w-0 ${fill ? "flex-1" : "shrink-0"}`} ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((value) => {
            const nextOpen = !value;
            if (!value) {
              setPopupPosition(null);
              if (onOpen) onOpen();
              else if (onQueryChange) onQueryChange(query);
            }
            return nextOpen;
          });
        }}
        disabled={disabled || (!onQueryChange && options.length === 0)}
        className={
          fill
            ? `global-filter-bar__filter-btn${isActive ? " global-filter-bar__filter-btn--active" : ""}`
            : `app-btn app-btn--filter${isActive ? " app-btn--filter-active" : ""} min-w-0`
        }
      >
        <span className={fill ? "global-filter-bar__filter-btn__label truncate" : "truncate flex-1 text-left"}>{label}</span>
        <span className={fill ? "global-filter-bar__filter-btn__trail" : "ml-auto flex shrink-0 items-center gap-1"}>
          {selected.length > 0 && (
            <span
              className={
                fill
                  ? "global-filter-bar__filter-btn__count"
                  : "global-filter-bar__filter-btn__count"
              }
            >
              {selected.length}
            </span>
          )}
          <ChevronIcon open={open} />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: "fixed",
              top: popupPosition?.top ?? -9999,
              left: popupPosition?.left ?? 0,
              visibility: popupPosition ? "visible" : "hidden",
              "--filter-dropdown-min-width": popupPosition ? `${popupPosition.minWidth}px` : undefined,
            }}
            className="filter-dropdown z-[60]"
          >
            {(showSearch || options.length > 6) && (
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  if (onQueryChange) onQueryChange(next);
                }}
                placeholder={searchPlaceholder ?? `Search ${label.toLowerCase()}…`}
                autoFocus
                className={`${FORM_INPUT} filter-dropdown__search`}
              />
            )}

            <div className="filter-dropdown__list">
              {loading && filteredOptions.length === 0 && (
                <p className="filter-dropdown__empty">Loading…</p>
              )}
              {!loading && filteredOptions.length === 0 && (
                <p className="filter-dropdown__empty">No matches.</p>
              )}
              {filteredOptions.map((option) => {
                const isSelected = selected.includes(option.value);
                return (
                  <label
                    key={option.value}
                    className={`filter-dropdown__option filter-dropdown__option--${accent}${isSelected ? " filter-dropdown__option--selected" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggle(option.value)}
                      className="sr-only"
                    />
                    <span className="filter-dropdown__check" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                    <span className="filter-dropdown__label">{option.label}</span>
                  </label>
                );
              })}
            </div>

            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])} className="filter-dropdown__clear">
                Clear {label.toLowerCase()}
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
