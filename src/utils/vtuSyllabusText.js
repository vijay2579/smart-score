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
  /^\s*(course\s+outcomes?|assessment\s+details?|text\s*-?\s*books?\s*:?\s*$|reference\s+books?|books?\s+(and|&)\s+references?|question\s+paper\s+pattern|course\s+objectives?|practical\s+component|cie\s+(for|marks|assessments?)|see\s+(for|marks|assessments?)|sl\.?\s*no\.?\s*experiments?|semester\s+end\s+examination\s+pattern|suggested\s+reading|web\s+resources?)/i;
const HOURS_TITLE =
  /^(no\.?\s*of\s*hours|total\s*hours|teaching\s*hours|hours|credits?)\b/i;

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
    return { modules: text ? [{ n: 1, title: "Syllabus", text }] : [], other: "" };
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
    if (title.length > 90) title = `${title.slice(0, 87).trimEnd()}…`;
    const body = bodyLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { n: mk.n, title, text: `Module-${mk.n}${title ? `: ${title}` : ""}\n${body}`.trim() };
  });

  const other = lines.slice(0, start).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { modules, other };
}

export function syllabusFullText(content) {
  const { modules } = parseSyllabusModules(content);
  return modules.map((m) => m.text).join("\n\n");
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
