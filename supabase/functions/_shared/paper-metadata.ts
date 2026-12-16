// Shared paper-header metadata helpers (copied verbatim from
// handle-paper-upload/index.ts so admin-import-papers reads papers identically.
// If you change one, change the other.
// deno-lint-ignore-file no-explicit-any
import { PDFDocument } from "npm:pdf-lib";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
const GEMINI_MODEL = Deno.env.get("GEMINI_METADATA_MODEL") ?? "gemini-3.5-flash";
function log(msg: string) {
  console.log(`[paper-metadata] ${new Date().toISOString()} - ${msg}`);
}

export const SESSION_MAP: Record<string, string> = {
  jan: "JAN", january: "JAN",
  feb: "FEB", february: "FEB",
  mar: "MAR", march: "MAR",
  apr: "APR", april: "APR",
  may: "MAY",
  jun: "JUN", june: "JUN",
  jul: "JUL", july: "JUL",
  aug: "AUG", august: "AUG",
  sep: "SEP", september: "SEP",
  oct: "OCT", october: "OCT",
  nov: "NOV", november: "NOV",
  dec: "DEC", december: "DEC",
};

export function parseSessionToken(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  // split on common separators used for dual-month headers
  const firstToken = cleaned.split(/[\/\-\s]+/)[0].replace(/[^a-z]/g, "");
  return SESSION_MAP[firstToken] ?? null;
}

export function resolveSessionYear(rawSession: string, sessionCode: string, fallbackYear: number): number {
  const segments = rawSession.split(/[\/]+/);
  if (segments.length < 2) return fallbackYear;

  for (const segment of segments) {
    const alpha = segment.trim().toLowerCase().replace(/[^a-z]/g, "");
    if (SESSION_MAP[alpha] !== sessionCode) continue;
    const yearMatch = segment.match(/\d{4}/);
    if (yearMatch) return parseInt(yearMatch[0], 10);
  }

  return fallbackYear;
}

export function parseExamVariant(raw: string | null | undefined): string {
  if (!raw) return "REGULAR";
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!cleaned || cleaned === "regular" || cleaned === "na" || cleaned === "none") return "REGULAR";
  if (cleaned.includes("makeup")) return "MAKEUP";
  if (cleaned.includes("supplementary") || cleaned.includes("supple")) return "SUPPLEMENTARY";
  if (cleaned.includes("revaluation") || cleaned.includes("reval")) return "REVALUATION";
  // "Summer Semester" is a distinct catch-up sitting some VTU colleges run
  // alongside the regular semester exam — it can print the exact same
  // subject code/session/year as the regular exam, differing only in the
  // scheme line ("CBCS SCHEME - Summer Semester" vs plain "CBCS SCHEME").
  if (cleaned.includes("summer")) return "SUMMER";
  return "REGULAR";
}

const ROMAN_MAP: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8,
};

const WORD_MAP: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8,
};

const SEMESTER_TYPO_MAP: Record<string, number> = {
  thrid: 3,
  tird: 3,
  fivth: 5,
  fith: 5,
  frst: 1,
  frist: 1,
  seond: 2,
  secnd: 2,
  secound: 2,
  forth: 4,
  fouth: 4,
  fouurth: 4,
};

