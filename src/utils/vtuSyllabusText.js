// Turns a stored VTU syllabus page (full course page: outcomes, modules,
// textbooks, assessment) into module parts a student can copy one by one.
const FOOTER = /^\s*(annexure\b.*|\(\d{2}[./]\d{2}[./]\d{4}\)|\d{1,3})\s*$/i;
const MODULE_LINE = /^\s*(?:module|unit)\s*[-–:.]?\s*(\d{1,2})\s*[:\-–]?\s*(.*)$/i;
// "8 Hr", "8 Hours Theory + 4 Hours Tutorials", "(10 Hours)" — not a title
const HOURS_ONLY = /^[\s(]*\d+\s*h(?:r|rs|ours?)?\b[\s\w+()&,.–-]*$/i;
const COURSE_TITLE_LINE = /^\s*course title\s*:/i;
// PDF header noise (circulation stamps, dates, template names) and section
// headings that start the back matter after the last module.
const NOISE_LINE =
  /^\s*(@#.*|\d{2}[./]\d{2}[./]\d{4}\s*\d*|mkv-template.*|annexure.*|ipcc\s*\(\d{2}\.\d{2}\.\d{4}\))$/i;
const END_OF_MODULES =
  /^\s*(course\s+outcomes?|assessment\s+details?|text\s*-?\s*books?\s*:?\s*$|reference\s+books?|books?\s+(and|&)\s+references?|question\s+paper\s+pattern|course\s+objectives?|practical\s+component|cie\s+(for|marks|assessments?)|see\s+(for|marks|assessments?)|sl\.?\s*no\.?\s*experiments?|semester\s+end\s+examination\s+pattern|suggested\s+(reading|learning\s+resources)|web\s+resources?)/i;
const HOURS_TITLE = /^(no\.?\s*of\s*hours|total\s*hours|teaching\s*hours|hours|credits?)\b/i;
const COURSE_CODE = /^(?:[12]B)?[A-Z]{1,8}\d{3}[A-Z]?$/i;

function cleanLines(text) {
  return String(text ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => !FOOTER.test(line) && !COURSE_TITLE_LINE.test(line) && !NOISE_LINE.test(line))
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Split a course page into { modules: [{ n, title, text }], other }. */
export function parseSyllabusModules(content) {
  const text = cleanLines(content);
  const lines = text.split("\n");
  const marks = [];
  lines.forEach((line, i) => {
    const m = line.match(MODULE_LINE);
    if (m) marks.push({ i, n: Number(m[1]), rest: m[2].trim() });
  });
  if (marks.length === 0) {
    return { modules: [], other: text };
  }

  // Page breaks repeat the heading (e.g. "MODULE-1" alone before "MODULE-1 8 Hr");
  // keep the first heading for each module number.
  const firstByN = new Map();
  const kept = [];
  marks.forEach((mk) => {
    if (!firstByN.has(mk.n)) {
      firstByN.set(mk.n, mk);
      kept.push(mk);
    }
  });

  const start = marks[0].i;
  const modules = kept.map((mk, k) => {
    const end = k + 1 < kept.length ? kept[k + 1].i : lines.length;
    let title = mk.rest;
    let bodyLines = lines.slice(mk.i + 1, end);
    const stopAt = bodyLines.findIndex((l) => END_OF_MODULES.test(l));
    if (stopAt >= 0) bodyLines = bodyLines.slice(0, stopAt);
    title = title.replace(/\s*\(\s*\d+\s*h(?:rs?|ours?)?.*$/i, "").trim();
    if (!title || HOURS_ONLY.test(title) || HOURS_TITLE.test(title)) {
      const firstContent = bodyLines.find((l) => l.trim() && !HOURS_ONLY.test(l));
      title = firstContent ? firstContent.trim() : "";
    }
    const fullTitle = title;
    if (title.length > 90) title = `${title.slice(0, 87).trimEnd()}…`;
    const body = bodyLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { n: mk.n, title, text: `Module-${mk.n}${fullTitle ? `: ${fullTitle}` : ""}\n${body}`.trim() };
  });

  const other = lines.slice(0, start).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { modules, other };
}

export function syllabusFullText(content) {
  const { modules, other } = parseSyllabusModules(content);
  return modules.length ? modules.map((m) => m.text).join("\n\n") : other;
}

/** Cut text to maxChars at a line break (falls back to a word break). */
export function cutAtBoundary(text, maxChars) {
  if (!text || text.length <= maxChars) return text ?? "";
  const nl = text.lastIndexOf("\n", maxChars);
  if (nl > maxChars * 0.7) return text.slice(0, nl).trimEnd();
  const sp = text.lastIndexOf(" ", maxChars);
  return text.slice(0, sp > 0 ? sp : maxChars).trimEnd();
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function textTokens(value) {
  return String(value ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
}

function courseCodeFromValue(value) {
  const matches = textTokens(value).filter((token) => COURSE_CODE.test(token));
  return matches.at(-1) ?? null;
}

/**
 * Return the selected subject's printed course code without changing its
 * scheme-specific prefix. The 2025 1BCS303 and 2022 BCS302 identities remain
 * different courses even when their titles look similar.
 */
export function getSubjectCourseCode(subject) {
  const explicit = subject?.course_code ?? subject?.courseCode ?? subject?.code;
  return courseCodeFromValue(explicit) || courseCodeFromValue(subject?.canonical_name) || courseCodeFromValue(subject?.full_name);
}

/** Normalize typography only; never remove a scheme/year prefix such as 1B or 2B. */
export function normalizeVtuCourseCode(value) {
  const token = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return COURSE_CODE.test(token) ? token : null;
}

/**
 * Match the exact code in the explicitly selected scheme. Some stored
 * subjects join two printed codes (e.g. "BCHEC102202" = BCHEC102/BCHEC202),
 * so as a fallback take the longest stored course code that is a prefix of
 * the subject code, but only when exactly one course fits.
 */
export function matchVtuSyllabusCourse(rows, subject, scheme) {
  const subjectCode = normalizeVtuCourseCode(getSubjectCourseCode(subject));
  const selectedScheme = Number(scheme);
  if (!subjectCode || !Number.isInteger(selectedScheme)) return null;
  const inScheme = (Array.isArray(rows) ? rows : []).filter((row) => Number(row?.scheme) === selectedScheme);
  const exact = inScheme.find((row) => normalizeVtuCourseCode(row?.code) === subjectCode);
  if (exact) return exact;

  let best = null;
  let bestLen = 0;
  let tie = false;
  inScheme.forEach((row) => {
    const code = normalizeVtuCourseCode(row?.code);
    if (!code || code.length < 6 || !subjectCode.startsWith(code)) return;
    if (code.length > bestLen) {
      best = row;
      bestLen = code.length;
      tie = false;
    } else if (code.length === bestLen && normalizeVtuCourseCode(best?.code) !== code) {
      tie = true;
    }
  });
  return tie ? null : best;
}

export function syllabusRowMatchesSelection(row, selected) {
  if (!row || !selected || String(row.id) !== String(selected.id)) return false;
  const selectedCode = normalizeVtuCourseCode(selected.code);
  return Boolean(selectedCode && selectedCode === normalizeVtuCourseCode(row.code));
}

/**
 * Best-guess VTU scheme (2022 or 2025) from a course code. Mirrors the
 * edge function rule: 1B…/2B… and 24xx–26xx codes are 2025 scheme,
 * B…/21xx–23xx codes are 2022 scheme. Returns null when unsure.
 */
export function guessSchemeFromCourseCode(value) {
  const code = normalizeVtuCourseCode(value);
  if (!code) return null;
  if (/^[12]B/.test(code)) return 2025;
  if (code.startsWith("B")) return 2022;
  const match = code.match(/^(\d{2})/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  if (year >= 24 && year <= 26) return 2025;
  if (year >= 21 && year <= 23) return 2022;
  return null;
}
