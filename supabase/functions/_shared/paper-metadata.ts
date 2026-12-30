// Shared paper-header metadata helpers (copied verbatim from
// handle-paper-upload/index.ts so admin-import-papers reads papers identically.
// If you change one, change the other.
// deno-lint-ignore-file no-explicit-any
import { PDFDocument } from "npm:pdf-lib";
import { thinkingConfigFor } from "./ai-settings.ts";
// Semester and subject-code parsing live in one canonical module so the upload
// function and this shared metadata parser can never drift apart.
import {
  normalizeSubjectCode,
  parseSemesterNumber as parseSemester,
} from "./vtu-normalize.ts";
export { normalizeSubjectCode, parseSemester };

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
let GEMINI_MODEL = Deno.env.get("GEMINI_METADATA_MODEL") ?? "gemini-4-hydrogen";
let GEMINI_MODELS: string[] = [GEMINI_MODEL];
export function setPaperMetadataModel(models: string | string[]): void {
  const list = (Array.isArray(models) ? models : [models]).filter(Boolean);
  if (list.length) {
    GEMINI_MODELS = list;
    GEMINI_MODEL = list[0];
  }
}
function modelForAttempt(attempt: number): string {
  return GEMINI_MODELS[Math.min(Math.max(attempt - 1, 0), GEMINI_MODELS.length - 1)] ?? GEMINI_MODEL;
}
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;
const TOTAL_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 3;

function httpError(status: number, message: string): Error {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function safeLogMessage(message: string): string {
  return message.replace(/((?:api[_-]?key|key|token|authorization)\s*[=:]\s*)[^\s&,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").slice(0, 300);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function log(msg: string) {
  console.log(`[paper-metadata] ${new Date().toISOString()} - ${safeLogMessage(msg)}`);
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
      throw new Error("No JSON object found in Gemini metadata response");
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
          try {
            return JSON.parse(cleaned.slice(start, i + 1)) as T;
          } catch {
            break; // Use the existing fragment-repair fallback below.
          }
        }
      }
    }

    const repaired = tryParseJsonObjectFragment(cleaned.slice(start));
    if (repaired) return repaired as T;

    throw new Error("Gemini metadata response was not valid JSON");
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

export function clampVarchar(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return trimmed.slice(0, maxLength);
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x7f80; // multiple of 3 so each btoa chunk has no padding
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function extractFirstPageBase64(pdfBytes: Uint8Array): Promise<string> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  if (srcDoc.getPageCount() === 0) throw httpError(400, "PDF contains no pages");
  const outDoc = await PDFDocument.create();
  const [firstPage] = await outDoc.copyPages(srcDoc, [0]);
  outDoc.addPage(firstPage);
  const outBytes = await outDoc.save();
  return uint8ArrayToBase64(outBytes);
}

export interface ExtractedMetadata {
  subject_name: string;
  semester: string | number | null;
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

async function readResponseText(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    throw httpError(502, "Gemini metadata response exceeded the size limit");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw httpError(502, "Gemini metadata response exceeded the size limit");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

function validateMetadata(value: unknown): ExtractedMetadata {
  if (!isObjectRecord(value) || typeof value.subject_name !== "string" ||
      !value.subject_name.trim() || value.subject_name.length > 500 ||
      typeof value.session !== "string" || !value.session.trim() || value.session.length > 200 ||
      !Number.isInteger(value.year) || (value.year as number) < 1 || (value.year as number) > 9999 ||
      (value.semester != null && !((typeof value.semester === "string" && value.semester.length <= 100) ||
        (Number.isInteger(value.semester) && (value.semester as number) >= 1 && (value.semester as number) <= 8))) ||
      (value.subject_code != null && (typeof value.subject_code !== "string" || value.subject_code.length > 100)) ||
      (value.exam_variant != null && (typeof value.exam_variant !== "string" || value.exam_variant.length > 100))) {
    throw httpError(502, "Gemini returned invalid or incomplete metadata; the PDF header may be unreadable");
  }
  return {
    subject_name: value.subject_name,
    semester: value.semester == null ? null : value.semester as string | number,
    year: value.year as number,
    session: value.session,
    subject_code: value.subject_code as string | null | undefined,
    exam_variant: value.exam_variant as string | null | undefined,
  };
}

async function retryDelay(attempt: number, deadline: number, retryAfter?: string | null): Promise<void> {
  const seconds = Number(retryAfter);
  const requested = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  const backoff = Math.min(2000, 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
  const delay = Math.max(requested, backoff);
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw httpError(503, "Gemini metadata extraction timed out; try again later");
  await new Promise<void>((resolve) => setTimeout(resolve, Math.min(delay, remaining)));
  if (Date.now() >= deadline) throw httpError(503, "Gemini metadata extraction timed out; try again later");
}

async function extractMetadataAttempt(pdfBase64: string, attempt: number, deadline: number): Promise<ExtractedMetadata> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw httpError(503, "Gemini metadata extraction timed out; try again later");
  if (!GEMINI_API_KEY) throw httpError(500, "Metadata extraction service is not configured");
  GEMINI_MODEL = modelForAttempt(attempt);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: METADATA_PROMPT },
          { inline_data: { mime_type: "application/pdf", data: pdfBase64 } },
        ] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
          // Gemini 4 defaults to high thinking, which is slow and billed as
          // output; header reading is a simple visual read, so "low" is plenty.
          ...thinkingConfigFor(GEMINI_MODEL, "low"),
          maxOutputTokens: 4096,
        },
      }),
      signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining)),
    });
  } catch {
    if (attempt < MAX_ATTEMPTS) {
      await retryDelay(attempt, deadline);
      return extractMetadataAttempt(pdfBase64, attempt + 1, deadline);
    }
    throw httpError(503, "Gemini metadata service is unavailable; try again later");
  }

  let text: string;
  try {
    text = await readResponseText(resp);
  } catch (err) {
    if ((err as any)?.status) throw err;
    if (attempt < MAX_ATTEMPTS) {
      await retryDelay(attempt, deadline);
      return extractMetadataAttempt(pdfBase64, attempt + 1, deadline);
    }
    throw httpError(503, "Gemini metadata response was interrupted; try again later");
  }
  if (!resp.ok) {
    const retryable = resp.status === 429 || [500, 502, 503, 504].includes(resp.status);
    log(`Gemini metadata API failed (${resp.status})`);
    if (retryable && attempt < MAX_ATTEMPTS) {
      await retryDelay(attempt, deadline, resp.headers.get("retry-after"));
      return extractMetadataAttempt(pdfBase64, attempt + 1, deadline);
    }
    throw httpError(resp.status === 429 ? 429 : retryable ? 503 : 502, "Gemini metadata service could not read this PDF; try again later");
  }

  let result: unknown;
  try { result = JSON.parse(text); } catch { throw httpError(502, "Gemini returned an invalid metadata response"); }
  const candidates = isObjectRecord(result) ? result.candidates : null;
  const candidate = Array.isArray(candidates) && isObjectRecord(candidates[0]) ? candidates[0] : null;
  const finishReason = typeof candidate?.finishReason === "string" && /^(?:STOP|MAX_TOKENS|RECITATION|SAFETY|OTHER)$/.test(candidate.finishReason) ? candidate.finishReason : "OTHER";

  // Same retry pattern as parse-question-paper: RECITATION can be
  // transient, especially on short header text. All retries are bounded.
  if ((finishReason === "RECITATION" || finishReason === "MAX_TOKENS") && attempt < MAX_ATTEMPTS) {
    log(`Gemini ${finishReason} on metadata extraction, retrying (attempt ${attempt + 1})`);
    await retryDelay(attempt, deadline);
    return extractMetadataAttempt(pdfBase64, attempt + 1, deadline);
  }

  const content = isObjectRecord(candidate?.content) ? candidate.content : null;
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  const firstPart = isObjectRecord(parts[0]) ? parts[0] : null;
  const output = typeof firstPart?.text === "string" ? firstPart.text : null;
  if (!output) {
    throw httpError(502, `Gemini returned no metadata text (finishReason=${finishReason ?? "unknown"})`);
  }

  let parsed: unknown;
  try {
    parsed = parseGeminiJsonObject(output);
    return validateMetadata(parsed);
  } catch {
    parsed = parseMetadataFallback(output);
    if (!parsed) throw httpError(502, "Gemini returned invalid metadata JSON; the PDF header may be unreadable");
    log("WARNING: metadata JSON parse failed — recovered fields via fallback");
  }

  return validateMetadata(parsed);
}