function tryParseJsonObjectFragment(fragment: string): Record<string, unknown> | null {
  const trimmed = fragment.trimEnd();
  if (!trimmed.startsWith("{")) return null;

  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    // fall through to brace repair
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }

    if (ch === "\"") {
      inString = true;
      continue;
    }

    if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }

  if (depth <= 0) return null;

  let repaired = trimmed.replace(/,\s*$/, "");
  if (inString) repaired += "\"";
  repaired += "}".repeat(depth);

  try {
    return JSON.parse(repaired) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function parseGeminiJsonObject<T = Record<string, unknown>>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*|```\s*$/g, "").trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    if (start === -1) {
      throw new Error(`No JSON object found in Gemini response: ${cleaned.slice(0, 300)}`);
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === "\"") {
          inString = false;
        }
        continue;
      }

      if (ch === "\"") {
        inString = true;
        continue;
      }

      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          return JSON.parse(cleaned.slice(start, i + 1)) as T;
        }
      }
    }

    const repaired = tryParseJsonObjectFragment(cleaned.slice(start));
    if (repaired) return repaired as T;

    throw new Error(`Gemini response was not valid JSON: ${cleaned.slice(0, 300)}`);
  }
}

export function parseMetadataFallback(text: string): ExtractedMetadata | null {
  const pickString = (key: string): string | null => {
    const match = text.match(new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i"));
    if (!match) return null;
    return match[1].replace(/\\"/g, "\"").trim() || null;
  };

  const pickNumber = (key: string): number | null => {
    const match = text.match(new RegExp(`"${key}"\\s*:\\s*(\\d+)`, "i"));
    return match ? Number(match[1]) : null;
  };

  const subject_name = pickString("subject_name");
  const session = pickString("session");
  const year = pickNumber("year");
  const semester = pickString("semester") ?? pickNumber("semester");
  const subject_code = pickString("subject_code");
  const exam_variant = pickString("exam_variant");

  if (!subject_name || !year || !session || semester == null) return null;

  return {
    subject_name,
    semester,
    year,
    session,
    subject_code,
    exam_variant,
  };
}

function tryParseSemesterToken(value: string): number | null {
  if (WORD_MAP[value] !== undefined) return WORD_MAP[value];
  if (ROMAN_MAP[value] !== undefined) return ROMAN_MAP[value];
  if (SEMESTER_TYPO_MAP[value] !== undefined) return SEMESTER_TYPO_MAP[value];

  const digitMatch = value.match(/^(\d+)(st|nd|rd|th)?$/);
  if (digitMatch) return parseInt(digitMatch[1], 10);

  return null;
}

function tryParseCombinedSemesterToken(value: string): number | null {
  if (!value.includes("/")) return null;
  const firstSegment = value.split("/")[0]?.trim() ?? "";
  return firstSegment ? tryParseSemesterToken(firstSegment) : null;
}

export function parseSemester(raw: string | number): number | null {
  if (typeof raw === "number") return raw;
  const trimmed = raw.trim().toLowerCase();

  // Check word/roman forms FIRST, on the untouched string. Several
  // ordinal words ("fourth", "fifth", "eighth") end in "th", and
  // "third" ends in "rd" — stripping ordinal suffixes before this
  // check would mangle them (e.g. "fifth" → "fif" → no match).
  const direct = tryParseSemesterToken(trimmed) ?? tryParseCombinedSemesterToken(trimmed);
  if (direct !== null) return direct;

  // Phrases like "First Semester", "1st Sem", "Semester II",
  // "First/Second Semester".
  const withoutSemesterSuffix = trimmed
    .replace(/\s*(semester|sem\.?)\s*$/i, "")
    .trim();
  const fromPrefix =
    tryParseSemesterToken(withoutSemesterSuffix) ?? tryParseCombinedSemesterToken(withoutSemesterSuffix);
  if (fromPrefix !== null) return fromPrefix;

  const firstWord = withoutSemesterSuffix.split(/\s+/)[0] ?? "";
  const fromFirstWord = tryParseSemesterToken(firstWord) ?? tryParseCombinedSemesterToken(firstWord);
  if (fromFirstWord !== null) return fromFirstWord;

  const semesterPrefixMatch = trimmed.match(/(?:semester|sem\.?)\s+([a-z0-9]+)/i);
  if (semesterPrefixMatch) {
    const fromAfterPrefix = tryParseSemesterToken(semesterPrefixMatch[1]);
    if (fromAfterPrefix !== null) return fromAfterPrefix;
  }

  return null;
}

export function clampVarchar(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return trimmed.slice(0, maxLength);
}

export function normalizeSubjectCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length >= 4 && c.length <= 16 ? c : null;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function extractFirstPageBase64(pdfBytes: Uint8Array): Promise<string> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const [firstPage] = await outDoc.copyPages(srcDoc, [0]);
  outDoc.addPage(firstPage);
  const outBytes = await outDoc.save();
  return uint8ArrayToBase64(outBytes);
}

export interface ExtractedMetadata {
  subject_name: string;
  semester: string | number;
  year: number;
  session: string; // raw token, e.g. "June/July 2023" or "Jan"
  subject_code?: string | null; // as printed, e.g. "17CS71" or "1BCS12" — used only for scheme inference
  exam_variant?: string | null; // raw token, e.g. "Make-up Exam", "Supplementary", "Summer Semester" — null/absent means a regular exam
}

export const METADATA_PROMPT = `You are extracting exam header metadata from a VTU (Visvesvaraya Technological University) question paper PDF.

Look ONLY at the first page header block (near the top, around "CBCS SCHEME", USN boxes, subject code, and the exam title line).

Ignore watermarks (e.g. vturesource.com), promotional banners (e.g. "DOWNLOAD THIS FREE AT..."), "Save trees" / "Go green" text, and left-margin malpractice notes.

Typical VTU header examples:
- "Seventh Semester B.E. Degree Examination, Jan./Feb. 2021"
- "Fourth Semester B.E. Degree Examination, Dec.2025/Jan.2026"
- "Web Technology and Its Applications"
- Subject code like "17CS71"
- Some papers carry a separate stamp/label near the header — "MAKE-UP EXAM", "MAKEUP EXAMINATION", "SUPPLEMENTARY EXAMINATION", "REVALUATION" — marking it as a re-sit exam rather than the regular one.
- Some papers instead mark this directly in the scheme line itself, e.g. "CBCS SCHEME - Summer Semester" instead of plain "CBCS SCHEME" — read that line carefully, not just the exam title line below it.

Return ONLY a JSON object, no markdown fences, no preamble:

{
  "subject_name": "<subject title exactly as printed, e.g. 'Web Technology and Its Applications'>",
  "semester": "<semester as printed, e.g. 'Seventh' or 'VII' or '7th'>",
  "year": <4-digit exam year as an integer, e.g. 2021 — see year rule below for Dec/Jan headers>,
  "session": "<exam month(s) EXACTLY as printed, including any year attached to each month, e.g. 'Jan./Feb.' or 'June/July' or 'Dec./Jan.' or 'Dec.2025/Jan.2026'>",
  "subject_code": "<subject code exactly as printed near the subject name or USN box, e.g. '17CS71', '1BCS12', 'BCS405A' — the code, not the subject name>",
  "exam_variant": "<a stamp/label like 'Make-up Exam', 'Supplementary Examination', 'Revaluation', or 'Summer Semester' if one is printed anywhere on the page (including as part of the scheme line, e.g. 'CBCS SCHEME - Summer Semester'); otherwise null for a normal/regular exam — do not guess, only report what's actually printed>"
}

Rules:
- Read values from the printed header; do not invent them.
- "Seventh Semester B.E. Degree Examination, Jan./Feb. 2021" means semester="Seventh", session="Jan./Feb.", year=2021.
- Dec/Jan sessions often straddle two calendar years and some headers print a year per month (e.g. "Dec.2025/Jan.2026" — an exam held across Dec 2025 and Jan 2026, NOT "Dec 2026"). When you see this, copy BOTH years into "session" exactly as printed (do not drop or merge them), and set "year" to the year attached to the FIRST month (2025 in that example).
- If only a single shared year is printed for a Dec/Jan (or any dual-month) session, use that same year for both — "session" won't have two years to copy.
- A make-up/supplementary/revaluation/summer-semester exam for the same subject can legitimately print the EXACT same month/year as its regular counterpart — that's expected and fine, "exam_variant" is what tells them apart, so read it carefully whenever a paper looks like it might be a re-sit, and always check the scheme line itself, not just the exam title line.
- If a field is truly unreadable, use null for that field only. subject_code is optional — use null if it's not printed or not legible, but check carefully since it's the key signal for which curriculum scheme this paper belongs to (old VTU codes start with 2 digits like "17"/"14"; 2022-scheme codes start with "B"; 2025-scheme codes start with "1B").`;

export async function extractMetadataWithGemini(pdfBase64: string, attempt = 1): Promise<ExtractedMetadata> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: METADATA_PROMPT },
          { inline_data: { mime_type: "application/pdf", data: pdfBase64 } },
        ],
      }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0,
        // Thinking tokens share maxOutputTokens on Gemini 2.5+/3.x. A small
        // cap caused truncated JSON (missing closing `}`). Omit thinkingConfig
        // and keep a generous budget — same approach as parse-question-paper.
        maxOutputTokens: 4096,
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini API error (${resp.status}): ${errText}`);
  }

  const result = await resp.json();
  const candidate = result?.candidates?.[0];
  const finishReason = candidate?.finishReason;

  // Same retry pattern as parse-question-paper: RECITATION can be
  // transient, especially on short header text — retry once.
  if ((finishReason === "RECITATION" || finishReason === "MAX_TOKENS") && attempt < 3) {
    log(`Gemini ${finishReason} on metadata extraction, retrying (attempt ${attempt + 1})`);
    await new Promise((r) => setTimeout(r, 500 * attempt));
    return extractMetadataWithGemini(pdfBase64, attempt + 1);
  }

  const text = candidate?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error(`Gemini returned no extractable text (finishReason=${finishReason})`);
  }

  let parsed: ExtractedMetadata;
  try {
    parsed = parseGeminiJsonObject<ExtractedMetadata>(text);
  } catch (err) {
    const fallback = parseMetadataFallback(text);
    if (fallback) {
      log(`WARNING: metadata JSON parse failed — recovered fields via fallback (${(err as Error).message})`);
      parsed = fallback;
    } else {
      throw new Error(
        `Gemini metadata response was not valid JSON (finishReason=${finishReason}): ${text.slice(0, 500)}`
      );
    }
  }

  if (!parsed.subject_name || !parsed.year || !parsed.session) {
    throw new Error(
      `Gemini could not extract required metadata from page 1 ` +
      `(got: ${JSON.stringify(parsed)}). The PDF may be scanned/low-quality, ` +
      `or the header format is unrecognized.`
    );
  }

  return parsed;
}

export async function extractMetadataFromPdf(pdfBytes: Uint8Array): Promise<ExtractedMetadata> {
  const b64 = uint8ArrayToBase64(pdfBytes);
  try {
    return await extractMetadataWithGemini(b64);
  } catch (err) {
    log(`Original PDF read failed (${(err as Error).message}); trying first-page copy`);
    const first = await extractFirstPageBase64(pdfBytes);
    return await extractMetadataWithGemini(first);
  }
}
