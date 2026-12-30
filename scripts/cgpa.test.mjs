import assert from "node:assert/strict";
import test from "node:test";
import { calculateCgpa, isCgpaNumericLexeme, validateCgpaRows } from "../src/utils/cgpa.js";

const unequalRows = [
  { sgpa: "8.25", credits: "21.5" },
  { sgpa: "6.75", credits: "14" },
];

// Expected fixture values are evaluated expressions so no intermediate value
// is rounded or hand-calculated in the test.
const unequalExpectedCredits = unequalRows.reduce((sum, row) => sum + Number(row.credits), 0);
const unequalExpectedPoints = unequalRows.reduce((sum, row) => sum + Number(row.sgpa) * Number(row.credits), 0);
const unequalExpectedCgpa = unequalExpectedPoints / unequalExpectedCredits;

 test("calculates a credit-weighted result for unequal semester credits", () => {
  const result = calculateCgpa(unequalRows);
  assert.equal(result.ok, true);
  assert.equal(result.result.semesterCount, 2);
  assert.equal(result.result.totalCredits, unequalExpectedCredits);
  assert.equal(result.result.totalPoints, unequalExpectedPoints);
  assert.equal(result.result.cgpa, unequalExpectedCgpa);
});

test("retains full precision internally and rounds only when the page displays it", () => {
  const result = calculateCgpa([
    { sgpa: "10", credits: "3" },
    { sgpa: "0", credits: "7" },
  ]);
  assert.equal(result.result.cgpa, (10 * 3 + 0 * 7) / (3 + 7));
  assert.equal(result.result.cgpa.toFixed(2), "3.00");
  assert.equal(result.result.totalPoints, 30);
});

test("accepts decimal SGPA and credit totals and keeps a genuine zero SGPA", () => {
  const result = calculateCgpa([
    { sgpa: "0.0", credits: "18.5" },
    { sgpa: "9.75", credits: "20.25" },
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.result.semesterCount, 2);
  assert.equal(result.result.totalCredits, 38.75);
  assert.equal(result.result.cgpa, (0 * 18.5 + 9.75 * 20.25) / 38.75);
});

test("ignores fully blank rows but blocks a partial row", () => {
  const blanks = calculateCgpa([
    { sgpa: "", credits: "" },
    { sgpa: "8", credits: "20" },
    { sgpa: "", credits: "" },
  ]);
  assert.equal(blanks.ok, true);
  assert.equal(blanks.result.semesterCount, 1);

  const partial = calculateCgpa([
    { sgpa: "8", credits: "" },
    { sgpa: "7", credits: "20" },
  ]);
  assert.equal(partial.ok, false);
  assert.equal(partial.result, null);
  assert.equal(partial.rowErrors[0].credits, "Enter the actual credit total.");
});

test("rejects invalid numeric lexemes instead of accepting a parseFloat prefix", () => {
  for (const value of ["8abc", "20credits", "1e2", "Infinity", "NaN", "+8", " 8", "8 "]) {
    assert.equal(isCgpaNumericLexeme(value), false, value);
  }
  assert.equal(isCgpaNumericLexeme(".5"), true);
  assert.equal(isCgpaNumericLexeme("10."), true);

  const invalid = calculateCgpa([{ sgpa: "8abc", credits: "20" }]);
  assert.equal(invalid.ok, false);
  assert.match(invalid.rowErrors[0].sgpa, /0 to 10/);
});

test("rejects out-of-range SGPA and non-positive/non-finite credits", () => {
  for (const row of [
    { sgpa: "10.01", credits: "20" },
    { sgpa: "-1", credits: "20" },
    { sgpa: "8", credits: "0" },
    { sgpa: "8", credits: "-2" },
  ]) {
    const result = calculateCgpa([row]);
    assert.equal(result.ok, false);
    assert.equal(result.result, null);
  }
});

test("is robust for non-array and malformed row inputs", () => {
  assert.equal(calculateCgpa(null).ok, false);
  assert.equal(calculateCgpa(undefined).result, null);
  assert.equal(calculateCgpa({ sgpa: "8", credits: "20" }).rowErrors.length, 0);

  const malformed = calculateCgpa([null, 4, { sgpa: "", credits: "" }]);
  assert.equal(malformed.ok, false);
  assert.equal(malformed.result, null);
  assert.equal(malformed.rowErrors.length, 3);
  assert.equal(validateCgpaRows([{ sgpa: "8", credits: "20" }]).ok, true);
});

test("does not return a plausible result when finite individual credits overflow their totals", () => {
  const hugeCredits = "1" + "0".repeat(308);
  assert.equal(Number.isFinite(Number(hugeCredits)), true);
  for (const rows of [
    [{ sgpa: "0", credits: hugeCredits }, { sgpa: "0", credits: hugeCredits }],
    [{ sgpa: "10", credits: hugeCredits }],
  ]) {
    const calculation = calculateCgpa(rows);
    assert.equal(calculation.ok, false);
    assert.equal(calculation.result, null);
  }
});
