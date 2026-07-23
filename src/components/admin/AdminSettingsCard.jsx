import { useId, useState } from "react";

const ICON_TONES = {
  blue: {
    shell: "from-blue-50 to-white",
    icon: "bg-blue-600 shadow-blue-200",
  },
  emerald: {
    shell: "from-emerald-50 to-white",
    icon: "bg-emerald-600 shadow-emerald-200",
  },
  amber: {
    shell: "from-amber-50 to-white",
    icon: "bg-amber-600 shadow-amber-200",
  },
  indigo: {
    shell: "from-indigo-50 to-white",
    icon: "bg-indigo-600 shadow-indigo-200",
  },
  violet: {
    shell: "from-violet-50 to-white",
    icon: "bg-violet-600 shadow-violet-200",
  },
};

function SectionChevron({ minimized }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
        minimized ? "-rotate-90" : ""
      }`}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export default function AdminSettingsCard({
  icon: Icon,
  tone = "blue",
  title,
  description,
  minimizedDescription,
  badge,
  children,
  className = "",
  compact = false,
  defaultMinimized = true,
  forceExpanded = false,
  minimizable = true,
}) {
  const panelId = useId();
  const [minimized, setMinimized] = useState(defaultMinimized);
  const palette = ICON_TONES[tone] ?? ICON_TONES.blue;
  const isExpanded = forceExpanded || !minimized;
  // Compact cards keep the header short: summary when collapsed, no long
  // description when open (body content carries the detail).
  const visibleDescription = compact
    ? !isExpanded
      ? minimizedDescription || description
      : null
    : !isExpanded && minimizedDescription
      ? minimizedDescription
      : description;

  function toggleMinimized() {
    if (!minimizable || forceExpanded) return;
    setMinimized((value) => !value);
  }

  const headerClassName = `flex items-center gap-2.5 border-b border-slate-100 bg-gradient-to-br ${palette.shell} ${
    compact ? "px-3 py-2" : "px-5 py-4 items-start"
  } ${minimizable && !forceExpanded ? "cursor-pointer select-none hover:bg-white/50" : ""} ${
    isExpanded ? "" : "border-b-0"
  }`.trim();

  const headerContent = (
    <>
      {Icon ? (
        <div
          className={`flex shrink-0 items-center justify-center rounded-lg text-white shadow-sm ${palette.icon} ${
            compact ? "h-7 w-7" : "h-9 w-9 rounded-xl"
          }`}
        >
          <Icon className={compact ? "h-3.5 w-3.5" : "h-4.5 w-4.5"} />
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className={`truncate font-bold text-slate-900 ${compact ? "text-[13px]" : "text-sm"}`}>{title}</h2>
          {badge && isExpanded ? (
            <span className="shrink-0 rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200/80">
              {badge}
            </span>
          ) : null}
        </div>
        {visibleDescription ? (
          <p className={`truncate text-slate-500 ${compact ? "mt-0 text-[11px] leading-snug" : "mt-0.5 text-xs"}`}>
            {visibleDescription}
          </p>
        ) : null}
      </div>
      {minimizable ? <SectionChevron minimized={!isExpanded} /> : null}
    </>
  );

  return (
    <div
      className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${
        compact ? "rounded-xl" : "rounded-2xl"
      } ${className}`.trim()}
    >
      {minimizable ? (
        <button
          type="button"
          className={`${headerClassName} w-full text-left`}
          onClick={toggleMinimized}
          aria-expanded={isExpanded}
          aria-controls={panelId}
        >
          {headerContent}
        </button>
      ) : (
        <div className={headerClassName}>{headerContent}</div>
      )}
      {isExpanded ? <div id={panelId}>{children}</div> : null}
    </div>
  );
}
