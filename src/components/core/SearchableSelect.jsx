import { useEffect, useRef, useState } from "react";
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
  const containerRef = useRef(null);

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

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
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

      {open && !disabled && (
        <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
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
        </div>
      )}
    </div>
  );
}
