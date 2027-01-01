// publish-contribution — admin-only: hand an approved student contribution
// to the normal paper pipeline so it becomes a real question_paper.
//
// "Approve" (moderate_student_paper_contribution) awards credits; it never
// touched question_paper. This function closes that loop:
//   1. loads the accepted contribution and its stored PDF
//   2. skips (and links) if a paper with the same PDF hash exists
//   3. copies the PDF into the `question-papers` bucket
//   4. calls handle-paper-upload (async parse), which re-reads the header,
//      resolves subject/scheme, rejects mismatches and queues parsing
//   5. records published_paper_id, or the reason the pipeline refused
//
// Deploy: supabase functions deploy publish-contribution
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const CONTRIBUTION_BUCKET = "student-paper-contributions";
const PAPERS_BUCKET = "question-papers";
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_BODY_BYTES = 4 * 1024;
const PIPELINE_TIMEOUT_MS = 120_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpError(status: number, message: string) {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}
function log(msg: string) {
  console.log(`[publish-contribution] ${new Date().toISOString()} — ${msg}`);
}
function safeMessage(message: string): string {
  return message.replace(/((?:api[_-]?key|token|authorization)\s*[=:]\s*)[^\s&,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").slice(0, 400);
}
function safeOptionalMessage(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? safeMessage(value) : null;
}
function safeName(name: string): string {
  const cleaned = name.replace(/[\\/]/g, "_").replace(/[^A-Za-z0-9._\- ]/g, "_").replace(/\s+/g, " ").trim().slice(0, 180);
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : "contribution.pdf";
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // deno-lint-ignore no-explicit-any
  const buf = await crypto.subtle.digest("SHA-256", bytes as any);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// 1Bxx -> 2025 scheme, Bxx -> 2022 scheme, 17xx/14xx/18xx -> older (same
// rule as admin-import-papers, so both paths produce identical storage keys).
function guessSchemeYear(code: string | null): number | null {
  if (!code) return null;
  const c = code.toUpperCase();
  if (/^1B[A-Z]{2,5}\d/.test(c)) return 2025;
  if (/^B[A-Z]{2,3}\d/.test(c)) return 2022;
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

// Same canonical rules as handle-paper-upload / _shared/vtu-normalize.ts.
function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let c = raw.replace(/\([^)]*\)/g, " ").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[IL]B[A-Z]/.test(c)) c = "1" + c.slice(1);
  return c.length >= 4 && c.length <= 16 ? c : null;
}
function parseSemester(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= 1 && raw <= 8 ? raw : null;
  if (typeof raw !== "string") return null;
  const words: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 };
  const roman: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8 };
  const token = raw.trim().toLowerCase().replace(/^0+(?=\d)/, "").replace(/\s+/g, "");
  const m = token.match(/^(\d{1,2}|i{1,3}|iv|v|vi{0,3}|viii)(?:st|nd|rd|th)?$/);
  if (!m) return words[token] ?? null;
  const base = m[1];
  const n = /^\d+$/.test(base) ? parseInt(base, 10) : roman[base];
  return n && n >= 1 && n <= 8 ? n : null;
}
const MONTHS: Record<string, string> = {
  jan: "JAN", feb: "FEB", mar: "MAR", apr: "APR", may: "MAY", jun: "JUN", jul: "JUL",
  aug: "AUG", sep: "SEP", oct: "OCT", nov: "NOV", dec: "DEC",
};
const MONTH_WORDS: Record<string, string> = {
  january: "JAN", february: "FEB", march: "MAR", april: "APR", june: "JUN", july: "JUL",
  august: "AUG", september: "SEP", october: "OCT", november: "NOV", december: "DEC",
};
function parseSession(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const first = raw.trim().toLowerCase().split(/[\/\-\s]+/)[0].replace(/[^a-z]/g, "");
  return MONTHS[first] ?? MONTH_WORDS[first] ?? null;
}
// "Dec.2025/Jan.2026" -> year of the first month; otherwise the printed year.
function parseYear(rawYear: unknown, rawSession: unknown): number | null {
  const year = typeof rawYear === "number" ? rawYear : Number.parseInt(String(rawYear ?? ""), 10);
  if (typeof rawSession === "string") {
    const session = parseSession(rawSession);
    for (const segment of rawSession.split(/[\/]/)) {
      const alpha = segment.trim().toLowerCase().replace(/[^a-z]/g, "");
      const month = MONTHS[alpha] ?? MONTH_WORDS[alpha];
      if (month && month === session) {
        const y = segment.match(/\d{4}/);
        if (y) return parseInt(y[0], 10);
      }
    }
  }
  return Number.isInteger(year) && year >= 1990 && year <= 2100 ? year : null;
}
function variantOf(raw: unknown): string {
  const c = typeof raw === "string" ? raw.toLowerCase().replace(/[^a-z]/g, "") : "";
  if (!c || c === "regular") return "REGULAR";
  if (c.includes("makeup")) return "MAKEUP";
  if (c.includes("supplementary") || c.includes("supple")) return "SUPPLEMENTARY";
  if (c.includes("revaluation") || c.includes("reval")) return "REVALUATION";
  if (c.includes("summer")) return "SUMMER";
  return "REGULAR";
}

