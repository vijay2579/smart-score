import { ChevronIcon } from "../icons";
import "../../styles/core/AccordionRow.scss";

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
        <ChevronIcon className={`accordion-row__chevron${isOpen ? " accordion-row__chevron--open" : ""}`} />
      </button>

      {isOpen && (
        <div className="accordion-row__panel">
          <div className="accordion-row__content">{children}</div>
        </div>
      )}
    </div>
  );
}
