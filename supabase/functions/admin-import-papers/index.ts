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

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PAPERS_BUCKET = "question-papers";
const INBOX_BUCKET = "paper-inbox";
const MAX_PREVIEW_PER_CALL = 24;
const PREVIEW_CONCURRENCY = 4;
const IMPORT_CONCURRENCY = 3;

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

function safeName(name: string): string {
  return name
    .replace(/[\\/]/g, "_")
    .replace(/[^A-Za-z0-9._\- ]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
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
  if (/^1B[A-Z]{2}\d/.test(c)) return 2025;
  if (/^B[A-Z]{2,3}\d/.test(c)) return 2022;
  const m = c.match(/^(\d{2})/);
  if (m) {
    const n = parseInt(m[1], 10);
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

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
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
  const { data: profile } = await service
    .from("app_user")
    .select("is_admin")
    .eq("id", userData.user.id)
    .maybeSingle();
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
      throw httpError(500, `Could not create inbox bucket: ${error.message}`);
    }
  }
}

async function handleSign(service: any, body: any) {
  await ensureInboxBucket(service);
  const names: string[] = Array.isArray(body?.files) ? body.files : [];
  if (names.length === 0) throw httpError(400, "files[] is required");
  if (names.length > 200) throw httpError(400, "At most 200 files per batch");
  const batch = typeof body?.batch === "string" && /^[A-Za-z0-9-]{4,40}$/.test(body.batch)
    ? body.batch
    : crypto.randomUUID();

  const files = await mapLimit(names, 8, async (name) => {
    const safe = safeName(name);
    if (!safe.toLowerCase().endsWith(".pdf")) {
      return { name, ok: false, error: "Only .pdf files are accepted" };
    }
    const path = `inbox/${batch}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
    const { data, error } = await service.storage.from(INBOX_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { name, ok: false, error: error?.message ?? "sign failed" };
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
}

async function previewOne(service: any, path: string, defaults: any): Promise<PreviewRow> {
  const fileName = path.split("/").pop() ?? path;
  const row: PreviewRow = { path, file_name: fileName, status: "INVALID" };
  try {
    const { data: blob, error } = await service.storage.from(INBOX_BUCKET).download(path);
    if (error || !blob) throw new Error(error?.message ?? "download failed");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    row.file_hash = await sha256Hex(bytes);

    const meta = await extractMetadataFromPdf(bytes);
    const semester = parseSemester(meta.semester);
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

    if (!code) throw new Error("Subject code not printed on the paper — set it manually");
    if (!semester) throw new Error("Semester unreadable");
    if (!session || !year) throw new Error("Exam session unreadable");
    if (!schemeYear) throw new Error("Scheme could not be determined from the subject code");

    // Duplicate by exact file bytes
    const { data: sameHash } = await service
      .from("question_paper")
      .select("id, file_name")
      .eq("file_hash", row.file_hash)
      .limit(1)
      .maybeSingle();
    if (sameHash) {
      row.status = "DUPLICATE";
      row.reason = `Same file already imported (${sameHash.file_name})`;
      row.existing_paper = sameHash.id;
      return row;
    }

    // Duplicate by (scheme, code, year, session, variant) via subject_alias
    const { data: scheme } = await service
      .from("scheme")
      .select("id")
      .eq("year_start", schemeYear)
      .limit(1)
      .maybeSingle();
    if (scheme) {
      const { data: alias } = await service
        .from("subject_alias")
        .select("id")
        .eq("scheme_id", scheme.id)
        .eq("code", code)
        .maybeSingle();
      if (alias) {
        const { data: dup } = await service
          .from("question_paper")
          .select("id, file_name")
          .eq("subject_alias_id", alias.id)
          .eq("year", year)
          .eq("session", session)
          .eq("exam_variant", variant)
          .limit(1)
          .maybeSingle();
        if (dup) {
          row.status = "DUPLICATE";
          row.reason = `Already have this paper (${dup.file_name})`;
          row.existing_paper = dup.id;
          return row;
        }
      }
    }
    row.status = "NEW";
  } catch (err) {
    row.status = "INVALID";
    row.reason = (err as Error).message;
  }
  return row;
}

async function handlePreview(service: any, body: any) {
  const paths: string[] = Array.isArray(body?.paths) ? body.paths.filter((p: unknown) => typeof p === "string") : [];
  if (paths.length === 0) throw httpError(400, "paths[] is required");
  if (paths.length > MAX_PREVIEW_PER_CALL) {
    throw httpError(400, `Send at most ${MAX_PREVIEW_PER_CALL} paths per call (got ${paths.length})`);
  }
  const defaults = body?.defaults ?? {};
  const rows = await mapLimit(paths, PREVIEW_CONCURRENCY, (p) => previewOne(service, p, defaults));
  return { rows };
}

async function handleImport(service: any, supabaseUrl: string, serviceKey: string, body: any) {
  const items: any[] = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) throw httpError(400, "items[] is required");
  if (items.length > 60) throw httpError(400, "At most 60 items per call");

  const results = await mapLimit(items, IMPORT_CONCURRENCY, async (it) => {
    const path = typeof it?.path === "string" ? it.path : "";
    try {
      if (!path.startsWith("inbox/")) throw new Error("Invalid inbox path");
      const branch = String(it.branch ?? "").toUpperCase();
      const code = normalizeSubjectCode(it.code);
      const semester = Number(it.semester);
      const year = Number(it.year);
      const session = parseSessionToken(String(it.session ?? ""));
      const variant = parseExamVariant(String(it.variant ?? "REGULAR"));
      const schemeYear = Number(it.scheme_year);
      if (!branch || !code || !(semester >= 1 && semester <= 8) || !year || !session || !schemeYear) {
        throw new Error("Missing or invalid scheme/branch/semester/code/year/session");
      }
      const dest = finalPath({ schemeYear, branch, semester, code, year, session, variant });

      const { data: blob, error: dlErr } = await service.storage.from(INBOX_BUCKET).download(path);
      if (dlErr || !blob) throw new Error(`download: ${dlErr?.message ?? "empty"}`);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const { error: upErr } = await service.storage
        .from(PAPERS_BUCKET)
        .upload(dest, bytes, { contentType: "application/pdf", upsert: false });
      if (upErr) {
        if (`${upErr.message}`.toLowerCase().includes("exists") || (upErr as any).statusCode === "409") {
          await service.storage.from(INBOX_BUCKET).remove([path]);
          return { path, dest, ok: false, status: "DUPLICATE", reason: "A file already exists at the destination path" };
        }
        throw new Error(`upload: ${upErr.message}`);
      }
      await service.storage.from(INBOX_BUCKET).remove([path]);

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
      });
      const text = await resp.text();
      let parsed: any = null;
      try { parsed = JSON.parse(text); } catch { /* non-JSON */ }
      // handle-paper-upload outcomes: success+paper_id, skipped+rejected
      // (422, rejected on a paper_processing_issue), or skipped (duplicate).
      let outcome: string | null = null;
      if (parsed?.paper_id) outcome = "IMPORTED";
      else if (parsed?.rejected) outcome = "REJECTED";
      else if (parsed?.issue_code === "duplicate_paper") outcome = "DUPLICATE";
      else if (parsed?.success === false) outcome = "FAILED";
      if (!outcome) {
        return { path, dest, ok: false, status: "FAILED", reason: (parsed?.error ?? parsed?.reason ?? text).toString().slice(0, 400) };
      }
      return {
        path,
        dest,
        ok: outcome === "IMPORTED",
        status: outcome,
        paper_id: parsed?.paper_id ?? null,
        reason: parsed?.title ?? parsed?.reason ?? null,
      };
    } catch (err) {
      log(`import failed for ${path}: ${(err as Error).message}`);
      return { path, ok: false, status: "FAILED", reason: (err as Error).message };
    }
  });
  return { results };
}

async function handleStatus(service: any) {
  const { data: papers } = await service
    .from("question_paper")
    .select("processing_status")
    .limit(5000);
  const counts: Record<string, number> = {};
  for (const p of papers ?? []) counts[p.processing_status ?? "null"] = (counts[p.processing_status ?? "null"] ?? 0) + 1;

  const { data: issues } = await service
    .from("paper_processing_issue")
    .select("id, file_name, stage, outcome, issue_code, title, message, created_at")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .limit(30);

  const { data: recent } = await service
    .from("question_paper")
    .select("id, file_name, processing_status, total_questions, updated_at")
    .order("updated_at", { ascending: false })
    .limit(15);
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

    let body: any;
    try { body = await req.json(); } catch { throw httpError(400, "Invalid JSON body"); }

    switch (body?.action) {
      case "sign": return jsonResponse(await handleSign(service, body));
      case "preview": return jsonResponse(await handlePreview(service, body));
      case "import": return jsonResponse(await handleImport(service, supabaseUrl, serviceKey, body));
      case "status": return jsonResponse(await handleStatus(service));
      default: throw httpError(400, "action must be one of sign | preview | import | status");
    }
  } catch (err) {
    const status = (err as any)?.status ?? 500;
    log(`ERROR: ${(err as Error).message}`);
    return jsonResponse({ error: (err as Error).message }, status);
  }
});