export async function extractMetadataWithGemini(pdfBase64: string, attempt = 1): Promise<ExtractedMetadata> {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > MAX_ATTEMPTS) {
    throw httpError(400, "Invalid metadata extraction retry attempt");
  }
  return extractMetadataAttempt(pdfBase64, attempt, Date.now() + TOTAL_TIMEOUT_MS);
}

export async function extractMetadataFromPdf(pdfBytes: Uint8Array): Promise<ExtractedMetadata> {
  if (!(pdfBytes instanceof Uint8Array) || pdfBytes.length < 5 || pdfBytes.length > MAX_PDF_BYTES ||
      !new TextDecoder().decode(pdfBytes.subarray(0, 1024)).includes("%PDF-")) {
    throw httpError(400, "Only non-empty PDF files with a PDF header and size at most 50 MB are accepted");
  }
  const deadline = Date.now() + TOTAL_TIMEOUT_MS * 2;
  const b64 = uint8ArrayToBase64(pdfBytes);
  try {
    return await extractMetadataAttempt(b64, 1, deadline);
  } catch (err) {
    const status = (err as any)?.status;
    if ([429, 500, 503].includes(status)) throw err;
    log(`Original PDF read failed (${(err as Error).message}); trying first-page copy`);
    if (deadline <= Date.now()) throw httpError(503, "PDF metadata extraction timed out; try again later");
    try {
      const first = await extractFirstPageBase64(pdfBytes);
      return await extractMetadataAttempt(first, 1, deadline);
    } catch (fallbackErr) {
      if ((fallbackErr as any)?.status) throw fallbackErr;
      log(`First-page metadata read failed: ${(fallbackErr as Error).message}`);
      throw httpError(502, "Could not extract metadata from this PDF; the header or file may be unreadable");
    }
  }
}
