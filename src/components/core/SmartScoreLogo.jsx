import { useId } from "react";

// Smart Score mark — rising score bars on a gradient tile, matching the
// app's blue → indigo → violet brand. Used in the header, auth shell,
// and favicon.
export default function SmartScoreLogo({ className = "", showText = true, markSize = 32 }) {
  const gradId = useId().replace(/:/g, "");

  return (
    <span className={`smart-score-logo ${className}`.trim()}>
      <svg
        className="smart-score-logo__mark"
        width={markSize}
        height={markSize}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden={showText}
        role={showText ? undefined : "img"}
        aria-label={showText ? undefined : "Smart Score"}
      >
        <defs>
          <linearGradient id={`ss-logo-bg-${gradId}`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3b82f6" />
            <stop offset="0.55" stopColor="#4f46e5" />
            <stop offset="1" stopColor="#7c3aed" />
          </linearGradient>
          <linearGradient id={`ss-logo-shine-${gradId}`} x1="8" y1="6" x2="24" y2="22" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="32" height="32" rx="8" fill={`url(#ss-logo-bg-${gradId})`} />
        <path
          d="M6 8.5h20v2.5c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2V8.5z"
          fill={`url(#ss-logo-shine-${gradId})`}
        />

        {/* Rising bars — past-paper patterns turned into a score trend */}
        <rect x="7.5" y="18" width="4.5" height="7" rx="1.25" fill="#fff" fillOpacity="0.82" />
        <rect x="13.75" y="14.5" width="4.5" height="10.5" rx="1.25" fill="#fff" fillOpacity="0.92" />
        <rect x="20" y="10.5" width="4.5" height="14.5" rx="1.25" fill="#fff" />

        {/* Spark — AI-powered insight */}
        <path
          d="M23.2 6.8l.65 1.85 1.85.65-1.85.65-.65 1.85-.65-1.85-1.85-.65 1.85-.65.65-1.85z"
          fill="#fde68a"
        />
      </svg>

      {showText && <span className="smart-score-logo__text">Smart Score</span>}
    </span>
  );
}
