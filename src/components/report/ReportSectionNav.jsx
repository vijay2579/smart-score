import useReportSectionNav from "../../hooks/useReportSectionNav";
import "../../styles/component/ReportSectionNav.scss";

export default function ReportSectionNav({
  containerRef,
  sections,
  className = "",
  label = "Report sections",
  tourId,
  onLockedSectionClick,
}) {
  const { sectionNavRef, chipRefs, activeSection, handleChipClick } = useReportSectionNav({
    containerRef,
    sections,
  });

  if (sections.length === 0) return null;

  return (
    <nav
      ref={sectionNavRef}
      className={`report-section-nav${className ? ` ${className}` : ""}`}
      data-tour={tourId}
      aria-label={label}
    >
      <p className="report-section-nav__label">{label}</p>
      <div className="report-section-nav__chips" role="tablist">
        {sections.map((section) => {
          const isActive = activeSection === section.id;
          return (
            <button
              key={section.id}
              ref={(node) => {
                chipRefs.current[section.id] = node;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`report-section-nav__chip${isActive ? " report-section-nav__chip--active" : ""}${section.locked ? " report-section-nav__chip--locked" : ""}`}
              onClick={() => {
                if (section.locked && onLockedSectionClick) {
                  onLockedSectionClick(section.id);
                  return;
                }
                handleChipClick(section.id);
              }}
            >
              {section.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
