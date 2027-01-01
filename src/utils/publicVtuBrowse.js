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

// ── Default subject selection ──────────────────────────────────────────
// 1st/2nd-semester subjects are shared "common" rows across every branch, so
// the raw catalog mixes streams (e.g. "Applied Chemistry for ME Stream" shows
// up for ECE). The automatic default must pick a real subject from the
// student's own semester and stream, deterministically (same choice every
// visit), never just the first/random row.

const STREAM_PATTERNS = [
  ["CSE", /\b(cse|computer\s*science|information\s*science|ise|artificial\s*intelligence|ai\s*(?:&|and)\s*ml|aiml|data\s*science|cyber|iot)\b/i],
  ["ECE", /\b(ece|electronics|telecommunication|vlsi|instrumentation)\b/i],
  ["EEE", /\b(eee|electrical)\b/i],
  ["ME", /\b(me|mechanical|automobile|automotive|mechatronics|manufacturing|industrial\s*engineering)\b/i],
  ["CV", /\b(cv|civil)\b/i],
  ["AE", /\b(aeronautical|aerospace|ae)\b/i],
  ["BT", /\b(biotechnology|biotech|bio\s*technology)\b/i],
  ["CH", /\b(chemical|chem)\b/i],
];

function detectStreams(text) {
  const found = new Set();
  const value = stringValue(text);
  if (!value) return found;
  for (const [stream, pattern] of STREAM_PATTERNS) {
    if (pattern.test(value)) found.add(stream);
  }
  return found;
}

// Streams a subject is explicitly written for, e.g. "Chemistry for EEE Stream",
// "Computer-Aided Engineering Drawing (CV / ME / ECE / EEE / DS)", "for ECE".
function subjectStreamHints(subject) {
  const title = stringValue(subject?.full_name) || stringValue(subject?.canonical_name);
  const hints = new Set();
  const forMatch = title.match(/\bfor\s+([A-Za-z/&,\s]+?)(?:\s+stream)?(?:\)|\s*$|,)/i);
  const parenMatch = title.match(/\(([^)]*\b(?:CV|ME|ECE|EEE|DS|CSE)\b[^)]*)\)/i);
  for (const fragment of [forMatch?.[1], parenMatch?.[1]]) {
    for (const stream of detectStreams(fragment)) hints.add(stream);
  }
  // Codes such as BE-CSE-SEM4-..., BE-ECE-SEM3-... name the owning branch.
  // Note: the code prefix (BE-CSE-SEM..) is only the folder the paper was
  // uploaded under, so it is NOT used as a stream hint on its own.
  if (/\/DS\b/i.test(parenMatch?.[1] ?? "")) hints.add("CSE");
  for (const [stream, pattern] of TITLE_STREAM_PATTERNS) {
    if (pattern.test(title)) hints.add(stream);
  }
  return hints;
}

// Title keywords that reveal the stream a subject belongs to even without an
// explicit "for ... Stream" suffix (e.g. "Civil", "Basic Thermodynamics").
const TITLE_STREAM_PATTERNS = [
  ["CSE", /\b(data structures?|computer|computers?|programming|dbms|database|operating systems?|object oriented|python|java|web technology|machine learning|artificial intelligence|software|information science|computer science|c programming)\b/i],
  ["ECE", /\b(electronics?|signals?|vlsi|digital design|analog|microcontroller|semiconductor|instrumentation|communication systems?)\b/i],
  ["EEE", /\b(electrical|power systems?|electrical machines|dc machines|transformers?)\b/i],
  ["ME", /\b(mechanical|thermodynamics|fluid|fluids|manufacturing|machines?|machine tools|kinematics|metrology|automobile|cad\/cam)\b/i],
  ["CV", /\b(civil|structural|structures|surveying|survey|concrete|construction|soil mechanics|geotechnical)\b/i],
  ["AE", /\b(aeronautical|aerodynamics|propulsion|aerospace)\b/i],
  ["BT", /\b(biotechnology|molecular biology|biochemistry|microbiology)\b/i],
  ["CH", /\b(chemical|petroleum|polymer|chemical engineering)\b/i],
];

const CORE_FIRST_YEAR_RE = /\b(chemistry|physics|mathematics|calculus|differential|linear algebra|communication|communicative english|technical english|engineering mechanics|c\s*programming|c programming|computer-aided engineering drawing|basic electronics|basic electrical)\b/i;

function defaultSubjectScore(subject, { branchText = "", semester = null } = {}) {
  const branchStreams = detectStreams(branchText);
  const hints = subjectStreamHints(subject);
  const title = stringValue(subject?.full_name);
  const code = stringValue(subject?.canonical_name).toUpperCase();
  const schemes = subjectSchemes(subject);
  let score = 0;

  if (hints.size === 0) {
    score += 10;
  } else {
    const matchesBranch = branchStreams.size === 0 || [...hints].some((hint) => branchStreams.has(hint));
    score += matchesBranch ? 60 : -150;
  }

  if (schemes.some((name) => /2022/i.test(name))) score += 20;
  if (schemes.some((name) => /2022/i.test(name)) && schemes.some((name) => /2025/i.test(name))) score += 10;
  if (!schemes.some((name) => /\(unverified\)/i.test(name))) score += 5;

  // Branch-owned rows (BE-<BRANCH>-SEM..) are the student's own courses; common
  // rows are only the natural default in the shared 1st/2nd semesters.
  const isBranchOwned = /^BE-(?!COMMON)/.test(code);
  if (Number(semester) <= 2) {
    if (!isBranchOwned) score += 15;
    if (CORE_FIRST_YEAR_RE.test(title)) score += 15;
  } else if (isBranchOwned) {
    score += 20;
  }

  if (subject?.exact_semester === true) score += 40;

  // Most past papers = most useful default for a past-papers app (capped so
  // stream fit always wins first).
  score += Math.min(Number(subject?.paper_count) || 0, 10) * 3;

  return score;
}

/**
 * Deterministically pick the best default subject offered in the selected
 * branch + semester (scores stream fit, scheme coverage, branch ownership and
 * alphabetical order as the final tie-break).
 */
export function pickDefaultSemesterSubject(options, { branchText = "", semester = null } = {}) {
  const rows = (Array.isArray(options) ? options : []).filter((subject) => subject?.id);
  if (!rows.length) return null;
  const ranked = [...rows].sort((a, b) => {
    const diff = defaultSubjectScore(b, { branchText, semester }) - defaultSubjectScore(a, { branchText, semester });
    if (diff !== 0) return diff;
    return subjectLabel(a).localeCompare(subjectLabel(b), "en", { sensitivity: "base" });
  });
  return ranked[0];
}
