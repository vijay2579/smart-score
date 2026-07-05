const HEADING_PATTERN =
  /^(?:(?:unit|module|chapter|part)\s*[\dIVXLC]+[\s.:)\-–—]*|\d+[\s.)]\s*[A-Z][\w\s/&-]*|[A-Z][A-Z0-9\s/&-]{3,})$/i;
const BULLET_PATTERN = /^[-–—•*▪▸►]\s+/;
const NUMBERED_BULLET_PATTERN = /^(\d+[\s.)])\s*/;

function classifyLine(trimmed) {
  if (!trimmed) return { type: "blank", text: "" };

  if (HEADING_PATTERN.test(trimmed)) {
    return { type: "heading", text: trimmed };
  }

  if (BULLET_PATTERN.test(trimmed)) {
    return { type: "bullet", marker: "•", text: trimmed.replace(BULLET_PATTERN, "") };
  }

  const numberedMatch = trimmed.match(NUMBERED_BULLET_PATTERN);
  if (numberedMatch && !HEADING_PATTERN.test(trimmed)) {
    return {
      type: "numbered",
      marker: numberedMatch[1].trim(),
      text: trimmed.slice(numberedMatch[0].length).trim(),
    };
  }

  return { type: "text", text: trimmed };
}

export function normalizeSyllabusQueryText(text = "") {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "  ")
    .split("\n")
    .map((line) => line.replace(/\s+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function formatSyllabusQueryLines(text = "") {
  const normalized = normalizeSyllabusQueryText(text);
  if (!normalized) return [];

  return normalized.split("\n").map((line) => classifyLine(line.trim()));
}
