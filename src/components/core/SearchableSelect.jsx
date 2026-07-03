import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Loader from "./Loader";
import { FORM_INPUT } from "../../styles/ui";

// A minimal debounced, click-outside-aware searchable dropdown.
// Options are fetched on demand via `fetchOptions(query)` instead of
// being loaded upfront, since backing tables (e.g. a nationwide college
// list) can be far too large to hand to a plain <select>.
export default function SearchableSelect({
  id,
  displayValue,
  onChange,
  onFocus,
  onBlur,
  fetchOptions,
  getOptionKey,
  getOptionLabel,
  getOptionDescription,
  placeholder,
  disabled = false,
  required = false,
  className = "",
}) {
  const [query, setQuery] = useState(displayValue ?? "");
  const [prevDisplayValue, setPrevDisplayValue] = useState(displayValue);
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [popupPosition, setPopupPosition] = useState(null);
  const containerRef = useRef(null);
  const popupRef = useRef(null);

  // Keep the input's text synced to the (externally-controlled) selected
  // label whenever it changes — done during render, per React's guidance
  // for adjusting state from props, rather than in an effect.
  if (displayValue !== prevDisplayValue) {
    setPrevDisplayValue(displayValue);
    setQuery(displayValue ?? "");
  }

  useEffect(() => {
    if (!open) return undefined;

    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      const results = await fetchOptions(query);
      if (active) {
        setOptions(results);
        setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, open, fetchOptions]);

  // The popup is portaled to <body> (see below) so it's never clipped
  // by an ancestor's `overflow: hidden`/`auto` — its position is
  // computed from the input wrapper's viewport rect instead of relying
  // on normal document flow. `position: fixed` is used (rather than
  // `absolute`) because it's relative to the viewport and unaffected by
  // scrollable ancestors; it still needs recomputing on window
  // scroll/resize so it doesn't visually detach from the input as the
  // page itself moves.
  useLayoutEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPopupPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width });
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
        setQuery(displayValue ?? "");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [displayValue]);

  function handleSelect(option) {
    onChange(option);
    setQuery(getOptionLabel(option));
    setOpen(false);
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        id={id}
        type="text"
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
        required={required}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          onChange(null);
        }}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
        onBlur={onBlur}
        className={`${FORM_INPUT} ${className}`}
      />

      {open &&
        !disabled &&
        popupPosition &&
        createPortal(
          <div
            ref={popupRef}
            style={{ position: "fixed", top: popupPosition.top, left: popupPosition.left, width: popupPosition.width }}
            className="z-[60] max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          >
            {loading && (
              <div className="px-3.5 py-2">
                <Loader size="sm" label="Searching…" />
              </div>
            )}
            {!loading && options.length === 0 && (
              <p className="px-3.5 py-2 text-sm text-slate-500">
                {query ? "No matches found." : "Start typing to search…"}
              </p>
            )}
            {!loading &&
              options.map((option) => (
                <button
                  key={getOptionKey(option)}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(option)}
                  className="block w-full cursor-pointer px-3.5 py-2 text-left text-sm text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <span className="font-medium">{getOptionLabel(option)}</span>
                  {getOptionDescription && (
                    <span className="block text-xs text-slate-500">
                      {getOptionDescription(option)}
                    </span>
                  )}
                </button>
              ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
