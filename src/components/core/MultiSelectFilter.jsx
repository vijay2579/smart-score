import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FORM_INPUT } from "../../styles/ui";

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
export default function MultiSelectFilter({ label, options, selected, onChange, disabled = false, fill = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [popupPosition, setPopupPosition] = useState(null);
  const containerRef = useRef(null);
  const popupRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPopupPosition({ top: rect.bottom + 6, left: rect.left });
    }

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  useEffect(() => {
    function handleClickOutside(event) {
      const inContainer = containerRef.current && containerRef.current.contains(event.target);
      const inPopup = popupRef.current && popupRef.current.contains(event.target);
      if (!inContainer && !inPopup) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const trimmedQuery = query.trim().toLowerCase();
  const filteredOptions = trimmedQuery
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
        onClick={() => setOpen((value) => !value)}
        disabled={disabled || options.length === 0}
        className={
          fill
            ? `global-filter-bar__filter-btn${isActive ? " global-filter-bar__filter-btn--active" : ""}`
            : `flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                isActive
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`
        }
      >
        <span className={fill ? "global-filter-bar__filter-btn__label truncate" : "truncate"}>{label}</span>
        <span className={fill ? "global-filter-bar__filter-btn__trail" : "ml-auto flex shrink-0 items-center gap-1"}>
          {selected.length > 0 && (
            <span
              className={
                fill
                  ? "global-filter-bar__filter-btn__count"
                  : "flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-xs font-semibold text-white"
              }
            >
              {selected.length}
            </span>
          )}
          <ChevronIcon open={open} />
        </span>
      </button>

      {open &&
        popupPosition &&
        createPortal(
          <div
            ref={popupRef}
            style={{ position: "fixed", top: popupPosition.top, left: popupPosition.left }}
            className="z-[60] w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
          >
            {options.length > 6 && (
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}…`}
                autoFocus
                className={`${FORM_INPUT} mb-2 text-sm`}
              />
            )}

            <div className="max-h-56 space-y-0.5 overflow-y-auto">
              {filteredOptions.length === 0 && (
                <p className="px-2 py-1.5 text-xs text-slate-500">No matches.</p>
              )}
              {filteredOptions.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(option.value)}
                    onChange={() => toggle(option.value)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500/40"
                  />
                  <span className="truncate">{option.label}</span>
                </label>
              ))}
            </div>

            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="mt-1.5 w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-slate-500 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
