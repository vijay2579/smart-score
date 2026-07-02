import "../../styles/core/Loader.scss";

const DOT_COUNT = 4;
const DOT_DELAY_S = 0.15;

const SIZE_PX = {
  sm: 5,
  md: 7,
  lg: 9,
};

const GAP_CLASS = {
  sm: "gap-1",
  md: "gap-1.5",
  lg: "gap-2",
};

const LABEL_CLASS = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

// A 4-dot loader that waves left to right in the app's primary blue —
// the polished, on-brand stand-in for a plain "Loading…" string,
// scalable from small inline cues (buttons, dropdown rows) up to
// full-page suspense fallbacks.
export default function Loader({ label, size = "md", className = "" }) {
  const dotSize = SIZE_PX[size] ?? SIZE_PX.md;

  return (
    <span className={`inline-flex items-center ${GAP_CLASS[size] ?? GAP_CLASS.md} ${className}`} role="status">
      <span className={`inline-flex items-center ${GAP_CLASS[size] ?? GAP_CLASS.md}`} aria-hidden="true">
        {Array.from({ length: DOT_COUNT }, (_, i) => (
          <span
            key={i}
            className="loader-dots__dot"
            style={{
              width: dotSize,
              height: dotSize,
              animationDelay: `${i * DOT_DELAY_S}s`,
            }}
          />
        ))}
      </span>
      {label ? (
        <span className={`${LABEL_CLASS[size] ?? LABEL_CLASS.md} text-slate-500`}>{label}</span>
      ) : (
        <span className="sr-only">Loading…</span>
      )}
    </span>
  );
}
