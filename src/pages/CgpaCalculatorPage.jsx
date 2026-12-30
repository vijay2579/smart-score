import { useMemo, useState } from "react";
import { calculateCgpa, MAX_CGPA_SEMESTERS } from "../utils/cgpa";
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
  return rowError?.[field] ?? "";
}

function formatCredits(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export default function CgpaCalculatorPage() {
  const [rows, setRows] = useState(INITIAL_ROWS);
  const calculation = useMemo(() => calculateCgpa(rows), [rows]);

  function updateRow(id, field, value) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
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
  }

  function resetCalculator() {
    setRows(INITIAL_ROWS.map((row) => ({ ...row })));
  }

  function tryExample() {
    setRows(EXAMPLE_ROWS.map((row) => ({ ...row })));
  }

  return (
    <div className="cgpa-page">
      <main className="cgpa-page__main" aria-labelledby="cgpa-page-title">
        <header className="cgpa-page__intro">
          <div>
            <p className="cgpa-page__eyebrow">Student tools</p>
            <h1 id="cgpa-page-title">CGPA calculator</h1>
            <p className="cgpa-page__lead">
              Enter the SGPA and actual total credits for each semester to estimate your credit-weighted CGPA.
            </p>
          </div>
          <span className="cgpa-page__local-badge">No login or upload</span>
        </header>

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
              Use the SGPA shown on your marks card and the semester&apos;s actual credit total. A zero SGPA is valid.
            </p>

            <div className="cgpa-page__rows" role="group" aria-label="Semester entries">
              {rows.map((row, index) => {
                const rowError = calculation.rowErrors[index];
                const sgpaError = fieldError(rowError, "sgpa");
                const creditsError = fieldError(rowError, "credits");
                const rowErrorId = `cgpa-row-${row.id}-error`;
                const sgpaDescribedBy = ["cgpa-entry-hint", sgpaError ? rowErrorId : ""].filter(Boolean).join(" ");
                const creditsDescribedBy = ["cgpa-entry-hint", creditsError ? rowErrorId : ""].filter(Boolean).join(" ");

                return (
                  <div className={`cgpa-page__semester-row${rowError?.message ? " cgpa-page__semester-row--invalid" : ""}`} key={row.id} data-testid="cgpa-semester-row">
                    <div className="cgpa-page__semester-label">
                      <span>Semester {index + 1}</span>
                      {index === 0 ? <small>Start here</small> : null}
                    </div>
                    <div className="cgpa-page__field">
                      <label htmlFor={`cgpa-semester-${row.id}-sgpa`}><span className="sr-only">Semester {index + 1} </span>SGPA</label>
                      <input
                        id={`cgpa-semester-${row.id}-sgpa`}
                        name={`semester-${index + 1}-sgpa`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={row.sgpa}
                        onChange={(event) => updateRow(row.id, "sgpa", event.target.value)}
                        placeholder="e.g. 8.2"
                        aria-describedby={sgpaDescribedBy}
                        aria-invalid={Boolean(sgpaError)}
                      />
                      {sgpaError ? <span className="cgpa-page__field-error">{sgpaError}</span> : null}
                    </div>
                    <div className="cgpa-page__field">
                      <label htmlFor={`cgpa-semester-${row.id}-credits`}><span className="sr-only">Semester {index + 1} </span>credits</label>
                      <input
                        id={`cgpa-semester-${row.id}-credits`}
                        name={`semester-${index + 1}-credits`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={row.credits}
                        onChange={(event) => updateRow(row.id, "credits", event.target.value)}
                        placeholder="e.g. 24"
                        aria-describedby={creditsDescribedBy}
                        aria-invalid={Boolean(creditsError)}
                      />
                      {creditsError ? <span className="cgpa-page__field-error">{creditsError}</span> : null}
                    </div>
                    <button
                      type="button"
                      className="cgpa-page__remove"
                      onClick={() => removeSemester(row.id)}
                      disabled={rows.length === 1}
                      aria-label={`Remove semester ${index + 1}`}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                    {rowError?.message ? <p id={rowErrorId} className="cgpa-page__row-error" role="alert">{rowError.message}</p> : null}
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
                ) : null}
              </div>

            {!calculation.result ? (
              <div className={`cgpa-page__empty${calculation.hasEntries ? " cgpa-page__empty--error" : ""}`} data-testid="cgpa-empty-state" role={calculation.hasEntries ? "alert" : "status"} aria-live="polite">
                <span className="cgpa-page__empty-icon" aria-hidden="true">—</span>
                <h3>{calculation.hasEntries ? "Finish the started rows" : "Your result will appear here"}</h3>
                <p>{calculation.error}</p>
              </div>
            ) : null}

            <div className="cgpa-page__formula">
              <p className="cgpa-page__formula-title">How it is calculated</p>
              <p>CGPA = Σ(SGPA × semester credits) ÷ Σ(semester credits)</p>
              <p className="cgpa-page__formula-note">The result is rounded to two decimals only for display. Unequally credited semesters are weighted by their actual totals.</p>
            </div>
          </aside>
        </div>

        <section className="cgpa-page__notes" aria-labelledby="cgpa-notes-title">
          <h2 id="cgpa-notes-title">A useful estimate, not an official transcript</h2>
          <p>
            This calculator uses the SGPAs and credits you enter. Backlog, repeat-course and lateral-entry reconciliation can follow your official marks card and institution rules; it is not automated here.
          </p>
          <p>
            VTU B.E./B.Tech Regulations 2022, clause 22OB6.6 defines CGPA as the credit-weighted mean and reports it to two decimals. <a href="https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf" target="_blank" rel="noopener noreferrer">Read the official VTU regulation (PDF)</a>.
          </p>
          <p className="cgpa-page__privacy-note">Calculated locally in this browser. No login, account data, academic lookup, upload or database write is used.</p>
        </section>
      </main>
    </div>
  );
}