async function readJsonBody(req: Request): Promise<any> {
  if (!req.body) throw httpError(400, "Invalid JSON body");
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw httpError(413, "Request body is too large");
  try { return JSON.parse(text); } catch { throw httpError(400, "Invalid JSON body"); }
}

// deno-lint-ignore no-explicit-any
async function requireAdmin(supabaseUrl: string, anonKey: string, req: Request, service: any) {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) throw httpError(401, "Sign in as an admin first");
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) throw httpError(401, "Invalid or expired session");
  const { data: profile, error: profileError } = await service.from("app_user")
    .select("is_admin").eq("id", userData.user.id).maybeSingle();
  if (profileError) throw httpError(500, "Could not verify admin access");
  if (!profile?.is_admin) throw httpError(403, "Admin access required");
  return userData.user;
}

// deno-lint-ignore no-explicit-any
async function publish(service: any, supabaseUrl: string, serviceKey: string, body: any) {
  const contributionId = body?.contributionId;
  if (!isUuid(contributionId)) throw httpError(400, "contributionId must be a UUID");
  const { data: row, error } = await service.from("student_paper_contribution")
    .select("id,status,storage_path,file_name,published_paper_id,branch_id,semester,extracted_metadata")
    .eq("id", contributionId).maybeSingle();
  if (error) throw httpError(500, "Could not load the contribution");
  if (!row) throw httpError(404, "Contribution not found");
  if (row.published_paper_id) return { status: "PUBLISHED", paper_id: row.published_paper_id, already: true };
  if (row.status !== "accepted") throw httpError(409, "Only approved contributions can be published");
  if (!row.storage_path) throw httpError(409, "This contribution has no stored PDF");

  const { data: blob, error: dlError } = await service.storage.from(CONTRIBUTION_BUCKET).download(row.storage_path);
  if (dlError || !blob) throw httpError(500, "Could not download the contribution PDF");
  if (blob.size === 0 || blob.size > MAX_PDF_BYTES) throw httpError(400, "The stored PDF is empty or larger than 50 MB");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const hash = await sha256Hex(bytes);

  const { data: existing, error: hashError } = await service.from("question_paper")
    .select("id").eq("file_hash", hash).limit(1);
  if (hashError) throw httpError(500, "Could not check the PDF duplicate index");
  if (existing?.[0]) {
    await service.from("student_paper_contribution").update({
      published_paper_id: existing[0].id, published_at: new Date().toISOString(),
      publish_detail: "Linked to an existing paper with the same PDF.",
    }).eq("id", row.id);
    return { status: "PUBLISHED", paper_id: existing[0].id, already: true };
  }

  // handle-paper-upload only accepts the canonical
  // <university>/<program>/<scheme> Scheme/<branch>/<sem>th_SEM/<code>/<file>.pdf
  // layout. The header was already read (Gemini) when the student uploaded,
  // so build the path from that stored metadata — no second AI call.
  const meta = (row.extracted_metadata ?? {}) as Record<string, unknown>;
  const code = normalizeCode(meta.subject_code);
  const semester = Number(row.semester) || parseSemester(meta.semester);
  const session = parseSession(meta.exam_session);
  const year = parseYear(meta.exam_year, meta.exam_session);
  const variant = variantOf(meta.exam_variant);
  const schemeYear = guessSchemeYear(code);
  const { data: branchRow } = await service.from("branch").select("code").eq("id", row.branch_id).maybeSingle();
  const branchCode = typeof branchRow?.code === "string" ? branchRow.code.trim().toUpperCase() : "";
  const problems = [
    !code && "subject code",
    !Number.isInteger(semester) && "semester",
    (!session || !Number.isInteger(year)) && "exam session",
    !Number.isInteger(schemeYear) && "scheme (from subject code)",
    !/^[A-Z][A-Z0-9_-]{0,49}$/.test(branchCode) && "branch",
  ].filter(Boolean);
  if (problems.length) {
    const reason = `Could not publish automatically: the paper header does not show a readable ${problems.join(", ")}. Import it from Admin → Import papers and set the values manually.`;
    await service.from("student_paper_contribution").update({ publish_detail: reason.slice(0, 500) }).eq("id", row.id);
    return { status: "FAILED", paper_id: null, reason };
  }

  const suffix = VARIANT_SUFFIX[variant] ?? "";
  const dest = `VTU/BE/${schemeYear} Scheme/${branchCode}/${semester}th_SEM/${code}/scheme-${schemeYear}-${year}-${session}${suffix}.pdf`;
  const { error: upErr } = await service.storage.from(PAPERS_BUCKET)
    .upload(dest, bytes, { contentType: "application/pdf", upsert: false });
  if (upErr) throw httpError(500, "Could not copy the PDF to the paper bucket");

  let parsed: any = null;
  let respOk = false;
  try {
    const resp = await fetch(`${supabaseUrl}/functions/v1/handle-paper-upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}`, "x-async-parse": "1" },
      body: JSON.stringify({ record: { name: dest, bucket_id: PAPERS_BUCKET } }),
      signal: AbortSignal.timeout(PIPELINE_TIMEOUT_MS),
    });
    respOk = resp.ok;
    const text = await resp.text();
    try { parsed = JSON.parse(text); } catch { /* non-JSON */ }
  } catch (err) {
    log(`pipeline call failed for ${row.id}: ${safeMessage((err as Error).message)}`);
  }

  const paperId = isUuid(parsed?.paper_id) ? parsed.paper_id : null;
  if (respOk && paperId && parsed?.success !== false && !parsed?.rejected) {
    await service.from("student_paper_contribution")
      .update({ published_paper_id: paperId, published_at: new Date().toISOString(), publish_detail: null })
      .eq("id", row.id);
    return { status: "PUBLISHED", paper_id: paperId };
  }

  // Not published: drop the orphaned copy so the admin can retry later.
  await service.storage.from(PAPERS_BUCKET).remove([dest]);
  const reason = safeOptionalMessage(parsed?.error) ?? safeOptionalMessage(parsed?.reason) ?? safeOptionalMessage(parsed?.message)
    ?? safeOptionalMessage(parsed?.title) ?? "The paper pipeline did not accept this file. Check Admin → Paper issues.";
  const status = parsed?.issue_code === "duplicate_paper" || parsed?.rejected ? "REJECTED" : "FAILED";
  await service.from("student_paper_contribution").update({ publish_detail: reason.slice(0, 500) }).eq("id", row.id);
  return { status, paper_id: paperId, reason };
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
    const body = await readJsonBody(req);
    return jsonResponse(await publish(service, supabaseUrl, serviceKey, body));
  } catch (err) {
    const requested = (err as any)?.status;
    const status = typeof requested === "number" && [400, 401, 403, 404, 405, 409, 413, 429, 500].includes(requested) ? requested : 500;
    log(`ERROR: ${safeMessage((err as Error).message)}`);
    return jsonResponse({ error: safeMessage((err as Error).message) }, status);
  }
});
