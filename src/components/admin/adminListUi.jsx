import { useLayoutEffect, useRef, useState } from "react";
import HoverPopover from "../core/HoverPopover";

export const ADMIN_LIST_PAGE_SIZE = 10;

export function AdminFilterChip({ label, onRemove }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-800">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        className="inline-flex h-3 w-3 shrink-0 cursor-pointer items-center justify-center rounded-full text-blue-400 transition-colors hover:bg-blue-100 hover:text-blue-700"
        aria-label={`Remove ${label}`}
      >
        <svg viewBox="0 0 24 24" className="h-2 w-2" fill="none" stroke="currentColor" strokeWidth={2.5}>
          <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
}

/** Truncates long text; hover shows a popover with the full value when needed. */
export function TruncatedText({ text, popoverTitle = "Details", className = "text-[10px] leading-snug text-slate-600" }) {
  const textRef = useRef(null);
  const [truncated, setTruncated] = useState(false);

  useLayoutEffect(() => {
    const node = textRef.current;
    if (!node) return undefined;

    function measure() {
      setTruncated(node.scrollWidth > node.clientWidth + 1);
    }

    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [text]);

  const label = (
    <span ref={textRef} className={`block truncate ${className}`.trim()}>
      {text}
    </span>
  );

  if (!truncated) {
    return <span className="block min-w-0">{label}</span>;
  }

  return (
    <HoverPopover
      width={280}
      className="!block min-w-0 max-w-full"
      content={
        <div className="space-y-1">
          {popoverTitle ? (
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{popoverTitle}</p>
          ) : null}
          <p className="text-[12px] font-medium leading-snug text-slate-800">{text}</p>
        </div>
      }
    >
      {label}
    </HoverPopover>
  );
}

export function AdminStickyTableHeader({ columns, colgroup }) {
  return (
    <div className="border-t border-slate-200 bg-slate-100/95 px-3 lg:px-5">
      <table className="w-full table-fixed text-left">
        {colgroup}
        <thead>
          <tr>
            {columns.map((label) => (
              <th
                key={label}
                className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
      </table>
    </div>
  );
}

export function AdminDateFilter({ label, value, onChange }) {
  return (
    <label className="flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-[9px] font-semibold text-slate-500">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-5 w-[6.5rem] border-0 bg-transparent p-0 text-[9px] font-medium text-slate-700 outline-none"
      />
    </label>
  );
}
