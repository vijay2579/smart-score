// ============================================================
// VTU header normalizer — ONE source of truth for turning the many
// ways VTU papers/schemes print the same fact into a single value.
// handle-paper-upload/index.ts carries an identical copy (it is
// deployed as a self-contained file). Keep them byte-identical:
// run `node scripts/check-vtu-normalize.mjs` after editing either.
//
// Covered combinations (all tested in that script):
//   Semester: "3", "03", "3rd", "III", "iii", "Third", "thrid",
//     "Sem 3", "Sem-III", "Semester III", "Semester: III", "III SEMESTER",
//     "Vth", "IVth", "First/Second", "I/II", "1st/2nd", "1 & 2",
//     "VII and VIII", "3-4", "Semester - 5", "FIFTH SEM", "V Semester"
//   Code: "BCS402", "bcs402", "BCS 402", "BCS-402", "BCS_402",
//     "1BCS302", "IBCS302"/"lBCS302" (OCR 1 vs I vs l), "BCS306A",
//     "BCS306a", "BCS306 A", "BCS306x" (placeholder), "BME504L",
//     "18CS42", "21CS42", "1BMATDIP310"
//   Scheme: 1B… → 2025, B… → 2022, 2-digit prefix (17,18,21) → 20XX
//   Title: case, "&"/"and", punctuation, extra spaces
// ============================================================

export type SemesterValue = number | "combined";

const ROMAN_MAP: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8,
};
const WORD_MAP: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8,
};
// OCR / scan typos seen on VTU headers ("Thrid Semester").
const SEMESTER_TYPO_MAP: Record<string, number> = {
  thrid: 3, tird: 3, therd: 3,
  fivth: 5, fith: 5,
  frst: 1, frist: 1,
  seond: 2, secnd: 2, secound: 2,
  forth: 4, fouth: 4, fouurth: 4,
  sicth: 6, sixt: 6, sixtth: 6,
  sevnth: 7, seveth: 7, severth: 7,
  eigth: 8, eitgh: 8, eiighth: 8,
};

/** One semester token → number. "3", "03", "3rd", "III", "Third", "thrid". */
export function parseSemesterToken(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= 1 && raw <= 8 ? raw : null;
  const v = String(raw)
    .trim()
    .toLowerCase()
    .replace(/^0+(?=\d)/, "");
  if (!v) return null;
  if (WORD_MAP[v] !== undefined) return WORD_MAP[v];
  if (ROMAN_MAP[v] !== undefined) return ROMAN_MAP[v];
  if (SEMESTER_TYPO_MAP[v] !== undefined) return SEMESTER_TYPO_MAP[v];
  // "3rd", "2ND", "1st", "4 th", "Vth", "IIIrd"
  const ord = v.replace(/\s+/g, "").match(/^(\d{1,2}|i{1,3}|iv|v|vi{0,3}|viii)(?:st|nd|rd|th|rdth|h|d)$/);
  if (ord) {
    const base = ord[1];
    if (/^\d+$/.test(base)) {
      const n = parseInt(base, 10);
      return n >= 1 && n <= 8 ? n : null;
    }
    return ROMAN_MAP[base] ?? null;
  }
  if (/^\d{1,2}$/.test(v)) {
    const n = parseInt(v, 10);
    return n >= 1 && n <= 8 ? n : null;
  }
  return null;
}

/**
 * Full header semester → 1..8, or "combined" when the header lists two
 * semesters ("First/Second", "1 & 2", "VII and VIII"). Combined headers
 * are ambiguous by nature, so they are flagged rather than guessed; the
 * subject picker shows pairs (1&2, 3&4, 5&6, 7&8) for these.
 */
export function parseSemester(raw: string | number | null | undefined): SemesterValue | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().toLowerCase();
  if (!text) return null;

  const direct = parseSemesterToken(text);
  if (direct !== null) return direct;

  // Strip wrapper words: "semester", "sem", "sem.", "sem-", "semester:", "no."
  const cleaned = text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\b(semester|semesters|sem|semester no\.?|no\.?)\b/g, " ")
    .replace(/[^a-z0-9\s&/,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-:,]+|[-:,]+$/g, "")
    .trim();
  if (!cleaned) return null;

  // Split on "&", "/", "-", ",", " and ", " to "
  const parts = cleaned
    .split(/\s*(?:&|,|\/| to | and )\s*|\s*-\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const nums = parts.map(parseSemesterToken);
    if (nums.every((n) => n !== null) && new Set(nums).size > 1) return "combined";
  }

  const whole = parseSemesterToken(cleaned);
  if (whole !== null) return whole;

  const first = parseSemesterToken(cleaned.split(/\s+/)[0]);
  if (first !== null) return first;

  const after = cleaned.match(/(?:semester|sem)\s*[^a-z0-9]*\s*([a-z0-9]+)/);
  if (after) return parseSemesterToken(after[1]);

  return null;
}

