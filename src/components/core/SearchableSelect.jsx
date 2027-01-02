import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Loader from "./Loader";
import useOutsideClick from "../../hooks/useOutsideClick";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/SearchableSelect.scss";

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
  /** Static option list: filtered locally instead of calling fetchOptions. */
  options: staticOptions,
  getOptionKey,
  getOptionLabel,
  getOptionDescription,
  placeholder,
  disabled = false,
  required = false,
  className = "",
  /** When true, the committed selection is shown as placeholder text;
   *  focus clears the input so the user can type immediately. Blur
   *  without a new pick restores the previous selection. */
  selectionAsPlaceholder = false,
  clearable = true,
  /** Optional custom option row — receives the option object. */
  renderOption,
  /** Optional ref to the underlying text input (for programmatic focus). */
  inputRef: externalInputRef,
  /** Increment to programmatically focus and open the menu (e.g. after picking a related field). */
  openSignal = 0,
  /** Shown when the menu is open, the query is empty, and fetch returned no rows. */
  emptyListMessage = "No options available.",
  /** Extra class on the portaled dropdown menu (e.g. taller scrollable session list). */
  menuClassName = "",
}) {
  const [query, setQuery] = useState(displayValue ?? "");
  const [prevDisplayValue, setPrevDisplayValue] = useState(displayValue);
  const [focused, setFocused] = useState(false);
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [popupPosition, setPopupPosition] = useState(null);
  // Latest props for local filtering (avoids re-running the effect for inline callbacks).
  const latest = useRef({ options: staticOptions, getOptionLabel, getOptionDescription });
  useEffect(() => {
    latest.current = { options: staticOptions, getOptionLabel, getOptionDescription };
  }, [staticOptions, getOptionLabel, getOptionDescription]);
  const containerRef = useRef(null);
  const popupRef = useRef(null);
  const blurInput = () => containerRef.current?.querySelector("input")?.blur();

  // Keep the input's text synced to the (externally-controlled) selected
  // label whenever it changes — done during render, per React's guidance
  // for adjusting state from props, rather than in an effect.
  if (displayValue !== prevDisplayValue) {
    setPrevDisplayValue(displayValue);
    if (!selectionAsPlaceholder) {
      setQuery(displayValue ?? "");
    } else if (!focused) {
      setQuery("");
    }
  }

  const showingSelection = selectionAsPlaceholder && Boolean(displayValue) && !focused;
  const inputValue = showingSelection ? displayValue : query;
  const inputPlaceholder = showingSelection ? "" : placeholder;

  useEffect(() => {
    if (!open) return undefined;

    let active = true;
    const delay = query.trim() ? 250 : 0;
    const timer = setTimeout(async () => {
      setLoading(true);
      let results;
      const local = latest.current;
      if (Array.isArray(local.options)) {
        const q = query.trim().toLowerCase();
        results = local.options
          .filter((option) =>
            !q ||
            String(local.getOptionLabel?.(option) ?? "").toLowerCase().includes(q) ||
            String(local.getOptionDescription?.(option) ?? "").toLowerCase().includes(q))
          .slice(0, 60);
      } else {
        results = await fetchOptions(query);
      }
      if (active) {
        setOptions(results);
        setActiveIndex(results.length ? 0 : -1);
        setLoading(false);
      }
    }, delay);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, open, fetchOptions]);

  useEffect(() => {
    if (!openSignal || disabled) return undefined;

    setFocused(true);
    if (selectionAsPlaceholder) {
      setQuery("");
    }
    setOpen(true);

    const timer = window.setTimeout(() => {
      (externalInputRef?.current || containerRef.current?.querySelector("input"))?.focus({ preventScroll: true });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [openSignal, disabled, selectionAsPlaceholder]);

  // The popup is portaled to <body> (see below) so it's never clipped
  // by an ancestor's `overflow: hidden`/`auto` — its position is
  // computed from the input wrapper's viewport rect instead of relying
  // on normal document flow. `position: fixed` is used (rather than
  // `absolute`) because it's relative to the viewport and unaffected by
  // scrollable ancestors; it still needs recomputing on window
  // scroll/resize so it doesn't visually detach from the input as the
  // page itself moves.
  //
  // iOS Safari: the software keyboard does NOT change window.innerHeight,
  // so the menu used to open underneath the keyboard where it could not
  // be tapped. window.visualViewport is the area actually visible above
  // the keyboard (and pans when iOS scrolls to the focused input), so all
  // positioning is done against it.
  // Scroll the nearest scrollable ancestor so the field sits within the
  // visible (keyboard-aware) area. Returns true when something moved.
  function scrollFieldIntoView() {
    const el = containerRef.current;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const margin = 16;
    let delta = 0;
    if (rect.bottom > viewBottom - margin) {
      // Bring the field to the top of the visible area when the keyboard
      // leaves no room beneath it (so the menu can drop downward).
      const roomBelow = viewBottom - rect.bottom - margin;
      delta = roomBelow < 220 ? rect.top - viewTop - margin : rect.bottom - viewBottom + margin;
    } else if (rect.top < viewTop + margin) {
      delta = rect.top - viewTop - margin;
    }
    if (Math.abs(delta) < 2) return false;
    let node = el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const cs = window.getComputedStyle(node);
      if (/(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight) {
        const before = node.scrollTop;
        node.scrollTop += delta;
        return node.scrollTop !== before;
      }
      node = node.parentElement;
    }
    const before = window.scrollY;
    window.scrollBy(0, delta);
    return window.scrollY !== before;
  }

  useLayoutEffect(() => {
    if (!open) return undefined;

    function computePosition() {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vv = window.visualViewport;
      const viewTop = vv ? vv.offsetTop : 0;
      const viewLeft = vv ? vv.offsetLeft : 0;
      const viewHeight = vv ? vv.height : window.innerHeight;
      const viewBottom = viewTop + viewHeight;
      const viewRight = vv ? vv.offsetLeft + vv.width : window.innerWidth;
      const headerEl = document.querySelector(".app-header, header");
      const headerBottom = headerEl ? Math.max(0, headerEl.getBoundingClientRect().bottom) : 0;
      const safeTop = Math.max(viewTop + 6, headerBottom + 4);
      const gap = 4;
      const maxHeight = Math.max(160, Math.min(288, viewHeight * 0.5));
      const spaceBelow = viewBottom - rect.bottom - gap - 6;
      const spaceAbove = rect.top - safeTop - gap;
      // Prefer opening downward (below the field) unless the field is in
      // the lower part of the screen AND there is clearly more room above.
      const openAbove = spaceBelow < 110 && spaceAbove > spaceBelow + 24;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const popupHeight = Math.max(64, Math.min(maxHeight, availableSpace));
      const width = Math.min(rect.width, viewRight - viewLeft - 8);
      const left = Math.max(viewLeft + 4, Math.min(rect.left, viewRight - width - 4));
      if (openAbove) {
        const icbHeight = document.documentElement.clientHeight || window.innerHeight;
        const bottom = Math.max(4, icbHeight - rect.top + gap);
        setPopupPosition({
          top: undefined,
          bottom,
          left,
          width,
          maxHeight: popupHeight,
        });
      } else {
        const top = Math.max(safeTop, rect.bottom + gap);
        setPopupPosition({
          top,
          bottom: undefined,
          left,
          width,
          maxHeight: popupHeight,
        });
      }
    }

    function updatePosition() {
      computePosition();
      // Keyboard opened / page not yet scrolled: bring the field into view
      // first, then re-anchor the menu to it.
      if (scrollFieldIntoView()) requestAnimationFrame(computePosition);
    }

    updatePosition();
    const raf = requestAnimationFrame(updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", updatePosition);
    vv?.addEventListener("scroll", updatePosition);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition);
      vv?.removeEventListener("resize", updatePosition);
      vv?.removeEventListener("scroll", updatePosition);
    };
  }, [open]);

  // Keyboard opens after focus: re-check the field position a few times
  // while the keyboard animates in (Android resizes visualViewport late).
  useEffect(() => {
    if (!open) return undefined;
    const timers = [150, 350, 600].map((ms) => window.setTimeout(scrollFieldIntoView, ms));
    return () => timers.forEach(window.clearTimeout);
  }, [open]);

  useOutsideClick([containerRef, popupRef], () => {
    setOpen(false);
    setFocused(false);
    if (selectionAsPlaceholder) {
      setQuery("");
    } else {
      setQuery(displayValue ?? "");
    }
  });

  function handleSelect(option) {
    onChange(option);
    if (selectionAsPlaceholder) {
      setQuery("");
      setFocused(false);
    } else {
      setQuery(getOptionLabel(option));
    }
    setOpen(false);
    // Option buttons use onMouseDown preventDefault, so the input keeps
    // DOM focus after pick. Blur so the next click fires onFocus again.
    blurInput();
  }

  function handleClear() {
    onChange(null);
    setQuery("");
    setFocused(false);
    setOpen(false);
    blurInput();
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") {
      setOpen(false);
      setFocused(false);
      if (selectionAsPlaceholder) setQuery("");
      blurInput();
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!options.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
    } else if (e.key === "Enter" && open && activeIndex >= 0 && options[activeIndex]) {
      e.preventDefault();
      handleSelect(options[activeIndex]);
    }
  }

  const showClear =
    clearable && selectionAsPlaceholder && Boolean(displayValue) && !disabled;
  const showChevron = !showClear;

  function renderDefaultOption(option, isSelected) {
    const desc = getOptionDescription?.(option);
    return (
      <span className="searchable-select__option-row">
        <span className="searchable-select__option-text">
          <span className="searchable-select__option-label">{getOptionLabel(option)}</span>
          {desc ? <span className="searchable-select__option-desc">{desc}</span> : null}
        </span>
        {isSelected ? (
          <svg className="searchable-select__option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 13l4 4L19 7" />
          </svg>
        ) : null}
      </span>
    );
  }

  return (
    <div
      className={`searchable-select relative${showingSelection ? " searchable-select--committed" : ""}${open ? " searchable-select--open" : ""}`}
      ref={containerRef}
    >
      <div
        className={`searchable-select__field${showClear ? " searchable-select__field--clearable" : ""}${
          showChevron ? " searchable-select__field--with-chevron" : ""
        }`}
      >
        <input
          ref={externalInputRef}
          id={id}
          type="text"
          value={inputValue}
          placeholder={inputPlaceholder}
          autoComplete="off"
          disabled={disabled}
          required={required}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (!selectionAsPlaceholder) {
              onChange(null);
            }
          }}
          onFocus={() => {
            setFocused(true);
            if (selectionAsPlaceholder) {
              setQuery("");
            }
            setOpen(true);
            onFocus?.();
          }}
          onClick={() => {
            if (disabled) return;
            setFocused(true);
            if (selectionAsPlaceholder && displayValue) {
              setQuery("");
            }
            setOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            if (selectionAsPlaceholder) {
              setQuery("");
            }
            onBlur?.();
          }}
          onKeyDown={handleKeyDown}
          className={`${FORM_INPUT} searchable-select__input ${className}`}
        />
        {showClear && (
          <button
            type="button"
            className="searchable-select__clear"
            aria-label="Clear selection"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
        {showChevron && (
          <span className="searchable-select__chevron" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        )}
      </div>

      {open &&
        !disabled &&
        popupPosition &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: "fixed",
              ...(popupPosition.bottom !== undefined ? { bottom: popupPosition.bottom } : { top: popupPosition.top }),
              left: popupPosition.left,
              width: popupPosition.width,
              maxHeight: popupPosition.maxHeight,
              overflowY: "auto",
            }}
            className={`searchable-select__menu z-[1100]${menuClassName ? ` ${menuClassName}` : ""}`}
          >
            {loading && (
              <div className="searchable-select__menu-status">
                <Loader size="sm" label="Searching…" />
              </div>
            )}
            {!loading && options.length === 0 && (
              <p className="searchable-select__menu-status">
                {query.trim() ? "No matches found." : emptyListMessage}
              </p>
            )}
            {!loading &&
              options.map((option, idx) => {
                const label = getOptionLabel?.(option);
                const isSelected = Boolean(displayValue) && label === displayValue;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={getOptionKey(option)}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(option)}
                    className={`searchable-select__option${isSelected ? " searchable-select__option--selected" : ""}${
                      isActive ? " searchable-select__option--active" : ""
                    }`}
                  >
                    {renderOption ? renderOption(option) : renderDefaultOption(option, isSelected)}
                  </button>
                );
              })}
          </div>,
          document.body,
        )}
    </div>
  );
}
