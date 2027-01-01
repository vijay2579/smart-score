import { useMemo, useState } from "react";
import { calculateCgpa, MAX_CGPA_SEMESTERS } from "../utils/cgpa";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import "../styles/component/CgpaCalculatorPage.scss";

const INITIAL_ROWS = [
  { id: 1, sgpa: "", credits: "" },
  { id: 2, sgpa: "", credits: "" },
];

const EXAMPLE_ROWS = [
  { id: 1, sgpa: "8.2", credits: "24" },
  { id: 2, sgpa: "7.6", credits: "22" },
  { id: 3, sgpa: "8.8", credits: "26" },
];

function newRow(id) {
  return { id, sgpa: "", credits: "" };
}

function fieldError(rowError, field) {
  const error = rowError?.[field] ?? "";
  const messages = {
    "Enter this semester's SGPA.": "Enter SGPA.",
    "Enter the actual credit total.": "Enter credits.",
    "SGPA must be between 0 and 10.": "Use a number from 0 to 10.",
    "Credits must be greater than 0.": "Credits must be above 0.",
    "Use a positive decimal number.": "Enter a positive number.",
  };
  return messages[error] ?? error;
}

function formatCredits(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function fieldKey(rowId, field) {
  return `${rowId}-${field}`;
}

export default function CgpaCalculatorPage() {
  const [rows, setRows] = useState(INITIAL_ROWS);
  const [interaction, setInteraction] = useState({ blurredFields: {}, departedRows: {} });
  const calculation = useMemo(() => calculateCgpa(rows), [rows]);
  const resultStatus = !calculation.hasEntries
    ? "Add your SGPA and credits to get started."
    : calculation.rowErrors.some((row) => row.message)
      ? "Complete the started semesters to see your CGPA."
      : calculation.error;

  function updateRow(id, field, value) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  function handleFieldBlur(event, rowId, field) {
    const relatedRow = event.relatedTarget?.closest?.("[data-cgpa-row]");
    const leavingRow = !relatedRow || relatedRow.dataset.cgpaRow !== String(rowId);

    setInteraction((current) => ({
      blurredFields: { ...current.blurredFields, [fieldKey(rowId, field)]: true },
      departedRows: leavingRow ? { ...current.departedRows, [rowId]: true } : current.departedRows,
    }));
  }

  function addSemester() {
    setRows((current) => {
      if (current.length >= MAX_CGPA_SEMESTERS) return current;
      const nextId = current.reduce((largest, row) => Math.max(largest, Number(row.id) || 0), 0) + 1;
      return [...current, newRow(nextId)];
    });
  }

  function removeSemester(id) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.id !== id) : current));
    setInteraction((current) => {
      const blurredFields = { ...current.blurredFields };
      delete blurredFields[fieldKey(id, "sgpa")];
      delete blurredFields[fieldKey(id, "credits")];
      const departedRows = { ...current.departedRows };
      delete departedRows[id];
      return { blurredFields, departedRows };
    });
  }

  function resetCalculator() {
    setRows(INITIAL_ROWS.map((row) => ({ ...row })));
    setInteraction({ blurredFields: {}, departedRows: {} });
  }

  function tryExample() {
    setRows(EXAMPLE_ROWS.map((row) => ({ ...row })));
    setInteraction({ blurredFields: {}, departedRows: {} });
  }

  return (
    <div className="cgpa-page">
      <main className="cgpa-page__main" aria-labelledby="cgpa-page-title">
        <header className="cgpa-page__intro">
          <div>
            <p className="cgpa-page__eyebrow">Student tools</p>
            <h1 id="cgpa-page-title">CGPA calculator</h1>
            <p className="cgpa-page__lead">
              Enter each semester&apos;s SGPA and actual total credits to estimate a credit-weighted CGPA.
            </p>
          </div>
          <span className="cgpa-page__local-badge">No login or upload</span>
        </header>

        <AdSenseSlot placement="top" slotOrder={1} contextKey="cgpa-top" />

        <div className="cgpa-page__workspace">
          <section className="cgpa-page__card cgpa-page__entry-card" aria-labelledby="cgpa-entry-title">
            <div className="cgpa-page__card-heading">
              <div>
                <p className="cgpa-page__section-label">Your semesters</p>
                <h2 id="cgpa-entry-title">Add semester results</h2>
              </div>
              <span className="cgpa-page__row-count" aria-live="polite">
                {rows.length} / {MAX_CGPA_SEMESTERS}
              </span>
            </div>

            <p className="cgpa-page__hint" id="cgpa-entry-hint">
              Enter the SGPA and actual credit total from your marks card. A zero SGPA is valid.
            </p>

            <div className="cgpa-page__rows" role="group" aria-label="Semester entries">
              {rows.map((row, index) => {
                const rowError = calculation.rowErrors[index];
                const sgpaError = fieldError(rowError, "sgpa");
                const creditsError = fieldError(rowError, "credits");
                const sgpaErrorId = `cgpa-semester-${row.id}-sgpa-error`;
                const creditsErrorId = `cgpa-semester-${row.id}-credits-error`;
                const sgpaBlurred = Boolean(interaction.blurredFields[fieldKey(row.id, "sgpa")]);
                const creditsBlurred = Boolean(interaction.blurredFields[fieldKey(row.id, "credits")]);
                const rowDeparted = Boolean(interaction.departedRows[row.id]);
                const showSgpaError = Boolean(sgpaError && (sgpaBlurred || rowDeparted));
                const showCreditsError = Boolean(creditsError && (creditsBlurred || rowDeparted));
                const sgpaInvalid = Boolean(sgpaError && (row.sgpa !== "" || showSgpaError));
                const creditsInvalid = Boolean(creditsError && (row.credits !== "" || showCreditsError));
                const sgpaDescribedBy = ["cgpa-entry-hint", showSgpaError ? sgpaErrorId : ""].filter(Boolean).join(" ");
                const creditsDescribedBy = ["cgpa-entry-hint", showCreditsError ? creditsErrorId : ""].filter(Boolean).join(" ");

                return (
                  <div className="cgpa-page__semester-row" key={row.id} data-testid="cgpa-semester-row" data-cgpa-row={row.id}>
                    <div className="cgpa-page__semester-header">
                      <div className="cgpa-page__semester-label">
                        <span>Semester {index + 1}</span>
                        {index === 0 ? <small>Start here</small> : null}
                      </div>
                      <button
                        type="button"
                        className="cgpa-page__remove"
                        onClick={() => removeSemester(row.id)}
                        disabled={rows.length === 1}
                        aria-label={`Remove semester ${index + 1}`}
                      >
                        <span aria-hidden="true">×</span>
                        <span className="sr-only">Remove semester {index + 1}</span>
                      </button>
                    </div>

                    <div className="cgpa-page__semester-fields">
                      <div className={`cgpa-page__field${showSgpaError ? " cgpa-page__field--invalid" : ""}`}>
                        <label htmlFor={`cgpa-semester-${row.id}-sgpa`}>
                          <span className="sr-only">Semester {index + 1} </span>SGPA
                        </label>
                        <input
                          id={`cgpa-semester-${row.id}-sgpa`}
                          name={`semester-${index + 1}-sgpa`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={row.sgpa}
                          onChange={(event) => updateRow(row.id, "sgpa", event.target.value)}
                          onBlur={(event) => handleFieldBlur(event, row.id, "sgpa")}
                          placeholder="e.g. 8.2"
                          aria-describedby={sgpaDescribedBy}
                          aria-invalid={sgpaInvalid}
                        />
                        {showSgpaError ? <span id={sgpaErrorId} className="cgpa-page__field-error">{sgpaError}</span> : null}
                      </div>

                      <div className={`cgpa-page__field${showCreditsError ? " cgpa-page__field--invalid" : ""}`}>
                        <label htmlFor={`cgpa-semester-${row.id}-credits`}>
                          <span className="sr-only">Semester {index + 1} </span>Credits
                        </label>
                        <input
                          id={`cgpa-semester-${row.id}-credits`}
                          name={`semester-${index + 1}-credits`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={row.credits}
                          onChange={(event) => updateRow(row.id, "credits", event.target.value)}
                          onBlur={(event) => handleFieldBlur(event, row.id, "credits")}
                          placeholder="e.g. 24"
                          aria-describedby={creditsDescribedBy}
                          aria-invalid={creditsInvalid}
                        />
                        {showCreditsError ? <span id={creditsErrorId} className="cgpa-page__field-error">{creditsError}</span> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="cgpa-page__entry-actions">
              <button type="button" className="cgpa-page__button cgpa-page__button--secondary" onClick={addSemester} disabled={rows.length >= MAX_CGPA_SEMESTERS}>
                <span aria-hidden="true">+</span> Add semester
              </button>
              <button type="button" className="cgpa-page__button cgpa-page__button--text" onClick={resetCalculator}>
                Reset
              </button>
              <button type="button" className="cgpa-page__button cgpa-page__button--text" onClick={tryExample}>
                Try example
              </button>
            </div>
          </section>

          <aside className="cgpa-page__card cgpa-page__result-card" aria-labelledby="cgpa-result-title">
            <div className="cgpa-page__card-heading">
              <div>
                <p className="cgpa-page__section-label">Your estimate</p>
                <h2 id="cgpa-result-title">Weighted CGPA</h2>
              </div>
              <span className="cgpa-page__result-mark" aria-hidden="true">Σ</span>
            </div>

            <div className="cgpa-page__result" aria-live="polite">
              <span className="cgpa-page__result-label">Estimated CGPA</span>
              <strong data-testid="cgpa-result">{calculation.result ? calculation.result.cgpa.toFixed(2) : "—"}</strong>
              {calculation.result ? (
                <p>
                  Based on {calculation.result.semesterCount} completed {calculation.result.semesterCount === 1 ? "semester" : "semesters"} · {formatCredits(calculation.result.totalCredits)} total credits.
                </p>
              ) : (
                <p className="cgpa-page__empty" data-testid="cgpa-empty-state" role="status">
                  {resultStatus}
                </p>
              )}
            </div>

            <div className="cgpa-page__formula">
              <p className="cgpa-page__formula-title">How it is calculated</p>
              <p>CGPA = Σ(SGPA × semester credits) ÷ Σ(semester credits)</p>
              <p className="cgpa-page__formula-note">The result is rounded to two decimals only for display. Unequally credited semesters use their actual totals.</p>
            </div>
          </aside>
        </div>

        <AdSenseSlot placement="infeed" slotOrder={2} contextKey="cgpa-mid" />

        <section className="cgpa-page__notes" aria-labelledby="cgpa-notes-title">
          <h2 id="cgpa-notes-title">A useful estimate, not an official transcript</h2>
          <p>
            This uses the SGPAs and credits you enter. Backlog, repeat-course and lateral-entry reconciliation follows your official marks card and institution rules; it is not automated here.
          </p>
          <p>
            VTU B.E./B.Tech Regulations 2022, clause 22OB6.6 defines CGPA as the credit-weighted mean and reports it to two decimals. <a href="https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf" target="_blank" rel="noopener noreferrer">Read the official VTU regulation (PDF)</a>.
          </p>
          <p className="cgpa-page__privacy-note">Calculated locally in this browser. No login, account data, academic lookup, upload or database write is used.</p>
        </section>

        <StudentStudyNextBar mode="general" />
        <AdSenseSlot placement="bottom" slotOrder={3} contextKey="cgpa-bottom" />
      </main>
    </div>
  );
}
