import "../../styles/core/Loader.scss";

const SIZE_PX = {
  sm: 18,
  md: 28,
  lg: 42,
};

const STROKE_PX = {
  sm: 2.5,
  md: 3,
  lg: 3.5,
};

const LABEL_CLASS = {
  sm: "loader__label loader__label--sm",
  md: "loader__label loader__label--md",
  lg: "loader__label loader__label--lg",
};

/**
 * Modern, crisp dual-ring spinner loader.
 * Pass `centered` (or use `size="lg"` in page fallbacks) to center cleanly in the viewport/card.
 */
export default function Loader({ label, size = "md", centered = false, className = "" }) {
  const px = SIZE_PX[size] ?? SIZE_PX.md;
  const stroke = STROKE_PX[size] ?? STROKE_PX.md;
  const rootClass = [
    "loader",
    `loader--${size}`,
    centered ? "loader--centered" : "loader--inline",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={rootClass} role="status" aria-live="polite">
      <span
        className="loader__spinner"
        style={{ width: px, height: px }}
        aria-hidden="true"
      >
        <svg className="loader__svg" viewBox="0 0 40 40" fill="none">
          <circle
            className="loader__track"
            cx="20"
            cy="20"
            r="16"
            strokeWidth={stroke}
          />
          <circle
            className="loader__arc"
            cx="20"
            cy="20"
            r="16"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
        </svg>
      </span>
      {label ? (
        <span className={LABEL_CLASS[size] ?? LABEL_CLASS.md}>{label}</span>
      ) : (
        <span className="sr-only">Loading…</span>
      )}
    </span>
  );
}
