/**
 * Horizontal scheme filter chips: "All schemes" + one chip per scheme.
 * options: [{ value, label, count? }]  (value "" / "all" = no filter)
 */
export default function SchemeChips({ options = [], value = "", onChange, allLabel = "All schemes", className = "", label = "Scheme" }) {
  const items = [{ value: "", label: allLabel }, ...options];
  if (items.length <= 1) return null;
  return (
    <div
      role="radiogroup"
      aria-label={`Filter by ${label.toLowerCase()}`}
      className={`-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 ${className}`}
    >
      {items.map((option) => {
        const active = (value ?? "") === option.value;
        return (
          <button
            key={option.value || "all"}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange?.(option.value)}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              active
                ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            {option.label}
            {option.count != null && (
              <span className={`rounded-full px-1.5 text-[10px] font-semibold ${active ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
