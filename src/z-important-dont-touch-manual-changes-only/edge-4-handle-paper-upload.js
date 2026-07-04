// ============================================================
// Supabase Edge Function: handle-paper-upload
// Path: supabase/functions/handle-paper-upload/index.ts
//
// Triggered automatically by a Storage webhook whenever a new
// file lands in the "question-papers" bucket.
//
// ── STORAGE CONVENTION ───────────────────────────────────────
// Subject is declared explicitly via folder structure — no OCR
// guessing, no fuzzy matching for subject resolution. Only
// year/session/semester come from the PDF content itself (via
// Gemini), since folders can't reasonably encode those.
//
//   <university_short_name>/<program_code>/<branch_code>/<subject_code>/<anything>.pdf
//
//   examples:
//     VTU/BE/CSE/CN/scan1.pdf         → canonical_name "BE-CN"
//     VTU/BE/CSE/WT/2023-aug-batch/x.pdf → canonical_name "BE-WT"
//       (extra subfolders after subject_code are fine — only the
//        first 4 segments are meaningful)
//
// subject_code is matched EXACTLY against canonical_name =
// "<program_code>-<subject_code>" — this is the same convention
// as your bootstrap script's "BE-WT" style names. The filename
// itself can be anything.
//
// Flow:
//   1. Parse storage path → university_short_name, program_code,
//      branch_code, subject_code (first 4 path segments)
//   2. Resolve university → program → branch chain → branch_id
//   3. Download the PDF bytes from storage
//   4. Extract just page 1 (via pdf-lib) to keep Gemini cost/
//      latency down — VTU papers put subject name, semester, and
//      exam month/year in the page-1 header block
//   5. Call Gemini with a JSON-only prompt to extract
//      { subject_name, semester, year, session }
//   6. Resolve subject_id: EXACT lookup on canonical_name =
//      "<program_code>-<subject_code>", scoped to branch_id.
//      The Gemini-extracted subject_name is used only as a
//      non-blocking sanity check against this (see below) —
//      it never drives resolution.
//   7. Resolve subject_alias_id: subject_id + resolved scheme_id
//      + semester, with graceful fallback (see pickBestAlias)
//   8. Insert question_paper row (status: pending)
//   9. Invoke parse-question-paper with the new paper_id
//
// ── WHY FOLDER-DECLARED SUBJECT INSTEAD OF OCR MATCHING ───────
// An explicit folder path is a deliberate human action and a much
// more reliable signal than fuzzy-matching OCR'd text against a
// subject list — no ambiguity, no near-duplicate subjects created
// from slightly different OCR readings of the same subject name.
//
// ── KNOWN EDGE CASES (read before wiring this up) ────────────
// - Dual-month sessions: VTU headers often read "June/July 2023"
//   or "Dec./Jan. 2022-23". SESSION_MAP below only knows single
//   months — parseSessionToken() takes the FIRST month mentioned.
//   Adjust if your convention should prefer the second month.
// - Subject name MISMATCH check: if the OCR'd subject_name doesn't
//   reasonably match the folder-declared subject's full_name, this
//   logs a WARNING (in bootstrap_actions) but does NOT block
//   processing — the folder path stays authoritative. Treat
//   mismatch warnings as "go double-check this upload."
// - Semester mismatches: if the extracted semester doesn't match
//   any subject_alias for the resolved subject, we fall back to
//   the best available alias (preferring the resolved scheme_id,
//   then semester, then the branch's active scheme) and log a
//   warning rather than failing outright, since OCR/Gemini
//   semester misreads are more common than subject misreads.
//
// ── AUTO-BOOTSTRAPPING MISSING METADATA (opt-in) ──────────────
// Set env var AUTO_BOOTSTRAP_MISSING_METADATA=true to let this
// function create missing university/program/branch/scheme/
// subject/subject_alias/subject_pricing rows on the fly instead
// of throwing, mirroring your manual bootstrap SQL script. This
// trades your "fail loud, never guess" default for convenience —
// read the risk notes on each ensure*() function below before
// enabling it in production. Every auto-created row is logged
// AND returned in the response under `bootstrap_actions`, so you
// can audit what got created after the fact.
//
// Risk summary (safest → riskiest):
//   university/program/branch — SAFE. Derived from the storage
//     path, not OCR. If the short code isn't in the *_DEFAULTS
//     maps below, the code itself is used as a placeholder name.
//   subject/subject_alias — SAFE. canonical_name is now taken
//     directly from the folder path ("<program_code>-<subject_code>"),
//     not guessed from OCR. Only the display full_name comes from
//     Gemini (or falls back to the subject_code if extraction
//     failed) — low-stakes since it's just a label.
//   scheme — RISKY. The curriculum "scheme year" (e.g. "2022
//     Scheme") is NOT reliably inferable from one exam paper's
//     header. An auto-created scheme uses the current calendar
//     year as a placeholder and is clearly flagged for manual
//     rename — do not trust it blindly.
// ============================================================

