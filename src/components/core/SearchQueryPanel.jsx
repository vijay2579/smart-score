import { useMemo, useState } from "react";
import "../../styles/component/SearchQueryPanel.scss";

const COLLAPSE_CHAR_LIMIT = 480;
const COLLAPSED_PREVIEW_LINES = 6;

function TermGroup({ label, terms }) {
  if (!terms?.length) return null;

  return (
    <div className="search-query-panel__term-group">
      <span className="search-query-panel__term-label">{label}</span>
      <ul className="search-query-panel__term-list">
        {terms.map((term) => (
          <li key={term}>{term}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Shows the syllabus paste that powered a Units & Modules search.
 */
export default function SearchQueryPanel({
  syllabusText = "",
  subjectName = "",
  extractedTopics = [],
  extractedKeywords = [],
  meta = "",
  className = "",
}) {
  const [expanded, setExpanded] = useState(false);
  const cleanText = syllabusText.trim();

  const isLong = cleanText.length > COLLAPSE_CHAR_LIMIT;
  const showToggle = isLong;
  const isCollapsed = isLong && !expanded;

  const previewText = useMemo(() => {
    if (!isCollapsed) return cleanText;
    const lines = cleanText.split(/\r?\n/);
    if (lines.length > COLLAPSED_PREVIEW_LINES) {
      return `${lines.slice(0, COLLAPSED_PREVIEW_LINES).join("\n")}\n…`;
    }
    return `${cleanText.slice(0, COLLAPSE_CHAR_LIMIT).trim()}…`;
  }, [cleanText, isCollapsed]);

  if (!cleanText) return null;

  return (
    <section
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

      {(extractedTopics.length > 0 || extractedKeywords.length > 0) && (
        <div className="search-query-panel__extracted">
          <TermGroup label="Topics matched" terms={extractedTopics.slice(0, 10)} />
          <TermGroup label="Keywords matched" terms={extractedKeywords.slice(0, 10)} />
        </div>
      )}

      <div
        className={`search-query-panel__body${isCollapsed ? " search-query-panel__body--clamped" : ""}`}
      >
        <pre className="search-query-panel__text">{previewText}</pre>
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
