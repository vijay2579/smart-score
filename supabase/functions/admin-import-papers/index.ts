// admin-import-papers — bulk upload of question papers from the admin UI.
//
// Why a separate function: browser uploads cannot go straight into the
// `question-papers` bucket (no INSERT policy for users), and a batch of
// PDFs is far too large for a single request body. Flow:
//
//   1. action "sign"    -> signed upload URLs for a private `paper-inbox` bucket
//   2. (browser)        -> uploadToSignedUrl(path, token, file)
//   3. action "preview" -> reads each PDF header with Gemini, reports
//                          NEW / DUPLICATE / INVALID (nothing is stored yet)
//   4. action "import"  -> copies each accepted PDF to its final
//                          question-papers path and hands it to
//                          handle-paper-upload (which resolves subject /
//                          scheme / duplicates and starts parsing)
//   5. action "status"  -> processing progress for the admin UI
//
// Only admins may call this (app_user.is_admin, same gate as
// retry-paper-processing).
//
// Deploy: supabase functions deploy admin-import-papers
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import {
  clampVarchar,
  extractMetadataFromPdf,
  normalizeSubjectCode,
  parseExamVariant,
  parseSemester,
  parseSessionToken,
  resolveSessionYear,
} from "../_shared/paper-metadata.ts";
import * as paperMetadata from "../_shared/paper-metadata.ts";
import { loadAiSettings } from "../_shared/ai-settings.ts";
import { resolveHeaderModels } from "../_shared/ai-auto.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PAPERS_BUCKET = "question-papers";
const INBOX_BUCKET = "paper-inbox";
const MAX_PREVIEW_PER_CALL = 24;
const PREVIEW_CONCURRENCY = 4;
const IMPORT_CONCURRENCY = 1; // papers are processed strictly one after another
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_PIPELINE_RESPONSE_BYTES = 1024 * 1024;
const PIPELINE_TIMEOUT_MS = 120_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpError(status: number, message: string) {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function log(msg: string) {
  console.log(`[admin-import] ${new Date().toISOString()} — ${msg}`);
}

function safeMessage(message: string): string {
  return message.replace(/((?:api[_-]?key|token|authorization)\s*[=:]\s*)[^\s&,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").slice(0, 400);
}

function safeOptionalMessage(value: unknown): string | null {
  return typeof value === "string" ? safeMessage(value) : null;
}

function safeName(name: string): string {
  return name
    .replace(/[\\/]/g, "_")
    .replace(/[^A-Za-z0-9._\- ]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function validateFileName(name: unknown): string {
  if (typeof name !== "string" || !name.trim() || name.length > 255 ||
      /[\x00-\x1f\x7f\\/%]/.test(name) || name.split("/").some((p) => p === "." || p === "..") ||
      !name.toLowerCase().endsWith(".pdf")) {
    throw httpError(400, "Only valid PDF file names are accepted");
  }
  return safeName(name);
}

function validateInboxPath(path: unknown): string {
  if (typeof path !== "string" || path.length > 512 || !path.startsWith("inbox/") ||
      /[\x00-\x1f\x7f\\%]/.test(path)) {
    throw httpError(400, "Invalid inbox path");
  }
  const parts = path.split("/");
  if (parts.length !== 3 || !/^[A-Za-z0-9-]{4,40}$/.test(parts[1])) {
    throw httpError(400, "Invalid inbox path");
  }
  validateFileName(parts[2]);
  return path;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

async function readJsonBody(req: Request): Promise<any> {
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    throw httpError(413, "Request body is too large");
  }
  if (!req.body) throw httpError(400, "Invalid JSON body");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw httpError(413, "Request body is too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (err) {
    if ((err as any)?.status) throw err;
    throw httpError(400, "Invalid JSON body");
  } finally {
    reader.releaseLock();
  }
}

function validatePdfBlob(blob: Blob): void {
  if (blob.size === 0 || blob.size > MAX_PDF_BYTES) {
    throw httpError(400, "PDF must be non-empty and no larger than 50 MB");
  }
  const mime = blob.type.split(";")[0].trim().toLowerCase();
  if (mime && mime !== "application/pdf" && mime !== "application/octet-stream") {
    throw httpError(400, "Only PDF files are accepted");
  }
}

async function readInboxPdf(service: any, path: string): Promise<{ bytes: Uint8Array; hash: string }> {
  const { data: blob, error } = await service.storage.from(INBOX_BUCKET).download(path);
  if (error || !blob) throw httpError(500, "Could not download the inbox PDF");
  validatePdfBlob(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
    throw httpError(400, "Only files with a PDF header are accepted");
  }
  return { bytes, hash: await sha256Hex(bytes) };
}

async function readResponseText(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_PIPELINE_RESPONSE_BYTES) {
    await response.body?.cancel();
    throw httpError(502, "The processing pipeline returned an oversized response");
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
      if (size > MAX_PIPELINE_RESPONSE_BYTES) {
        await reader.cancel();
        throw httpError(502, "The processing pipeline returned an oversized response");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

async function findPaperByHash(service: any, hash: string) {
  const { data, error } = await service.from("question_paper").select("id, file_name")
    .eq("file_hash", hash).limit(1);
  if (error) throw httpError(500, "Could not check the PDF duplicate index");
  return data?.[0] ?? null;
}

function sha256Hex(bytes: Uint8Array): Promise<string> {
  // deno-lint-ignore no-explicit-any
  return crypto.subtle.digest("SHA-256", bytes as any).then((buf) =>
    Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("")
  );
}

// 1Bxx -> 2025 scheme, Bxx -> 2022 scheme, 17xx/14xx/18xx -> older.
function guessSchemeYear(code: string | null): number | null {
  if (!code) return null;
  const c = code.toUpperCase();
  if (/^1B[A-Z]{2,6}\d/.test(c)) return 2025;
  if (/^B[A-Z]{2,6}\d/.test(c)) return 2022;
  const m = c.match(/^(\d{2})/);
  if (m) {
    const n = parseInt(m[1], 10);
    // VTU 2025 scheme: students admitted from 2024, so 24xx/25xx/26xx codes.
    if (n >= 24 && n <= 26) return 2025;
    return n >= 10 ? 2000 + n : null;
  }
  return null;
}

const VARIANT_SUFFIX: Record<string, string> = {
  REGULAR: "",
  SUPPLEMENTARY: "-SUPPLEMENTARY",
  MAKEUP: "-MAKEUP",
  REVALUATION: "-REVALUATION",
};

function finalPath(p: {
  schemeYear: number;
  branch: string;
  semester: number;
  code: string;
  year: number;
  session: string;
  variant: string;
}): string {
  const sem = `${p.semester}th_SEM`;
  const suffix = VARIANT_SUFFIX[p.variant] ?? "";
  return `VTU/BE/${p.schemeYear} Scheme/${p.branch}/${sem}/${p.code}/scheme-${p.schemeYear}-${p.year}-${p.session}${suffix}.pdf`;
}

// ------------------------------------------------------------
// Alternate copies of an exam that is already on file.
// The same VTU exam often appears as several different PDFs
// (different scans from different colleges). Different bytes
// slip past the file-hash check and are caught only by
// subject+year+session+variant. Instead of throwing them away,
// keep them in paper-inbox/alternates/<subject folder>/ so an
// admin can review them later (OCR comparison, or replacing a
// poor scan). paper-inbox has no webhook, so nothing is parsed.
// The path is derived from the file hash, so repeated previews
// of the same file reuse the same object.
// ------------------------------------------------------------
const ALTERNATE_FOLDER = "alternates";

function alternateCopyPath(dest: string | null, code: string | null, hash: string): string {
  const folder = dest ? dest.split("/").slice(0, -1).join("/") : `VTU/BE/${code ?? "UNKNOWN"}`;
  const base = dest ? (dest.split("/").pop() ?? "paper.pdf").replace(/\.pdf$/i, "") : `paper-${code ?? "unknown"}`;
  const safeFolder = folder.replace(/[^A-Za-z0-9 .&()_\-/]/g, "_").replace(/^\/+|\/+$/g, "").slice(0, 300);
  return `${ALTERNATE_FOLDER}/${safeFolder}/${base}-alt-${hash.slice(0, 8)}.pdf`;
}

async function saveAlternateCopy(
  service: any,
  params: {
    dest: string | null;
    code: string | null;
    semester?: number | null;
    bytes: Uint8Array;
    hash: string;
    existingPaperId: string | null;
    existingName: string | null;
    year?: number | null;
    session?: string | null;
  },
): Promise<string | null> {
  const altPath = alternateCopyPath(params.dest, params.code, params.hash);
  try {
    const { error: upErr } = await service.storage
      .from(INBOX_BUCKET)
      .upload(altPath, params.bytes, { contentType: "application/pdf", upsert: true });
    if (upErr) {
      log(`WARNING: could not save alternate copy ${altPath}: ${upErr.message}`);
      return null;
    }
    const existingId = params.existingPaperId && UUID_RE.test(params.existingPaperId) ? params.existingPaperId : null;
    const { error: issueErr } = await service.from("paper_processing_issue").insert({
      question_paper_id: existingId,
      storage_path: altPath,
      file_name: altPath.split("/").pop() ?? null,
      stage: "upload",
      outcome: "skipped",
      issue_code: "duplicate_alternate_saved",
      title: "Possible duplicate saved for review",
      message:
        `This PDF is for an exam that is already on file (${params.existingName ?? "an existing paper"}), ` +
        "but the file itself is different. It was kept as an alternate copy instead of being discarded. " +
        "No new paper was created.",
      technical_detail:
        `Existing paper: ${existingId ?? "unknown"}${params.dest ? ` (${params.dest})` : ""}. ` +
        `Alternate copy: ${altPath}. File hash: ${params.hash}.`,
      folder_subject_code: params.code ?? null,
      year: Number.isInteger(params.year) ? params.year : null,
      session: params.session ?? null,
    });
    if (issueErr) log(`WARNING: could not record alternate-copy issue for ${altPath}: ${issueErr.message}`);
    return altPath;
  } catch (err) {
    log(`WARNING: alternate copy failed for ${altPath}: ${safeMessage((err as Error).message)}`);
    return null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// deno-lint-ignore no-explicit-any
async function requireAdmin(supabaseUrl: string, anonKey: string, req: Request, service: any) {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) throw httpError(401, "Sign in as an admin first");
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) throw httpError(401, "Invalid or expired session");
  const { data: profile, error: profileError } = await service
    .from("app_user")
    .select("is_admin")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profileError) throw httpError(500, "Could not verify admin access");
  if (!profile?.is_admin) throw httpError(403, "Admin access required");
  return userData.user;
}

async function ensureInboxBucket(service: any) {
  const { data } = await service.storage.getBucket(INBOX_BUCKET);
  if (!data) {
    const { error } = await service.storage.createBucket(INBOX_BUCKET, {
      public: false,
      fileSizeLimit: "50MB",
      allowedMimeTypes: ["application/pdf"],
    });
    if (error && !`${error.message}`.includes("already exists")) {
      throw httpError(500, "Could not initialize the inbox bucket");
    }
  }
}

async function handleSign(service: any, body: any) {
  await ensureInboxBucket(service);
  const inputs: unknown[] = Array.isArray(body?.files) ? body.files : [];
  if (inputs.length === 0) throw httpError(400, "files[] is required");
  if (inputs.length > 200) throw httpError(400, "At most 200 files per batch");
  const batch = typeof body?.batch === "string" && /^[A-Za-z0-9-]{4,40}$/.test(body.batch)
    ? body.batch
    : crypto.randomUUID();

  const files = await mapLimit(inputs, 8, async (input) => {
    const name = typeof input === "object" && input !== null ? (input as any).name : input;
    const mime = typeof input === "object" && input !== null ? (input as any).type : undefined;
    let safe: string;
    try {
      safe = validateFileName(name);
      if (mime !== undefined && mime !== null &&
          !["application/pdf", "application/octet-stream", ""].includes(String(mime).split(";")[0].trim().toLowerCase())) {
        throw httpError(400, "Only PDF MIME types are accepted");
      }
    } catch (err) {
      return { name, ok: false, error: (err as Error).message };
    }
    const path = `inbox/${batch}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
    const { data, error } = await service.storage.from(INBOX_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { name, ok: false, error: "Could not sign the upload" };
    return { name, ok: true, path: data.path, token: data.token };
  });
  return { batch, files };
}

interface PreviewRow {
  path: string;
  file_name: string;
  status: "NEW" | "DUPLICATE" | "INVALID";
  reason?: string;
  file_hash?: string;
  scheme_year?: number | null;
  code?: string | null;
  semester?: number | null;
  year?: number | null;
  session?: string | null;
  variant?: string | null;
  subject_name?: string | null;
  printed_subject_code?: string | null;
  existing_paper?: string | null;
  alternate_path?: string | null;
}

async function previewOne(service: any, path: string, defaults: any): Promise<PreviewRow> {
  const fileName = path.split("/").pop() ?? path;
  const row: PreviewRow = { path, file_name: fileName, status: "INVALID" };
  try {
    const { bytes, hash } = await readInboxPdf(service, path);
    row.file_hash = hash;

    const meta = await extractMetadataFromPdf(bytes);
    // Some scraped PDFs print only the subject code; fall back to the
    // caller-supplied semester (e.g. from the zip folder path).
    const parsedSemester = parseSemester(meta.semester);
    const defaultSemester = parseSemester(defaults?.semester);
    const semester = parsedSemester == null || parsedSemester === "combined" ? defaultSemester : parsedSemester;
    const session = parseSessionToken(meta.session);
    const gYear = typeof meta.year === "string" ? parseInt(meta.year, 10) : meta.year;
    const year = session ? resolveSessionYear(meta.session, session, gYear) : gYear;
    const variant = parseExamVariant(meta.exam_variant);
    const code = normalizeSubjectCode(meta.subject_code ?? null) ?? normalizeSubjectCode(defaults?.code ?? null);
    const schemeYear = guessSchemeYear(code) ?? (defaults?.scheme_year ?? null);

    Object.assign(row, {
      code,
      semester,
      year,
      session,
      variant,
      scheme_year: schemeYear,
      subject_name: clampVarchar(meta.subject_name ?? "", 255),
      printed_subject_code: meta.subject_code ?? null,
    });

    if (!code) throw httpError(400, "Subject code not printed on the paper — set it manually");
    if (typeof semester !== "number") throw httpError(400, "Semester unreadable");
    if (!session || !Number.isInteger(year) || year < 1900 || year > 2100) throw httpError(400, "Exam session unreadable");
    if (!Number.isInteger(schemeYear) || schemeYear < 2000 || schemeYear > 2100) throw httpError(400, "Scheme could not be determined from the subject code");

    // Duplicate by exact file bytes
    const sameHash = await findPaperByHash(service, row.file_hash);
    if (sameHash) {
      row.status = "DUPLICATE";
      row.reason = safeMessage(`Same file already imported (${sameHash.file_name})`);
      row.existing_paper = sameHash.id;
      return row;
    }

    // Duplicate by (scheme, code, year, session, variant) via subject_alias
    const { data: schemeRows, error: schemeError } = await service
      .from("scheme")
      .select("id")
      .eq("year_start", schemeYear)
      .limit(2);
    if (schemeError) throw httpError(500, "Could not check the scheme");
    const scheme = schemeRows?.[0];
    if (schemeRows && schemeRows.length > 1) throw httpError(409, "Multiple schemes match this year; resolve the scheme configuration before importing");
    if (scheme) {
      const { data: aliasRows, error: aliasError } = await service
        .from("subject_alias")
        .select("id")
        .eq("scheme_id", scheme.id)
        .eq("code", code)
        .limit(64);
      if (aliasError) throw httpError(500, "Could not check the subject alias");
      if (aliasRows?.length === 64) throw httpError(409, "Too many matching subject aliases; resolve the alias configuration before importing");
      if (aliasRows?.length) {
        const { data: duplicateRows, error: duplicateError } = await service
          .from("question_paper")
          .select("id, file_name")
          .in("subject_alias_id", aliasRows.map((alias: { id: string }) => alias.id))
          .eq("year", year)
          .eq("session", session)
          .eq("exam_variant", variant)
          .limit(1);
        if (duplicateError) throw httpError(500, "Could not check existing papers");
        const dup = duplicateRows?.[0];
        if (dup) {
          const dest = finalPath({ schemeYear, branch: "COMMON", semester, code, year, session, variant });
          const altPath = await saveAlternateCopy(service, {
            dest,
            code,
            semester,
            bytes,
            hash,
            existingPaperId: dup.id,
            existingName: dup.file_name,
            year,
            session,
          });
          row.status = "DUPLICATE";
          row.reason = safeMessage(
            `Already have this exam (${dup.file_name})` +
            (altPath ? " — this different file was kept as an alternate copy for review" : ""),
          );
          row.existing_paper = dup.id;
          row.alternate_path = altPath;
          return row;
        }
      }
    }
    row.status = "NEW";
  } catch (err) {
    const status = (err as any)?.status;
    if ([429, 500, 502, 503].includes(status)) throw err;
    row.status = "INVALID";
    row.reason = safeMessage((err as Error).message);
  }
  return row;
}

async function handlePreview(service: any, body: any) {
  const rawPaths: unknown[] = Array.isArray(body?.paths) ? body.paths : [];
  if (rawPaths.length === 0) throw httpError(400, "paths[] is required");
  if (rawPaths.length > MAX_PREVIEW_PER_CALL) {
    throw httpError(400, `Send at most ${MAX_PREVIEW_PER_CALL} paths per call (got ${rawPaths.length})`);
  }
  const defaults = body?.defaults ?? {};
  if (typeof defaults !== "object" || defaults === null || Array.isArray(defaults)) throw httpError(400, "Invalid preview defaults");
  if (defaults.code != null && (typeof defaults.code !== "string" || defaults.code.length > 100)) throw httpError(400, "Invalid subject code");
  if (defaults.scheme_year != null && (!Number.isInteger(defaults.scheme_year) || defaults.scheme_year < 2000 || defaults.scheme_year > 2100)) throw httpError(400, "Invalid scheme year");
  const paths = rawPaths.map(validateInboxPath);
  const rows = await mapLimit(paths, PREVIEW_CONCURRENCY, (p) => previewOne(service, p, defaults));
  return { rows };
}

async function handleImport(service: any, supabaseUrl: string, serviceKey: string, body: any) {
  const items: unknown[] = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) throw httpError(400, "items[] is required");
  if (items.length > 60) throw httpError(400, "At most 60 items per call");

  // Validate the whole request before writing any files. Cross-storage
  // ingestion is not transactional; ambiguous downstream failures keep
  // the inbox object so a paper that already got a DB row is recoverable.
  const prepared = items.map((raw) => {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw httpError(400, "Invalid import item");
    const it = raw as any;
    const path = typeof it?.path === "string" ? it.path : "";
    validateInboxPath(path);
    const branch = typeof it.branch === "string" ? it.branch.trim().toUpperCase() : "";
    const code = typeof it.code === "string" ? normalizeSubjectCode(it.code) : null;
    const semester = it.semester;
    const year = it.year;
    const rawSession = typeof it.session === "string" ? it.session : "";
    const session = parseSessionToken(rawSession);
    const variant = parseExamVariant(it.variant == null ? "REGULAR" : typeof it.variant === "string" ? it.variant : "");
    const schemeYear = it.scheme_year;
    if (!/^[A-Z][A-Z0-9 _&.-]{0,49}$/.test(branch) || !code ||
        !Number.isInteger(semester) || semester < 1 || semester > 8 ||
        !Number.isInteger(year) || year < 1900 || year > 2100 ||
        !rawSession.trim() || rawSession.length > 100 || !session ||
        !Number.isInteger(schemeYear) || schemeYear < 2000 || schemeYear > 2100) {
      throw httpError(400, "Missing or invalid scheme/branch/semester/code/year/session");
    }
    return { path, branch, code, semester, year, session, variant, schemeYear };
  });
  // A regular paper can collide with an earlier upload that used the same
  // month for a different sitting (e.g. a Summer-semester paper saved as
  // scheme-2025-JUN.pdf). If the row at that path is a DIFFERENT variant,
  // give the regular paper its own "-REGULAR" file instead of skipping it.
  const destinations = await Promise.all(prepared.map(async (p) => {
    const dest = finalPath(p);
    const { data: atDest } = await service.from("question_paper").select("id, exam_variant").eq("storage_path", dest).limit(1);
    const row = atDest?.[0];
    if (row && row.exam_variant !== p.variant) {
      return dest.replace(/\.pdf$/i, `-${p.variant}.pdf`);
    }
    return dest;
  }));
  if (new Set(destinations).size !== destinations.length || new Set(prepared.map((p) => p.path)).size !== prepared.length) {
    throw httpError(409, "Import items must not repeat the same source or destination");
  }
  // Shared only within this invocation, so duplicate uploads in one batch
  // are skipped once the first one has produced a question_paper row.
  const importedHashes = new Map<string, string | Promise<string | null>>();

  const results = await mapLimit(prepared, IMPORT_CONCURRENCY, async (it, index) => {
    const { path } = it;
    let dest: string | undefined;
    let paperId: string | undefined;
    let hash = "";
    let hashClaim: Promise<string | null> | undefined;
    let resolveHashClaim: ((id: string | null) => void) | undefined;
    try {
      dest = destinations[index];
      const downloaded = await readInboxPdf(service, path);
      const bytes = downloaded.bytes;
      hash = downloaded.hash;
      const previousClaim = importedHashes.get(hash);
      if (previousClaim !== undefined) {
        const claimedId = typeof previousClaim === "string" ? previousClaim : await previousClaim;
        if (claimedId) {
          await service.storage.from(INBOX_BUCKET).remove([path]);
          return { path, dest, ok: false, status: "DUPLICATE", paper_id: claimedId, reason: "This exact PDF has already been imported" };
        }
      }
      hashClaim = new Promise<string | null>((resolve) => { resolveHashClaim = resolve; });
      importedHashes.set(hash, hashClaim);
      const existing = await findPaperByHash(service, hash);
      if (existing) {
        await service.storage.from(INBOX_BUCKET).remove([path]);
        return { path, dest, ok: false, status: "DUPLICATE", paper_id: existing.id, reason: "This exact PDF has already been imported" };
      }
      const { error: upErr } = await service.storage
        .from(PAPERS_BUCKET)
        .upload(dest, bytes, { contentType: "application/pdf", upsert: false });
      if (upErr) {
        if (`${upErr.message}`.toLowerCase().includes("exists") || (upErr as any).statusCode === 409) {
          // A file at the destination with no question_paper row is an orphan
          // (an earlier upload that never got processed). Replace it so the
          // paper can be processed. A destination that belongs to a paper
          // stays protected.
          const { data: destPaper, error: destErr } = await service
            .from("question_paper").select("id").eq("storage_path", dest).limit(1);
          if (destErr) throw httpError(500, "Could not check the destination file");
          if (destPaper?.length) {
            const altPath = await saveAlternateCopy(service, {
              dest,
              code: it.code,
              semester: it.semester,
              bytes,
              hash,
              existingPaperId: destPaper[0].id,
              existingName: dest.split("/").pop() ?? null,
              year: it.year,
              session: it.session,
            });
            await service.storage.from(INBOX_BUCKET).remove([path]);
            return { path, dest, ok: false, status: "DUPLICATE", paper_id: destPaper[0].id,
              reason: altPath ? "Already have this exam — this different file was kept as an alternate copy for review"
                : "A file already exists at the destination path" };
          }
          const { error: replaceErr } = await service.storage
            .from(PAPERS_BUCKET)
            .upload(dest, bytes, { contentType: "application/pdf", upsert: true });
          if (replaceErr) {
            await service.storage.from(INBOX_BUCKET).remove([path]);
            throw httpError(500, "Could not replace the unprocessed file at the destination path");
          }
        }
        else throw httpError(500, "Could not copy the PDF to the paper bucket");
      }

      // Hand off to the normal pipeline. handle-paper-upload re-reads the
      // header, resolves scheme/subject (common subjects are shared across
      // branches by code) and inserts the paper; the parse runs in the
      // background so this call returns quickly.
      const resp = await fetch(`${supabaseUrl}/functions/v1/handle-paper-upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
          "x-async-parse": "1",
        },
        body: JSON.stringify({ record: { name: dest, bucket_id: PAPERS_BUCKET } }),
        signal: AbortSignal.timeout(PIPELINE_TIMEOUT_MS),
      });
      const text = await readResponseText(resp);
      let parsed: any = null;
      try { parsed = JSON.parse(text); } catch { /* non-JSON */ }
      // handle-paper-upload outcomes: success+paper_id, skipped+rejected
      // (422, rejected on a paper_processing_issue), or skipped (duplicate).
      let outcome: string | null = null;
      if (parsed?.paper_id && resp.ok && parsed?.success !== false && !parsed?.rejected) outcome = "IMPORTED";
      else if (parsed?.rejected) outcome = "REJECTED";
      else if (parsed?.issue_code === "duplicate_paper") outcome = "DUPLICATE";
      else if (parsed?.success === false) outcome = "FAILED";
      if (!outcome) {
        return { path, dest, ok: false, status: "FAILED", paper_id: parsed?.paper_id ?? null, reason: "The paper pipeline did not complete; inspect its processing issue" };
      }
      if (isUuid(parsed?.paper_id)) paperId = parsed.paper_id;
      // A created paper is durable even if its parsing trigger failed.
      // Cleanup is therefore safe for all downstream outcomes with an id;
      // duplicate/rejected objects without an id are also safe to remove.
      if (paperId || outcome === "DUPLICATE" || outcome === "REJECTED") {
        const { error: cleanupError } = await service.storage.from(INBOX_BUCKET).remove([path]);
        if (cleanupError) log(`WARNING: could not remove imported inbox object for ${path}`);
      }
      if (paperId && outcome === "IMPORTED") importedHashes.set(hash, paperId);
      return {
        path,
        dest,
        ok: outcome === "IMPORTED",
        status: outcome,
        paper_id: paperId ?? null,
        reason: safeOptionalMessage(parsed?.title)
          ?? safeOptionalMessage(parsed?.reason)
          ?? safeOptionalMessage(parsed?.error)
          ?? (parsed ? null : "The upload pipeline returned no response (likely hit the Edge CPU/time limit); reprocess when on Pro"),
      };
    } catch (err) {
      log(`import failed for ${path}: ${safeMessage((err as Error).message)}`);
      const raw = safeMessage((err as Error).message);
      const timedOut = /abort/i.test(raw);
      return { path, dest, ok: false, status: "FAILED", paper_id: paperId ?? null,
        reason: timedOut ? "The upload pipeline timed out (needs more CPU/time than the Edge plan allows); reprocess when on Pro" : raw };
    } finally {
      resolveHashClaim?.(paperId ?? null);
      if (paperId) importedHashes.set(hash, paperId);
      else if (importedHashes.get(hash) === hashClaim) importedHashes.delete(hash);
    }
  });
  return { results };
}

async function handleStatus(service: any) {
  const { data: papers, error: countError } = await service
    .from("question_paper")
    .select("processing_status")
    .limit(5000);
  if (countError) throw httpError(500, "Could not load paper processing counts");
  const counts: Record<string, number> = {};
  for (const p of papers ?? []) counts[p.processing_status ?? "null"] = (counts[p.processing_status ?? "null"] ?? 0) + 1;

  const { data: issues, error: issuesError } = await service
    .from("paper_processing_issue")
    .select("id, file_name, stage, outcome, issue_code, title, message, created_at")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .limit(30);
  if (issuesError) throw httpError(500, "Could not load processing issues");

  const { data: recent, error: recentError } = await service
    .from("question_paper")
    .select("id, file_name, processing_status, total_questions, updated_at")
    .order("updated_at", { ascending: false })
    .limit(15);
  if (recentError) throw httpError(500, "Could not load recent papers");
  return { counts, issues: issues ?? [], recent: recent ?? [] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) throw httpError(500, "Server misconfigured");
    const service = createClient(supabaseUrl, serviceKey);
    await requireAdmin(supabaseUrl, anonKey, req, service);
    try {
      const header = resolveHeaderModels(await loadAiSettings(service));
      paperMetadata.setPaperMetadataModel(header.models);
      console.log(`[ai-settings] header read models (${header.mode}): ${header.models.join(" -> ")}`);
    } catch (err) {
      console.warn(`[ai-settings] header read model default kept: ${(err as Error).message}`);
    }

    let body: any;
    body = await readJsonBody(req);
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw httpError(400, "Invalid JSON body");

    switch (body?.action) {
      case "sign": return jsonResponse(await handleSign(service, body));
      case "preview": return jsonResponse(await handlePreview(service, body));
      case "import": return jsonResponse(await handleImport(service, supabaseUrl, serviceKey, body));
      case "status": return jsonResponse(await handleStatus(service));
      default: throw httpError(400, "action must be one of sign | preview | import | status");
    }
  } catch (err) {
    const requestedStatus = (err as any)?.status;
    const status = typeof requestedStatus === "number" && [400, 401, 403, 404, 405, 409, 413, 429, 500, 502, 503].includes(requestedStatus) ? requestedStatus : 500;
    log(`ERROR: ${safeMessage((err as Error).message)}`);
    return jsonResponse({ error: safeMessage((err as Error).message) }, status);
  }
});