import { createClient } from "npm:@supabase/supabase-js";
import { PDFDocument } from "npm:pdf-lib";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
// gemini-2.0-flash was shut down by Google on June 1, 2026 — this MUST
// be updated, not just recommended. gemini-3.5-flash is the current
// GA/stable model (released May 19, 2026). Match whichever model your
// parse-question-paper function uses, so behavior/cost stays consistent
// across both functions.
const GEMINI_MODEL = Deno.env.get("GEMINI_METADATA_MODEL") ?? "gemini-3.5-flash";

// Opt-in auto-bootstrap toggle — see risk notes above.
const AUTO_BOOTSTRAP = Deno.env.get("AUTO_BOOTSTRAP_MISSING_METADATA") === "true";

// Default price applied to auto-created subjects (₹, matching your
// stated ₹99/subject model). Override via env var if needed.
const DEFAULT_SUBJECT_PRICE = Deno.env.get("DEFAULT_SUBJECT_PRICE") ?? "99.00";

// ------------------------------------------------------------
// Known short-code → full-name mappings, used only when
// AUTO_BOOTSTRAP creates a university/program/branch that
// doesn't exist yet. Extend these as you add more universities/
// programs/branches. Unknown codes fall back to using the code
// itself as the name (clearly logged as a guess).
// ------------------------------------------------------------
const UNIVERSITY_DEFAULTS: Record<string, { name: string; state?: string; country?: string }> = {
  VTU: { name: "Visvesvaraya Technological University", state: "Karnataka", country: "India" },
};

const PROGRAM_DEFAULTS: Record<string, { name: string; duration_years: number; level: string }> = {
  BE: { name: "Bachelor of Engineering", duration_years: 4, level: "UG" },
};

const BRANCH_DEFAULTS: Record<string, { name: string }> = {
  CSE: { name: "Computer Science & Engineering" },
  ISE: { name: "Information Science & Engineering" },
  ECE: { name: "Electronics & Communication Engineering" },
  EEE: { name: "Electrical & Electronics Engineering" },
  MECH: { name: "Mechanical Engineering" },
  CIVIL: { name: "Civil Engineering" },
};

function log(msg: string) {
  console.log(`[handle-upload] ${new Date().toISOString()} — ${msg}`);
}

// ------------------------------------------------------------
// Session token normalization (same 3-letter codes as before)
// ------------------------------------------------------------
const SESSION_MAP: Record<string, string> = {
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

// Handles inputs like "June/July", "Dec-Jan", "December", "jun"
function parseSessionToken(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  // split on common separators used for dual-month headers
  const firstToken = cleaned.split(/[\/\-\s]+/)[0].replace(/[^a-z]/g, "");
  return SESSION_MAP[firstToken] ?? null;
}

// ------------------------------------------------------------
// Semester normalization: "V", "5th", "Fifth", "5" → 5
// ------------------------------------------------------------
const ROMAN_MAP: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8,
};
const WORD_MAP: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  sixth: 6, seventh: 7, eighth: 8,
};

function parseSemester(raw: string | number): number | null {
  if (typeof raw === "number") return raw;
  const trimmed = raw.trim().toLowerCase();

  // Check word/roman forms FIRST, on the untouched string. Several
  // ordinal words ("fourth", "fifth", "eighth") end in "th", and
  // "third" ends in "rd" — stripping ordinal suffixes before this
  // check would mangle them (e.g. "fifth" → "fif" → no match).
  if (WORD_MAP[trimmed] !== undefined) return WORD_MAP[trimmed];
  if (ROMAN_MAP[trimmed] !== undefined) return ROMAN_MAP[trimmed];

  // Only strip an ordinal suffix when it's actually attached to
  // digits (e.g. "5th", "3rd") — never from a bare word.
  const digitMatch = trimmed.match(/^(\d+)(st|nd|rd|th)?$/);
  if (digitMatch) return parseInt(digitMatch[1], 10);

  return null;
}

