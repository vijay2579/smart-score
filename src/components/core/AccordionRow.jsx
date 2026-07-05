import "../../styles/core/AccordionRow.scss";

function ChevronIcon({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`accordion-row__chevron${open ? " accordion-row__chevron--open" : ""}`}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// Ranked accordion row for Key Topics and Keyword Trends.
export default function AccordionRow({
  rank,
  title,
  badgeText,
  subtitle,
  isOpen,
  onToggle,
  children,
}) {
  const stats = [badgeText, subtitle].filter(Boolean).join(" · ");

  return (
    <div className={`accordion-row${isOpen ? " accordion-row--open" : ""}`}>
      <button
        type="button"
        onClick={onToggle}
        className="accordion-row__trigger"
        aria-expanded={isOpen}
      >
        <span className="accordion-row__rank">{rank}</span>
        <span className="accordion-row__title">{title}</span>
        {stats && <span className="accordion-row__stats">{stats}</span>}
        <ChevronIcon open={isOpen} />
      </button>

      {isOpen && (
        <div className="accordion-row__panel">
          <div className="accordion-row__content">{children}</div>
        </div>
      )}
    </div>
  );
}