// ------------------------------------------------------------
// Subject code normalization
// ------------------------------------------------------------

/**
 * Canonical printed form: uppercase, no spaces/punctuation, OCR fixes
 * (leading I/l → 1 in "1B…" codes), trailing placeholder "x" upper-cased.
 * "bcs 402" → "BCS402", "IBCS302" → "1BCS302", "BCS306x" → "BCS306X".
 */
export function normalizeSubjectCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let c = String(raw).replace(/\([^)]*\)/g, " ").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!c) return null;
  // OCR: "IBCS302" / "lBCS302" / "IBMATCS101" → "1B…"
  if (/^[IL]B[A-Z]/.test(c)) c = "1" + c.slice(1);
  // Placeholder "x" → "X" (already upper) — kept as-is for catalog matching.
  if (c.length < 4 || c.length > 16) return null;
  return c;
}

/**
 * All stored spellings a printed code may correspond to. Lookups should
 * try each variant in order (most specific first).
 *   BCS402   → [BCS402]
 *   1BCS302  → [1BCS302]            (2025 codes keep the 1)
 *   BCS306X  → [BCS306X, BCS306]    (placeholder family)
 *   BME504L  → [BME504L, BME504]    (lab suffix)
 *   BCS 402  → [BCS402]
 */
export function codeVariants(raw: string | null | undefined): string[] {
  const c = normalizeSubjectCode(raw);
  if (!c) return [];
  const out = [c];
  if (c.endsWith("X") && c.length > 5) out.push(c.slice(0, -1));
  if (/[A-Z]L?$/.test(c) && c.length > 5 && /\d/.test(c.slice(-2, -1)) && c.endsWith("L")) {
    out.push(c.slice(0, -1));
  }
  return [...new Set(out)];
}

/**
 * Base family of a code: prefix letters + 3 digits, ignoring the option
 * letter/lab suffix. "BCS306A" → "BCS306", "BCSL305" → "BCSL305",
 * "BME504L" → "BME504". Used as a last-resort fallback for the catalog
 * (e.g. a paper printed "BCS306" when the scheme lists BCS306A..D).
 */
export function codeFamily(raw: string | null | undefined): string | null {
  const c = normalizeSubjectCode(raw);
  if (!c) return null;
  const m = c.match(/^([1-8]?B[A-Z]{2,3}L?\d{3})/);
  return m ? m[1] : c;
}

/**
 * Scheme year from a printed subject code:
 *   1B… → 2025 scheme; B… (not 1B) → 2022 scheme;
 *   "17…", "18…", "21…" → 2017 / 2018 / 2021 scheme (older codes).
 */
export function inferSchemeYearFromSubjectCode(raw: string | null | undefined): number | null {
  const code = normalizeSubjectCode(raw);
  if (!code) return null;
  if (code.startsWith("1B")) return 2025;
  if (code.startsWith("B")) return 2022;
  const m = code.match(/^(\d{2})/);
  if (m) {
    const two = parseInt(m[1], 10);
    if (two >= 10 && two <= 29) return 2000 + two;
  }
  return null;
}

// ------------------------------------------------------------
// Title normalization (for matching the printed name against aliases)
// ------------------------------------------------------------
const TITLE_STOP = new Set(["the", "of", "for", "and", "a", "an", "in", "on"]);

export function normalizeTitle(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !TITLE_STOP.has(w))
    .join(" ");
}

/**
 * Header semester → 1..8 for storage. Combined headers ("First/Second")
 * cannot identify one semester from the text alone, so they return the
 * lower one and `wasCombinedSemester` tells the caller to double-check.
 */
export function parseSemesterNumber(raw: string | number | null | undefined): number | null {
  const v = parseSemester(raw);
  if (v !== "combined") return v;
  const text = String(raw).toLowerCase().replace(/\b(sem|semester)\b\.?/g, " ").split(/[^a-z0-9]+/).filter(Boolean);
  for (const t of text) {
    const n = parseSemesterToken(t);
    if (n !== null) return n;
  }
  return null;
}

export function wasCombinedSemester(raw: string | number | null | undefined): boolean {
  return parseSemester(raw) === "combined";
}

/**
 * Folder/zip names often glue the scheme year onto the code, e.g.
 * "BCHES102-2022" → "BCHES102202". Such a code must never create a new
 * subject when the real catalog code (BCHES102) already exists. Returns
 * the shorter, catalog-shaped codes to try, longest first.
 */
export function trimmedCodeCandidates(raw: string | null | undefined): string[] {
  const c = normalizeSubjectCode(raw);
  if (!c) return [];
  const out: string[] = [];
  for (const n of [2, 3, 4]) {
    if (c.length - n < 6) continue;
    const t = c.slice(0, c.length - n);
    if (/^1?B[A-Z]{2,6}\d{3}[A-Z]?$/.test(t)) out.push(t);
  }
  return out;
}
