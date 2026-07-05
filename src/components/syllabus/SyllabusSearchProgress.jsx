const AI_NAMES = ["Gemini", "Claude", "Sonnet", "Manus"];

export default function SyllabusSearchProgress() {
  return (
    <div
      className="syllabus-search__progress"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="syllabus-search__spinner" aria-hidden="true" />
      <p className="syllabus-search__progress-status">
        <span className="syllabus-search__progress-names">
          {AI_NAMES.map((name, index) => (
            <span key={name}>
              <strong>{name}</strong>
              {index < AI_NAMES.length - 2
                ? ", "
                : index === AI_NAMES.length - 2
                  ? " & "
                  : ""}
            </span>
          ))}
        </span>{" "}
        are analysing your syllabus and building your report…
      </p>
    </div>
  );
}
