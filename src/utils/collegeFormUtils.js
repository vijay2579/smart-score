const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

export const SEMESTER_OPTIONS = SEMESTERS.map((sem) => ({ value: sem, label: `Semester ${sem}` }));

const OTHER_COLLEGE_ID = "__other__";

export const OTHER_COLLEGE_OPTION = {
  id: OTHER_COLLEGE_ID,
  canonical_name: "Other — my college isn't listed",
  short_name: null,
  city: null,
  kea_code: null,
};

export function isOtherCollegeOption(college) {
  return college?.id === OTHER_COLLEGE_ID;
}

export function collegeLabel(college) {
  return college?.canonical_name ?? "";
}

export function filterByQuery(list, query, fields) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    fields.some((field) => String(item[field] ?? "").toLowerCase().includes(q)),
  );
}

/** Splits a single "Name" field into first_name / last_name: the last
 *  word becomes last_name, everything before it first_name. A one-word
 *  name is all first_name (last_name empty). */
export function splitFullName(raw) {
  const parts = String(raw ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}
