export const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

export const SEMESTER_OPTIONS = SEMESTERS.map((sem) => ({ value: sem, label: `Semester ${sem}` }));

export const OTHER_COLLEGE_ID = "__other__";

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

export function collegeDescription(college) {
  return [college.short_name, college.city, college.kea_code ? `KEA ${college.kea_code}` : null]
    .filter(Boolean)
    .join(" • ");
}

export function applyCollegeSelection(college, setters) {
  const { setIsOther, setOtherName, setId, setDisplay } = setters;

  if (!college) {
    setIsOther(false);
    setOtherName("");
    setId("");
    setDisplay("");
    return;
  }

  if (isOtherCollegeOption(college)) {
    setIsOther(true);
    setId("");
    setDisplay(OTHER_COLLEGE_OPTION.canonical_name);
    return;
  }

  setIsOther(false);
  setOtherName("");
  setId(college.id ?? "");
  setDisplay(college.canonical_name ?? "");
}

export function filterByQuery(list, query, fields) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    fields.some((field) => String(item[field] ?? "").toLowerCase().includes(q)),
  );
}
