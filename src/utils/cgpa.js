const DECIMAL_LEXEME = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

export const MAX_CGPA_SEMESTERS = 8;

function isBlank(value) {
  return value === null || value === undefined || value === "";
}

function parseDecimal(value) {
  if (typeof value !== "string" || !DECIMAL_LEXEME.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function emptyRowError(index) {
  return { index, sgpa: null, credits: null, message: null };
}

/**
 * Validate semester rows and calculate a credit-weighted CGPA without
 * rounding intermediate values. Rows with both fields blank are ignored.
 * Any started row must be complete and valid before a result is returned.
 */
export function calculateCgpa(rows) {
  if (!Array.isArray(rows)) {
    return {
      ok: false,
      result: null,
      rows: [],
      rowErrors: [],
      hasEntries: false,
      error: "Enter semester SGPA and credits to calculate an estimate.",
    };
  }

  const completedRows = [];
  const rowErrors = [];
  let hasEntries = false;

  rows.forEach((row, index) => {
    const source = row && typeof row === "object" ? row : {};
    const sgpaValue = typeof source.sgpa === "string" ? source.sgpa : "";
    const creditsValue = typeof source.credits === "string" ? source.credits : "";
    const sgpaBlank = isBlank(sgpaValue);
    const creditsBlank = isBlank(creditsValue);

    if (sgpaBlank && creditsBlank) {
      rowErrors.push(emptyRowError(index));
      return;
    }

    hasEntries = true;
    const errors = { index, sgpa: null, credits: null, message: null };
    const sgpa = parseDecimal(sgpaValue);
    const credits = parseDecimal(creditsValue);

    if (sgpaBlank) {
      errors.sgpa = "Enter this semester's SGPA.";
    } else if (sgpa === null) {
      errors.sgpa = "Use a number from 0 to 10.";
    } else if (sgpa < 0 || sgpa > 10) {
      errors.sgpa = "SGPA must be between 0 and 10.";
    }

    if (creditsBlank) {
      errors.credits = "Enter the actual credit total.";
    } else if (credits === null) {
      errors.credits = "Use a positive decimal number.";
    } else if (credits <= 0) {
      errors.credits = "Credits must be greater than 0.";
    }

    if (errors.sgpa || errors.credits) {
      errors.message = "Complete or correct this semester before calculating.";
      rowErrors.push(errors);
      return;
    }

    rowErrors.push(emptyRowError(index));
    completedRows.push({ index, sgpa, credits });
  });

  const hasErrors = rowErrors.some((row) => row.message);
  if (hasErrors || completedRows.length === 0) {
    return {
      ok: false,
      result: null,
      rows: completedRows,
      rowErrors,
      hasEntries,
      error: hasErrors
        ? "Complete or correct each started semester to see your CGPA estimate."
        : "Add at least one completed semester to see your CGPA estimate.",
    };
  }

  const totalCredits = completedRows.reduce((sum, row) => sum + row.credits, 0);
  const totalPoints = completedRows.reduce((sum, row) => sum + row.sgpa * row.credits, 0);
  const cgpa = totalPoints / totalCredits;

  if (!Number.isFinite(cgpa) || !Number.isFinite(totalCredits) || !Number.isFinite(totalPoints) || totalCredits <= 0) {
    return {
      ok: false,
      result: null,
      rows: completedRows,
      rowErrors,
      hasEntries,
      error: "The entered credit totals could not produce a finite result.",
    };
  }

  return {
    ok: true,
    result: {
      cgpa,
      semesterCount: completedRows.length,
      totalCredits,
      totalPoints,
    },
    rows: completedRows,
    rowErrors,
    hasEntries,
    error: null,
  };
}

export function validateCgpaRows(rows) {
  return calculateCgpa(rows);
}

export function isCgpaNumericLexeme(value) {
  return typeof value === "string" && DECIMAL_LEXEME.test(value) && Number.isFinite(Number(value));
}
