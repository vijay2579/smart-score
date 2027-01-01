export const ALL_SCHEMES = "";

function stringValue(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

export function branchId(branch) {
  return stringValue(branch?.id);
}

export function getDefaultBranchId(branches) {
  const availableBranches = Array.isArray(branches) ? branches.filter((branch) => branchId(branch)) : [];
  const cseBranch = availableBranches.find((branch) => {
    const code = stringValue(branch.code).toUpperCase();
    const name = stringValue(branch.name).toUpperCase();
    return code === "CSE" || name === "CSE" || name === "COMPUTER SCIENCE AND ENGINEERING";
  });
  return branchId(cseBranch || availableBranches[0]);
}

export function getDefaultSemester(semesters) {
  if (!Array.isArray(semesters)) return "";
  const firstAvailable = semesters.find((value) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= 8;
  });
  return firstAvailable == null ? "" : String(firstAvailable);
}

export function subjectLabel(subject) {
  return stringValue(subject?.full_name) || stringValue(subject?.canonical_name) || "Subject";
}

export function subjectCode(subject) {
  return stringValue(subject?.canonical_name);
}

// Canonical names can be slugs like "BE-COMMON-SEM1-1BCHEC102"; show the
// trailing subject code only so phone cards stay one line.
export function subjectCodeShort(subject) {
  const code = subjectCode(subject);
  if (!code.includes("-")) return code;
  const parts = code.split("-");
  return parts[parts.length - 1] || code;
}

export function subjectSchemes(subject) {
  if (!Array.isArray(subject?.scheme_names)) return [];
  return subject.scheme_names.map(stringValue).filter(Boolean);
}

export function getSchemeOptions(subjects, selectedScheme = ALL_SCHEMES) {
  const schemes = new Set();
  for (const subject of Array.isArray(subjects) ? subjects : []) {
    for (const scheme of subjectSchemes(subject)) schemes.add(scheme);
  }
  if (selectedScheme) schemes.add(selectedScheme);
  return [...schemes];
}

export function filterPublicSubjects(subjects, { search = "", scheme = ALL_SCHEMES } = {}) {
  const rows = Array.isArray(subjects) ? subjects : [];
  const query = stringValue(search).toLocaleLowerCase();
  return rows.filter((subject) => {
    const searchableText = `${subjectLabel(subject)} ${subjectCode(subject)}`.toLocaleLowerCase();
    const matchesSearch = !query || searchableText.includes(query);
    const matchesScheme = !scheme || subjectSchemes(subject).includes(scheme);
    return matchesSearch && matchesScheme;
  });
}

export function resetBrowseFilters() {
  return { search: "", scheme: ALL_SCHEMES };
}
