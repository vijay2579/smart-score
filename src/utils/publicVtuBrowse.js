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

export function cleanSchemeName(name) {
  return stringValue(name).replace(/\s*\(unverified\)\s*$/i, "").trim();
}

export function cleanSubjectSchemes(subject) {
  const unique = new Set();
  for (const scheme of subjectSchemes(subject)) {
    const cleaned = cleanSchemeName(scheme);
    if (cleaned) unique.add(cleaned);
  }
  return [...unique];
}

const UPPERCASE_WORDS = new Set(["AI", "ML", "DS", "CSE", "ISE", "ECE", "EEE", "ME", "CV", "VTU", "OS", "DBMS", "CN", "IOT", "VLSI", "CAD", "CAM", "II", "III", "IV", "I", "C", "C++", "SQL", "JAVA", "PYTHON", "UNIX", "LINUX", "PHP", "HTML", "CSS"]);

function formatDisplayTitle(title) {
  const raw = stringValue(title);
  if (!raw) return "";
  const letters = raw.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 6 && raw === raw.toUpperCase()) {
    return raw
      .split(/\s+/)
      .map((word, idx) => {
        if (UPPERCASE_WORDS.has(word)) return word;
        const lower = word.toLowerCase();
        if (idx > 0 && ["and", "for", "of", "in", "to", "with", "on", "the", "a", "an"].includes(lower)) {
          return lower;
        }
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(" ");
  }
  return raw;
}

function hasVerifiedScheme(subject) {
  const raw = subjectSchemes(subject);
  return raw.some((scheme) => !/\(unverified\)/i.test(scheme));
}

function subjectQualityScore(subject) {
  const rawTitle = stringValue(subject?.full_name);
  const shortCode = subjectCodeShort(subject);
  let score = 0;
  if (hasVerifiedScheme(subject)) score += 100;
  if (rawTitle && rawTitle !== rawTitle.toUpperCase()) score += 30;
  if (shortCode && shortCode.length <= 10) score += 20;
  if (shortCode && shortCode.length <= 12) score += 10;
  return score - (shortCode ? shortCode.length : 0);
}

/**
 * Frontend-only presentation curation for the public VTU subject catalog:
 * - Strips "(unverified)" suffix from scheme badges so chips stay clean.
 * - Hides broken rows whose title is missing or identical to the raw subject code.
 * - Deduplicates repeated cards sharing the same normalized title + scheme set
 *   when browsing without a specific code search.
 */
export function curatePublicSubjects(subjects, { search = "" } = {}) {
  const rows = Array.isArray(subjects) ? subjects : [];
  const hasSearch = Boolean(stringValue(search));

  const cleaned = rows
    .filter((subject) => {
      const full = stringValue(subject?.full_name);
      const shortCode = subjectCodeShort(subject);
      if (!full) return false;
      if (shortCode && full.toUpperCase() === shortCode.toUpperCase()) return false;
      return true;
    })
    .map((subject) => ({
      subject: {
        ...subject,
        full_name: formatDisplayTitle(subject.full_name),
        scheme_names: cleanSubjectSchemes(subject),
      },
      score: subjectQualityScore(subject),
    }));

  if (hasSearch) {
    return cleaned.map((entry) => entry.subject);
  }

  const bestByKey = new Map();
  for (const entry of cleaned) {
    const { subject, score } = entry;
    const normTitle = subjectLabel(subject).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const schemeKey = subject.scheme_names.slice().sort().join("|");
    const dedupeKey = `${normTitle}::${schemeKey}`;
    const existing = bestByKey.get(dedupeKey);
    if (!existing || score > existing.score) {
      bestByKey.set(dedupeKey, entry);
    }
  }

  return [...bestByKey.values()].map((entry) => entry.subject);
}

export function buildSubjectDeepLink(baseRoute, { branchId: bId, semester, subjectId } = {}) {
  const params = new URLSearchParams();
  if (bId) params.set("branch", String(bId));
  if (semester != null && semester !== "") params.set("sem", String(semester));
  if (subjectId) params.set("subject", String(subjectId));
  const qs = params.toString();
  return qs ? `${baseRoute}?${qs}` : baseRoute;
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
