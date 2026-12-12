import { useMemo, useState } from "react";
import { formatSyllabusQueryLines, normalizeSyllabusQueryText } from "../../utils/formatSyllabusQueryText";
import "../../styles/component/SearchQueryPanel.scss";

const COLLAPSE_CHAR_LIMIT = 480;
const COLLAPSED_PREVIEW_LINES = 12;

function SyllabusQueryBody({ lines, collapsed }) {
  const visibleLines = useMemo(() => {
    if (!collapsed) return lines;

    let count = 0;
    const result = [];

    for (const line of lines) {
      if (line.type !== "blank") count += 1;
      if (count > COLLAPSED_PREVIEW_LINES) break;
      result.push(line);
    }

    if (result.length < lines.length) {
      result.push({ type: "ellipsis", text: "…" });
    }

    return result;
  }, [collapsed, lines]);

  return (
    <div className="search-query-panel__formatted">
      {visibleLines.map((line, index) => {
        if (line.type === "ellipsis") {
          return (
            <p key={`ellipsis-${index}`} className="search-query-panel__line search-query-panel__line--ellipsis">
              {line.text}
            </p>
          );
        }

        if (line.type === "blank") {
          return <div key={`blank-${index}`} className="search-query-panel__spacer" aria-hidden="true" />;
        }

        if (line.type === "heading") {
          return (
            <p key={`heading-${index}`} className="search-query-panel__line search-query-panel__line--heading">
              {line.text}
            </p>
          );
        }

        if (line.type === "bullet" || line.type === "numbered") {
          return (
            <p key={`bullet-${index}`} className="search-query-panel__line search-query-panel__line--bullet">
              <span className="search-query-panel__bullet-marker" aria-hidden="true">
                {line.marker}
              </span>
              <span>{line.text}</span>
            </p>
          );
        }

        return (
          <p key={`text-${index}`} className="search-query-panel__line">
            {line.text}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Shows the syllabus paste that powered a Predicted Questions search.
 */
export default function SearchQueryPanel({
  syllabusText = "",
  subjectName = "",
  meta = "",
  className = "",
  sectionId,
}) {
  const [expanded, setExpanded] = useState(false);
  const cleanText = useMemo(() => normalizeSyllabusQueryText(syllabusText), [syllabusText]);
  const lines = useMemo(() => formatSyllabusQueryLines(cleanText), [cleanText]);

  const isLong = cleanText.length > COLLAPSE_CHAR_LIMIT || lines.length > COLLAPSED_PREVIEW_LINES;
  const showToggle = isLong;
  const isCollapsed = isLong && !expanded;

  if (!cleanText) return null;

  return (
    <section
      id={sectionId}
      className={`search-query-panel${className ? ` ${className}` : ""}`}
      aria-label="Search query"
    >
      <header className="search-query-panel__head">
        <div className="search-query-panel__head-main">
          <p className="search-query-panel__eyebrow">Your search query</p>
          <h2 className="search-query-panel__title">
            {subjectName || "Syllabus unit pasted"}
          </h2>
          <p className="search-query-panel__meta">
            {cleanText.length.toLocaleString()} characters
            {meta ? ` · ${meta}` : ""}
          </p>
        </div>
      </header>

      <div
        className={`search-query-panel__body${isCollapsed ? " search-query-panel__body--clamped" : ""}`}
      >
        <SyllabusQueryBody lines={lines} collapsed={isCollapsed} />
      </div>

      {showToggle && (
        <button
          type="button"
          className="search-query-panel__toggle"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {expanded ? "Show less" : "Show full query"}
        </button>
      )}
    </section>
  );
}
