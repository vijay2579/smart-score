export const VTU_GRADES = ["O", "S", "A+", "A", "B+", "B", "C", "P", "F"];

const GRADE_POINTS = {
  O: 10,
  S: 10,
  "A+": 9,
  A: 8,
  "B+": 7,
  B: 6,
  C: 5,
  P: 4,
  E: 4,
  F: 0,
  X: 0,
  I: 0,
  W: 0,
};

export function normalizeUsnInput(value) {
  let usn = String(value ?? "")
    .toUpperCase()
    // Keep only A-Z / 0-9 so pastes with hyphens, zero-width chars, or BOM still work.
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 20);

  // Fix common O/0 and I/1 typos in digit slots: R CC YY BB NNN
  if (usn.length === 10) {
    const chars = usn.split("");
    const asDigit = (ch) => (ch === "O" ? "0" : ch === "I" || ch === "L" ? "1" : ch);
    chars[0] = asDigit(chars[0]);
    chars[3] = asDigit(chars[3]);
    chars[4] = asDigit(chars[4]);
    chars[7] = asDigit(chars[7]);
    chars[8] = asDigit(chars[8]);
    chars[9] = asDigit(chars[9]);
    usn = chars.join("");
  }

  return usn;
}

/** VTU USN: region + college(2) + year(2) + branch(2) + roll(3), e.g. 4JN25EC074 */
export function isValidUsn(usn) {
  return /^[1-9][A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{3}$/.test(normalizeUsnInput(usn));
}

export function gradeTone(grade) {
  const g = String(grade ?? "").toUpperCase();
  if (["O", "S", "A+", "A"].includes(g)) return "good";
  if (["B+", "B", "C", "P"].includes(g)) return "warn";
  return "fail";
}

export function previewSgpa(subjects) {
  let credits = 0;
  let weighted = 0;
  for (const row of subjects ?? []) {
    const cr = Number(row.credits ?? 0);
    const pts = GRADE_POINTS[String(row.grade ?? "").toUpperCase()];
    if (!Number.isFinite(cr) || cr <= 0 || pts == null) continue;
    credits += cr;
    weighted += pts * cr;
  }
  if (!credits) return null;
  return Math.round((weighted / credits) * 100) / 100;
}

export function formatCgpa(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(2);
}

export function gradePointsFor(grade, fallback = null) {
  if (fallback != null && Number.isFinite(Number(fallback))) {
    return Number(fallback);
  }
  const pts = GRADE_POINTS[String(grade ?? "").toUpperCase()];
  return pts == null ? null : pts;
}

export function formatGradePoints(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function relativeUpdatedLabel(iso) {
  if (!iso) return "Saved on Smart Score";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "Saved on Smart Score";
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `Updated ${days}d ago`;
}

export function emptySubjectRow() {
  return { subject_code: "", subject_name: "", credits: "3", grade: "A" };
}
