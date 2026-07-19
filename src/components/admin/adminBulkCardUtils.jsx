import { BADGE_VARIANTS } from "../../styles/ui";

export function matchesAdminSubjectSearch(row, query, extraFields = []) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [row.subject_name, row.canonical_name, row.branch_name, ...extraFields]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle));
}

export function CompactCheckbox({ checked, disabled, onChange, label, title }) {
  return (
    <label
      className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-slate-600 ${
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
      }`}
      title={title}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20"
      />
      {label}
    </label>
  );
}

export function BulkControlPanel({ children }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/75 p-2.5">{children}</div>
  );
}

export function BulkControlRow({ children, className = "" }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-2 ${className}`.trim()}>{children}</div>
  );
}

export function BulkRowDivider() {
  return <span className="hidden h-4 w-px shrink-0 bg-slate-300 sm:inline-block" aria-hidden="true" />;
}

export function BulkStatsRow({ children }) {
  return <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
}

export function BulkProgressBanner({ tone = "emerald", children }) {
  const tones = {
    emerald: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
    violet: "border-violet-200 bg-violet-50/70 text-violet-900",
  };

  return (
    <div className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${tones[tone] ?? tones.emerald}`}>
      {children}
    </div>
  );
}

export function BulkSubjectTable({ children, maxHeightClass = "max-h-72" }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <div className={`${maxHeightClass} overflow-auto`}>{children}</div>
    </div>
  );
}

export function OptionToggle({ checked, disabled, onChange, title, description, activeTone = "emerald" }) {
  const activeClass =
    activeTone === "violet"
      ? "border-violet-200 bg-violet-50/70"
      : "border-emerald-200 bg-emerald-50/70";
  const checkboxClass =
    activeTone === "violet" ? "text-violet-600 focus:ring-violet-500/20" : "text-emerald-600 focus:ring-emerald-500/20";

  return (
    <label
      className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        checked ? activeClass : "border-slate-200 bg-white hover:border-slate-300"
      } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className={`mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 ${checkboxClass}`}
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        {description ? (
          <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

export function StatPill({ label, value, tone = "slate" }) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-700",
    green: "border-emerald-200 bg-emerald-50 text-emerald-800",
    red: "border-red-200 bg-red-50 text-red-700",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    blue: "border-blue-200 bg-blue-50 text-blue-800",
    violet: "border-violet-200 bg-violet-50 text-violet-800",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
        tones[tone] ?? tones.slate
      }`}
    >
      <span className="font-bold">{value}</span>
      <span className="font-medium opacity-80">{label}</span>
    </span>
  );
}

export function statusBadge(status, labels) {
  const normalized = labels.normalize(status);
  const map = {
    ready: { label: labels.ready ?? "Ready", variant: BADGE_VARIANTS.green },
    generating: { label: labels.generating ?? "Generating", variant: BADGE_VARIANTS.blue },
    failed: { label: labels.failed ?? "Failed", variant: BADGE_VARIANTS.red },
    partial: { label: labels.partial ?? "Partial", variant: BADGE_VARIANTS.amber },
    none: { label: labels.none ?? "Not generated", variant: BADGE_VARIANTS.neutral },
  };
  return map[normalized] ?? map.none;
}

export function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