// ------------------------------------------------------------
// Storage path parsing:
//   <university>/<program>/<branch>/<subject_code>/<filename>.pdf
//
// subject_code is the part AFTER the program prefix in your
// canonical_name convention — e.g. folder "CN" under VTU/BE/CSE
// resolves to canonical_name "BE-CN". This makes subject
// resolution an exact lookup instead of fuzzy OCR matching.
// ------------------------------------------------------------
function parseStoragePath(fullPath: string): {
  university_short_name: string;
  program_code: string;
  branch_code: string;
  subject_code: string;
  fileName: string;
} | null {
  const segments = fullPath.split("/").filter(Boolean);
  if (segments.length < 5) return null; // university/program/branch/subject/filename minimum

  const [universitySeg, programSeg, branchSeg, subjectSeg] = segments;
  const fileName = segments[segments.length - 1];

  if (!fileName.toLowerCase().endsWith(".pdf")) return null;

  return {
    university_short_name: universitySeg.toUpperCase(),
    program_code: programSeg.toUpperCase(),
    branch_code: branchSeg.toUpperCase(),
    subject_code: subjectSeg.toUpperCase(),
    fileName,
  };
}

// ------------------------------------------------------------
// Normalize free text for fuzzy comparison
// (lowercase, strip punctuation/extra whitespace)
// ------------------------------------------------------------
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ============================================================
// Branch resolution: university → program → branch
// With AUTO_BOOTSTRAP on, missing rows are created using
// *_DEFAULTS above (or the raw code as a placeholder name).
// ============================================================
async function ensureBranch(
  supabase: any,
  universityShortName: string,
  programCode: string,
  branchCode: string
) {
  const actions: string[] = [];

  // ── University ──
  let { data: university, error: uniErr } = await supabase
    .from("university")
    .select("id")
    .eq("short_name", universityShortName)
    .maybeSingle();
  if (uniErr) throw new Error(`University lookup failed: ${uniErr.message}`);

  if (!university) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No university found with short_name='${universityShortName}'. ` +
        `Check the top-level storage folder name, or seed this university first ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = UNIVERSITY_DEFAULTS[universityShortName];
    const name = defaults?.name ?? universityShortName;
    const { data: created, error } = await supabase
      .from("university")
      .insert({
        name,
        short_name: universityShortName,
        state: defaults?.state ?? null,
        country: defaults?.country ?? null,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create university failed: ${error.message}`);
    university = created;
    const note = `Auto-created university '${universityShortName}' (name="${name}"${defaults ? "" : " — GUESSED from folder code, please verify"})`;
    log(note);
    actions.push(note);
  }

  // ── Program ──
  let { data: program, error: progErr } = await supabase
    .from("program")
    .select("id")
    .eq("university_id", university.id)
    .eq("code", programCode)
    .maybeSingle();
  if (progErr) throw new Error(`Program lookup failed: ${progErr.message}`);

  if (!program) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No program found with code='${programCode}' under university ` +
        `'${universityShortName}'. Check the 2nd-level storage folder name ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = PROGRAM_DEFAULTS[programCode];
    const name = defaults?.name ?? programCode;
    const { data: created, error } = await supabase
      .from("program")
      .insert({
        university_id: university.id,
        name,
        code: programCode,
        duration_years: defaults?.duration_years ?? 4,
        level: defaults?.level ?? "UG",
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create program failed: ${error.message}`);
    program = created;
    const note = `Auto-created program '${programCode}' under '${universityShortName}' (name="${name}"${defaults ? "" : " — GUESSED, please verify"})`;
    log(note);
    actions.push(note);
  }

  // ── Branch ──
  let { data: branch, error: branchErr } = await supabase
    .from("branch")
    .select("id")
    .eq("program_id", program.id)
    .eq("code", branchCode)
    .maybeSingle();
  if (branchErr) throw new Error(`Branch lookup failed: ${branchErr.message}`);

  if (!branch) {
    if (!AUTO_BOOTSTRAP) {
      throw new Error(
        `No branch found with code='${branchCode}' under program ` +
        `'${programCode}'. Check the 3rd-level storage folder name ` +
        `(or set AUTO_BOOTSTRAP_MISSING_METADATA=true).`
      );
    }
    const defaults = BRANCH_DEFAULTS[branchCode];
    const name = defaults?.name ?? branchCode;
    const { data: created, error } = await supabase
      .from("branch")
      .insert({
        program_id: program.id,
        name,
        code: branchCode,
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Auto-create branch failed: ${error.message}`);
    branch = created;
    const note = `Auto-created branch '${branchCode}' under '${programCode}' (name="${name}"${defaults ? "" : " — GUESSED, please verify"})`;
    log(note);
    actions.push(note);
  }

  return {
    universityId: university.id,
    programId: program.id,
    branchId: branch.id,
    actions,
  };
}

// ============================================================
// Active scheme resolution (year_end IS NULL = "current" scheme
// for this university/program). RISKY when auto-created — see
// header notes. Only touches the university/program level, since
// your schema scopes scheme there, not per-branch.
// ============================================================
async function ensureActiveScheme(supabase: any, universityId: string, programId: string) {
  const actions: string[] = [];

  const { data: scheme, error } = await supabase
    .from("scheme")
    .select("id, name")
    .eq("university_id", universityId)
    .eq("program_id", programId)
    .is("year_end", null)
    .maybeSingle();
  if (error) throw new Error(`Scheme lookup failed: ${error.message}`);

  if (scheme) return { schemeId: scheme.id, schemeName: scheme.name, actions };

  if (!AUTO_BOOTSTRAP) {
    throw new Error(
      `No active scheme (year_end IS NULL) found for this university/program. ` +
      `Seed a scheme first, or set AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  }

  // We deliberately do NOT try to guess the real curriculum scheme
  // year from the exam paper — an exam year is not the same thing
  // as a curriculum revision year, and getting this wrong silently
  // would misfile every paper under it. Use current year as an
  // obvious placeholder and flag loudly for manual correction.
  const placeholderYear = new Date().getFullYear();
  const name = `${placeholderYear} Scheme (AUTO-CREATED — verify/rename)`;
  const { data: created, error: createErr } = await supabase
    .from("scheme")
    .insert({
      university_id: universityId,
      program_id: programId,
      name,
      year_start: placeholderYear,
      year_end: null,
      is_active: true,
    })
    .select("id, name")
    .single();
  if (createErr) throw new Error(`Auto-create scheme failed: ${createErr.message}`);

  const note =
    `Auto-created scheme "${name}" — WARNING: the real curriculum scheme year ` +
    `cannot be reliably inferred from a single exam paper's header. Verify/rename ` +
    `this scheme row manually before relying on it.`;
  log(note);
  actions.push(note);

  return { schemeId: created.id, schemeName: created.name, actions };
}

// ============================================================
// Subject resolution: EXACT lookup by canonical_name, derived
// deterministically from the folder path (program_code + folder
// subject_code) — no fuzzy OCR matching, no guessed acronyms.
// With AUTO_BOOTSTRAP on, creates the subject if it's genuinely
// new; full_name comes from the Gemini-extracted page-1 text
// (or falls back to the raw subject_code if extraction failed),
// but canonical_name is always exactly "<program_code>-<subject_code>".
// ============================================================
async function ensureSubjectByCode(
  supabase: any,
  universityId: string,
  programId: string,
  branchId: string,
  programCode: string,
  subjectCode: string,
  extractedFullName: string | null
) {
  const actions: string[] = [];
  const canonicalName = `${programCode}-${subjectCode}`;

  const { data: existing, error } = await supabase
    .from("subject")
    .select(`
      id, canonical_name, full_name,
      subject_alias ( id, full_name, semester, scheme_id, scheme ( id, name, year_end ) )
    `)
    .eq("branch_id", branchId)
    .eq("canonical_name", canonicalName)
    .maybeSingle();

  if (error) throw new Error(`Subject lookup failed: ${error.message}`);

  if (existing) {
    return { subject: existing, actions };
  }

  if (!AUTO_BOOTSTRAP) {
    throw new Error(
      `No subject with canonical_name='${canonicalName}' under branch_id=${branchId}. ` +
      `Check the folder's subject-code segment, seed this subject, or set ` +
      `AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  }

  const fullName = extractedFullName?.trim() || subjectCode;
  const { data: created, error: createErr } = await supabase
    .from("subject")
    .insert({
      university_id: universityId,
      program_id: programId,
      branch_id: branchId,
      canonical_name: canonicalName,
      full_name: fullName,
      is_active: true,
    })
    .select("id, canonical_name, full_name")
    .single();
  if (createErr) throw new Error(`Auto-create subject failed: ${createErr.message}`);

  const note =
    `Auto-created subject canonical_name="${canonicalName}" with full_name="${fullName}"` +
    (extractedFullName ? "" : " (Gemini extraction had no subject name — used folder code as a placeholder, please rename)") +
    `.`;
  log(note);
  actions.push(note);

  return { subject: { ...created, subject_alias: [] }, actions };
}

// Sanity-check only — does NOT block processing. The folder path
// is an explicit human action and stays authoritative; a mismatch
// here just means "double check this upload landed in the right
// folder," surfaced via logs + the response, not a hard failure.
function checkSubjectNameMismatch(subjectFullName: string, extractedName: string | null): string | null {
  if (!extractedName) return null;
  const a = normalize(subjectFullName);
  const b = normalize(extractedName);
  if (a === b || a.includes(b) || b.includes(a)) return null;
  return (
    `Extracted subject name "${extractedName}" does not closely match the folder-declared ` +
    `subject "${subjectFullName}". This paper may be misfiled — please double-check the folder path.`
  );
}

// ============================================================
// Subject_alias resolution: prefer an alias matching BOTH the
// resolved scheme_id and semester; fall back progressively
// (scheme only → semester only → branch's active scheme → most
// recent), logging a warning whenever the fallback isn't exact.
// With AUTO_BOOTSTRAP on, creates a new alias if nothing fits.
// ============================================================
function pickBestAlias(aliases: any[], schemeId: string, semester: number | null) {
  if (semester !== null) {
    const exact = aliases.find(
      (a) => (a.scheme_id === schemeId || a.scheme?.id === schemeId) && a.semester === semester
    );
    if (exact) return exact;
  }
  const schemeMatch = aliases.find((a) => a.scheme_id === schemeId || a.scheme?.id === schemeId);
  if (schemeMatch) return schemeMatch;

  if (semester !== null) {
    const semMatch = aliases.find((a) => a.semester === semester);
    if (semMatch) return semMatch;
  }

  const activeScheme = aliases.find((a) => a.scheme?.year_end === null);
  if (activeScheme) return activeScheme;

  return aliases[aliases.length - 1];
}

async function ensureSubjectAlias(
  supabase: any,
  subject: any,
  schemeId: string,
  semester: number | null,
  extractedFullName: string
) {
  const actions: string[] = [];
  const aliases = subject.subject_alias ?? [];

  const best = pickBestAlias(aliases, schemeId, semester);
  if (best) {
    const isExact = (best.scheme_id === schemeId || best.scheme?.id === schemeId) && best.semester === semester;
    if (!isExact) {
      log(
        `WARNING: using subject_alias id=${best.id} for subject '${subject.full_name}' which ` +
        `doesn't exactly match resolved scheme_id=${schemeId}/semester=${semester}. ` +
        `Consider adding an exact subject_alias.`
      );
    }
    return { alias: best, actions };
  }

  if (!AUTO_BOOTSTRAP) {
    throw new Error(
      `Subject '${subject.full_name}' has no subject_alias for scheme_id=${schemeId}. ` +
      `Seed one, or set AUTO_BOOTSTRAP_MISSING_METADATA=true.`
    );
  }

  const { data: created, error } = await supabase
    .from("subject_alias")
    .insert({
      subject_id: subject.id,
      scheme_id: schemeId,
      full_name: extractedFullName,
      semester: semester ?? null,
    })
    .select("id, full_name, semester")
    .single();
  if (error) throw new Error(`Auto-create subject_alias failed: ${error.message}`);

  const note = `Auto-created subject_alias for "${subject.full_name}" (semester=${semester ?? "unknown"}, scheme_id=${schemeId})`;
  log(note);
  actions.push(note);

  return { alias: created, actions };
}

// ============================================================
// Pricing: best-effort only. Never blocks paper ingestion —
// pricing is about the paywall, not about whether a paper can be
// processed. Only touches the DB when AUTO_BOOTSTRAP is on.
// ============================================================
async function ensurePricing(supabase: any, subjectId: string): Promise<string[]> {
  if (!AUTO_BOOTSTRAP) return [];

  const { data: existing } = await supabase
    .from("subject_pricing")
    .select("id")
    .eq("subject_id", subjectId)
    .maybeSingle();
  if (existing) return [];

  const { error } = await supabase.from("subject_pricing").insert({
    subject_id: subjectId,
    base_amount: DEFAULT_SUBJECT_PRICE,
    discount_amount: 0.0,
    currency: "INR",
    is_active: true,
  });
  if (error) {
    log(`WARNING: auto-create subject_pricing failed (non-fatal): ${error.message}`);
    return [];
  }

  const note = `Auto-created subject_pricing for subject_id=${subjectId} at ₹${DEFAULT_SUBJECT_PRICE} (default)`;
  log(note);
  return [note];
}

// ============================================================
// PDF helpers
// ============================================================
async function downloadPdfBytes(supabase: any, bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error) throw new Error(`Failed to download PDF from storage: ${error.message}`);
  const arrayBuffer = await data.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

// Extracts just page 1 into a new mini-PDF to keep Gemini calls
// small/cheap — the header metadata we need lives on page 1.
async function extractFirstPageBase64(pdfBytes: Uint8Array): Promise<string> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const outDoc = await PDFDocument.create();
  const [firstPage] = await outDoc.copyPages(srcDoc, [0]);
  outDoc.addPage(firstPage);
  const outBytes = await outDoc.save();

  // base64-encode in chunks to avoid call stack issues on large buffers
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < outBytes.length; i += chunkSize) {
    binary += String.fromCharCode(...outBytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// ============================================================
// Gemini metadata extraction (page-1 only)
// ============================================================
interface ExtractedMetadata {
  subject_name: string;
  semester: string | number;
  year: number;
  session: string; // raw token, e.g. "June/July 2023" or "Jan"
}

const METADATA_PROMPT = `You are extracting exam header metadata from the first page of a
university question paper (VTU format). Return ONLY a JSON object, no markdown fences,
no preamble, with exactly these fields:

{
  "subject_name": "<the subject name exactly as printed, e.g. 'Web Technologies'>",
  "semester": "<the semester exactly as printed, e.g. 'V' or '5th' or 'Fifth'>",
  "year": <4-digit exam year as an integer, e.g. 2023>,
  "session": "<the exam month(s) exactly as printed, e.g. 'June/July' or 'Dec/Jan' or 'August'>"
}

If any field is genuinely not present on the page, use null for that field.
Do not guess or invent values that are not printed on the page.`;

async function extractMetadataWithGemini(pdfBase64: string, attempt = 1): Promise<ExtractedMetadata> {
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
        // gemini-3.5-flash defaults to "medium" thinking, which is
        // overkill (and more expensive) for a page-1 field-extraction
        // task. "low" keeps this fast/cheap — bump if you see accuracy
        // issues on messy/scanned headers.
        thinkingConfig: { thinkingLevel: "low" },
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
  if (finishReason === "RECITATION" && attempt < 3) {
    log(`Gemini RECITATION on metadata extraction, retrying (attempt ${attempt + 1})`);
    await new Promise((r) => setTimeout(r, 500 * attempt));
    return extractMetadataWithGemini(pdfBase64, attempt + 1);
  }

  const text = candidate?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error(`Gemini returned no extractable text (finishReason=${finishReason})`);
  }

  let parsed: ExtractedMetadata;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Gemini metadata response was not valid JSON: ${text}`);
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

// ============================================================
// Main handler
// ============================================================
Deno.serve(async (req) => {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    const body = await req.json();
    const record = body.record ?? body;
    const fullPath: string | undefined = record?.name;
    const bucket: string | undefined = record?.bucket_id;

    if (!fullPath) {
      return new Response(
        JSON.stringify({ skipped: true, reason: "No file path in webhook payload" }),
        { status: 200 }
      );
    }

    if (bucket && bucket !== "question-papers") {
      return new Response(
        JSON.stringify({ skipped: true, reason: `Ignoring upload to bucket '${bucket}'` }),
        { status: 200 }
      );
    }

    log(`New file detected: ${fullPath}`);
    const bootstrapActions: string[] = [];

    // ── STEP 1: Parse storage path ────────────────────────────
    const parsedPath = parseStoragePath(fullPath);
    if (!parsedPath) {
      throw new Error(
        `Storage path "${fullPath}" does not match expected pattern ` +
        `<university>/<program>/<branch>/<subject_code>/<filename>.pdf`
      );
    }
    const { university_short_name, program_code, branch_code, subject_code, fileName } = parsedPath;
    log(`Parsed path: university=${university_short_name} program=${program_code} branch=${branch_code} subject=${subject_code} file=${fileName}`);

    // ── STEP 2: Resolve (or auto-bootstrap) branch chain ──────
    const { universityId, programId, branchId, actions: branchActions } =
      await ensureBranch(supabase, university_short_name, program_code, branch_code);
    bootstrapActions.push(...branchActions);
    log(`Resolved branch_id=${branchId}`);

    // ── STEP 3: Download PDF ──────────────────────────────────
    const pdfBytes = await downloadPdfBytes(supabase, bucket ?? "question-papers", fullPath);
    log(`Downloaded PDF: ${pdfBytes.length} bytes`);

    // ── STEP 4: Extract page 1 for cheap Gemini metadata call ──
    const firstPageBase64 = await extractFirstPageBase64(pdfBytes);

    // ── STEP 5: Extract metadata via Gemini ───────────────────
    // subject_name is now used only as a sanity-check against the
    // folder-declared subject, not for primary resolution.
    const metadata = await extractMetadataWithGemini(firstPageBase64);
    log(`Gemini extracted: ${JSON.stringify(metadata)}`);

    const semester = parseSemester(metadata.semester);
    const session = parseSessionToken(metadata.session);
    const year = typeof metadata.year === "string" ? parseInt(metadata.year, 10) : metadata.year;

    if (semester === null) {
      throw new Error(
        `Could not normalize semester "${metadata.semester}" to a number. ` +
        `Check ROMAN_MAP/WORD_MAP cover this format, or that the PDF header is legible.`
      );
    }
    if (!session) {
      throw new Error(`Could not normalize session token "${metadata.session}" to a known month code.`);
    }
    if (!year || Number.isNaN(year)) {
      throw new Error(`Could not parse a valid year from "${metadata.year}".`);
    }

    // ── STEP 6: Resolve (or auto-bootstrap) active scheme ─────
    const { schemeId, actions: schemeActions } = await ensureActiveScheme(supabase, universityId, programId);
    bootstrapActions.push(...schemeActions);

    // ── STEP 7: Resolve (or auto-bootstrap) subject — EXACT ───
    // lookup by canonical_name = "<program_code>-<subject_code>",
    // derived from the folder path, not from OCR.
    const { subject, actions: subjectActions } = await ensureSubjectByCode(
      supabase, universityId, programId, branchId, program_code, subject_code, metadata.subject_name ?? null
    );
    bootstrapActions.push(...subjectActions);
    log(`Resolved subject_id=${subject.id} (${subject.canonical_name} / ${subject.full_name})`);

    // Non-blocking sanity check: does the OCR'd subject name
    // roughly agree with the folder-declared subject?
    const mismatchWarning = checkSubjectNameMismatch(subject.full_name, metadata.subject_name ?? null);
    if (mismatchWarning) {
      log(`WARNING: ${mismatchWarning}`);
      bootstrapActions.push(`WARNING: ${mismatchWarning}`);
    }

    // ── STEP 8: Resolve (or auto-bootstrap) subject_alias ─────
    const { alias: activeAlias, actions: aliasActions } = await ensureSubjectAlias(
      supabase, subject, schemeId, semester, metadata.subject_name ?? subject.full_name
    );
    bootstrapActions.push(...aliasActions);
    log(`Resolved subject_alias_id=${activeAlias.id} (semester=${activeAlias.semester})`);

    // ── STEP 9: Best-effort pricing (never blocks ingestion) ──
    bootstrapActions.push(...(await ensurePricing(supabase, subject.id)));

    // ── STEP 10: Insert question_paper row ────────────────────
    const publicUrl = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/question-papers/${fullPath}`;

    const { data: newPaper, error: paperErr } = await supabase
      .from("question_paper")
      .insert({
        subject_alias_id: activeAlias.id,
        year,
        session,
        pdf_url: publicUrl,
        file_name: fileName,
        storage_path: fullPath, // full bucket-relative path — see migration notes
        processing_status: "pending",
      })
      .select("id")
      .single();

    if (paperErr) {
      if (paperErr.code === "23505") {
        log(`Paper already exists for this subject/year/session — skipping insert.`);
        return new Response(
          JSON.stringify({
            skipped: true,
            reason: "Duplicate paper (already processed or in progress)",
            extracted_metadata: metadata,
            bootstrap_actions: bootstrapActions,
          }),
          { status: 200 }
        );
      }
      throw new Error(`question_paper insert failed: ${paperErr.message}`);
    }

    log(`Created question_paper id=${newPaper.id}`);

    // ── STEP 11: Trigger parse-question-paper ─────────────────
    // Passing storage_path explicitly (not just paper_id) so
    // parse-question-paper doesn't have to reconstruct the bucket
    // path itself — that reconstruction is almost certainly the
    // cause of "Download failed: Object not found" seen in
    // production logs after this folder-structure migration.
    // If parse-question-paper doesn't yet read this field, you'll
    // need to update it to download via storage_path/pdf_url
    // instead of assuming a flat "<file_name>" path in bucket root.
    const triggerResp = await fetch(
      `${Deno.env.get("SUPABASE_URL")}/functions/v1/parse-question-paper`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          paper_id: newPaper.id,
          storage_path: fullPath,
          pdf_url: publicUrl,
        }),
      }
    );

    let triggerResult: any;
    let triggerFailed = false;
    try {
      triggerResult = await triggerResp.json();
      triggerFailed = !triggerResp.ok || triggerResult?.success === false;
    } catch (parseErr) {
      triggerResult = { success: false, error: `Non-JSON response: ${(parseErr as Error).message}` };
      triggerFailed = true;
    }
    log(`parse-question-paper triggered — response: ${JSON.stringify(triggerResult)}`);

    // ── Dead-letter marking ────────────────────────────────────
    // The question_paper row is already committed at this point,
    // and this trigger call sits outside any transaction (it HAS
    // to — Postgres transactions can't span an HTTP call to
    // another function). If the trigger fails, don't leave the
    // row silently stuck at "pending" forever — mark it so it's
    // visible and (if you still have the pg_net/pg_cron poller
    // from your automated pipeline) eligible for retry, rather
    // than silently invisible.
    // NOTE: assumes processing_status accepts a "failed" value —
    // adjust to match your actual enum/check constraint if not.
    if (triggerFailed) {
      const { error: statusErr } = await supabase
        .from("question_paper")
        .update({
          processing_status: "failed",
          processing_error: `parse-question-paper trigger failed: ${JSON.stringify(triggerResult)}`,
        })
        .eq("id", newPaper.id);
      if (statusErr) {
        // Don't mask the original failure with this one — just log it.
        log(`WARNING: failed to mark question_paper id=${newPaper.id} as failed: ${statusErr.message}`);
      } else {
        log(`Marked question_paper id=${newPaper.id} as failed (was left at 'pending' otherwise).`);
      }
    }

    if (bootstrapActions.length > 0) {
      log(`Bootstrap actions this run: ${bootstrapActions.length} — review via response.bootstrap_actions`);
    }

    return new Response(
      JSON.stringify({
        success: !triggerFailed,
        file_path: fullPath,
        paper_id: newPaper.id,
        extracted_metadata: metadata,
        resolved: {
          university_id: universityId,
          program_id: programId,
          branch_id: branchId,
          scheme_id: schemeId,
          subject_id: subject.id,
          subject_canonical_name: subject.canonical_name,
          subject_alias_id: activeAlias.id,
          year,
          session,
        },
        bootstrap_actions: bootstrapActions,
        parse_result: triggerResult,
        parse_trigger_failed: triggerFailed,
      }),
      { headers: { "Content-Type": "application/json" } }
    );

  } catch (err) {
    const msg = (err as Error).message;
    log(`FATAL: ${msg}`);
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});