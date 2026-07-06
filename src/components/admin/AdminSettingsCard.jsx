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
};

export default function AdminSettingsCard({
  icon: Icon,
  tone = "blue",
  title,
  description,
  children,
  className = "",
  compact = false,
}) {
  const palette = ICON_TONES[tone] ?? ICON_TONES.blue;
  const headerPad = compact ? "px-4 py-3" : "px-5 py-4";

  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`.trim()}>
      <div
        className={`flex items-start gap-3 border-b border-slate-100 bg-gradient-to-br ${palette.shell} ${headerPad}`}
      >
        {Icon ? (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${palette.icon}`}
          >
            <Icon className="h-4.5 w-4.5" />
          </div>
        ) : null}
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-slate-500">{description}</p> : null}
        </div>
      </div>
      {children}
    </div>
  );
}
