
/** Credit balance line for Predict by Syllabus. The buy-credits option is
 *  intentionally hidden; students earn credits by uploading a new paper. */
export default function SyllabusSearchCreditsPanel({ balance, hasCredits }) {
  const creditsLine = hasCredits
    ? `${balance} credit${balance === 1 ? "" : "s"} left · 1 credit per search`
    : "No credits left · upload a new question paper to earn a credit";

  return (
    <>
      <div
        className={`syllabus-search__credits${hasCredits ? "" : " syllabus-search__credits--empty"}`}
      >
        <div className="syllabus-search__credits-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
        </div>
        <p className="syllabus-search__credits-line">{creditsLine}</p>
      </div>

    </>
  );
}
