import { createClient } from "npm:@supabase/supabase-js";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { loadAiSettings, thinkingConfigFor } from "../_shared/ai-settings.ts";
import { resolveHeaderModels } from "../_shared/ai-auto.ts";

const BUCKET = "student-paper-contributions";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PDF_PAGES = 40;
const MODEL_TIMEOUT_MS = 45_000;
const MAX_MODEL_RESPONSE_BYTES = 64 * 1024;
let MODEL = Deno.env.get("GEMINI_METADATA_MODEL") ?? "gemini-4-hydrogen";
let MODELS: string[] = [MODEL];
function modelForAttempt(attempt: number): string {
	return MODELS[Math.min(Math.max(attempt, 0), MODELS.length - 1)] ?? MODEL;
}
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
	super(message);
	this.status = status;
  }
}

interface HeaderMetadata {
  subject_name: string | null;
  subject_code: string | null;
  program: string | null;
  semester: string | number | null;
  scheme_name: string | null;
  exam_year: number | null;
  exam_session: string | null;
  exam_variant: string | null;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
	status,
	headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function normalizeText(value: unknown): string {
  return String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function normalizeSemester(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  const normalized = normalizeText(value);
  const numeric = normalized.match(/\b(10|[1-9])\b/);
  if (numeric) return Number(numeric[1]);
  const words: Record<string, number> = {
	first: 1, one: 1, i: 1, second: 2, two: 2, ii: 2, third: 3, three: 3, iii: 3,
	fourth: 4, four: 4, iv: 4, fifth: 5, five: 5, v: 5, sixth: 6, six: 6, vi: 6,
	seventh: 7, seven: 7, vii: 7, eighth: 8, eight: 8, viii: 8, ninth: 9, nine: 9, ix: 9,
	tenth: 10, ten: 10, x: 10,
  };
  return words[normalized] ?? normalized.split(" ").reverse().map((token) => words[token]).find(Number.isInteger) ?? null;
}

const SESSION_MAP: Record<string, string> = {
  jan: "JAN", january: "JAN", feb: "FEB", february: "FEB", mar: "MAR", march: "MAR",
  apr: "APR", april: "APR", may: "MAY", jun: "JUN", june: "JUN", jul: "JUL", july: "JUL",
  aug: "AUG", august: "AUG", sep: "SEP", september: "SEP", oct: "OCT", october: "OCT",
  nov: "NOV", november: "NOV", dec: "DEC", december: "DEC",
};

function normalizeSession(value: string): string | null {
  const firstToken = value.trim().toLowerCase().split(/[\/\-\s]+/)[0].replace(/[^a-z]/g, "");
  return SESSION_MAP[firstToken] ?? null;
}

function resolveSessionYear(rawSession: string, sessionCode: string, fallbackYear: number): number {
  for (const segment of rawSession.split(/[\/]+/)) {
    const month = segment.trim().toLowerCase().replace(/[^a-z]/g, "");
    if (SESSION_MAP[month] !== sessionCode) continue;
    const year = segment.match(/\b(19|20|21)\d{2}\b/);
    if (year) return Number(year[0]);
  }
  return fallbackYear;
}

function normalizeExamVariant(value: unknown): string {
  const normalized = normalizeText(value).replace(/[^a-z]/g, "");
  if (!normalized || normalized === "regular" || normalized === "na" || normalized === "none") return "REGULAR";
  if (normalized.includes("makeup")) return "MAKEUP";
  if (normalized.includes("supplementary") || normalized.includes("supple")) return "SUPPLEMENTARY";
  if (normalized.includes("revaluation") || normalized.includes("reval")) return "REVALUATION";
  if (normalized.includes("summer")) return "SUMMER";
  return "REGULAR";
}

function subjectNamesMatch(expected: string, actual: string): boolean {
  const ignored = new Set(["and", "the", "of", "for", "with", "in", "to", "a", "an", "subject", "paper"]);
  const expectedTokens = new Set(normalizeText(expected).split(" ").filter((token) => token.length > 1 && !ignored.has(token)));
  const actualTokens = new Set(normalizeText(actual).split(" ").filter((token) => token.length > 1 && !ignored.has(token)));
  if (!expectedTokens.size || !actualTokens.size) return false;
  const overlap = [...expectedTokens].filter((token) => actualTokens.has(token)).length;
  return overlap / Math.min(expectedTokens.size, actualTokens.size) >= 0.6;
}

function parseHeaderResponse(text: unknown): unknown {
  if (typeof text !== "string" || !text.trim()) {
    throw new HttpError(422, "AI returned no readable header details. Try another scan or a clearer first page.");
  }
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        throw new HttpError(422, "AI returned unreadable header details. Try another scan or a clearer first page.");
      }
    }
    throw new HttpError(422, "AI returned unreadable header details. Try another scan or a clearer first page.");
  }
}

function parseMetadata(value: unknown): HeaderMetadata {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(422, "AI returned unreadable header details. Try another scan or a clearer first page.");
  const row = value as Record<string, unknown>;
  const year = typeof row.exam_year === "number" ? row.exam_year : Number.parseInt(String(row.exam_year ?? ""), 10);
  return {
	subject_name: typeof row.subject_name === "string" && row.subject_name.trim() ? row.subject_name.trim().slice(0, 200) : null,
	subject_code: typeof row.subject_code === "string" && row.subject_code.trim() ? row.subject_code.trim().slice(0, 50) : null,
	program: typeof row.program === "string" && row.program.trim() ? row.program.trim().slice(0, 50) : null,
	semester: typeof row.semester === "string" || typeof row.semester === "number" ? row.semester : null,
	scheme_name: typeof row.scheme_name === "string" && row.scheme_name.trim() ? row.scheme_name.trim().slice(0, 100) : null,
	exam_year: Number.isInteger(year) && year >= 1990 && year <= 2100 ? year : null,
	exam_session: typeof row.exam_session === "string" && row.exam_session.trim() ? row.exam_session.trim().slice(0, 40) : null,
	exam_variant: typeof row.exam_variant === "string" && row.exam_variant.trim() ? row.exam_variant.trim().slice(0, 50) : null,
  };
}

// Same rule as admin-import-papers / publish-contribution: 1B.. -> 2025,
// B.. -> 2022, two-digit prefixes (14/17/18/21..) -> 20XX.
function schemeYearFromCode(code: string | null | undefined): number | null {
  const raw = String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!raw) return null;
  const c = /^[IL]B[A-Z]/.test(raw) ? "1" + raw.slice(1) : raw;
  if (/^1B[A-Z]{2,5}\d/.test(c)) return 2025;
  // 2022 codes are letter-first (BCS401, BMATS101, BCHEM102, BESCK104E...).
  // Older VTU schemes used digit-first codes (17CS51, 14MAT11), so a
  // letter-first code that is not a 1B code is 2022.
  if (/^B[A-Z]/.test(c)) return 2022;
  const m = c.match(/^(\d{2})/);
  if (m) {
	const n = parseInt(m[1], 10);
	return n >= 10 && n <= 30 ? 2000 + n : null;
  }
  return null;
}

function schemeYearFromSchemeRow(row: any): number {
  return Number(String(row?.year_start ?? row?.name ?? "").match(/\b(19|20)\d{2}\b/)?.[0] ?? 0);
}

async function extractHeader(fileBytes: Uint8Array): Promise<HeaderMetadata> {
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) throw new HttpError(500, "Paper header analysis is not configured.");
  let firstPageBytes: Uint8Array;
  try {
	const sourcePdf = await PDFDocument.load(fileBytes);
	if (sourcePdf.getPageCount() < 1) throw new Error("PDF contains no pages");
	if (sourcePdf.getPageCount() > MAX_PDF_PAGES) {
	  throw new HttpError(400, `PDF files must contain no more than ${MAX_PDF_PAGES} pages.`);
	}
	const headerPdf = await PDFDocument.create();
	const [firstPage] = await headerPdf.copyPages(sourcePdf, [0]);
	headerPdf.addPage(firstPage);
	firstPageBytes = await headerPdf.save();
  } catch (error) {
	if (error instanceof HttpError) throw error;
	throw new HttpError(400, "Could not read the PDF. Choose an unencrypted, valid question paper.");
  }
  const chunks: string[] = [];
  for (let offset = 0; offset < firstPageBytes.length; offset += 0x8000) {
	chunks.push(String.fromCharCode(...firstPageBytes.subarray(offset, offset + 0x8000)));
  }
  const requestBody = JSON.stringify({
	  contents: [{ parts: [
		{ text: `Visually inspect the first page of the attached question-paper PDF and read only its exam header, including scanned or image-based text. Return one JSON object only with these keys: subject_name, subject_code, program, semester, scheme_name, exam_year, exam_session, exam_variant. Copy visible values as printed; normalize semester and year only when unambiguous. Use null only for an individual field that is missing or unreadable; do not make every field null just because some fields are unclear. Do not infer missing values, decide whether the paper is unique, or extract/return question contents. For exam_variant, return the printed label or "REGULAR" only when the header clearly indicates a regular exam.` },
		{ inline_data: { mime_type: "application/pdf", data: btoa(chunks.join("")) } },
	  ] }],
	  generationConfig: { responseMimeType: "application/json", temperature: 0, ...thinkingConfigFor(MODEL, "low"), maxOutputTokens: 4096 },
  });
  let responseData: Uint8Array | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
	try {
	  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelForAttempt(attempt)}:generateContent`, {
		method: "POST",
		headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
		body: requestBody,
		signal: controller.signal,
	  });
	  if (!response.body) throw new Error("Model response has no body");
	  const reader = response.body.getReader();
	  const responseChunks: Uint8Array[] = [];
	  let size = 0;
	  try {
		while (true) {
		  const { done, value } = await reader.read();
		  if (done) break;
		  size += value.byteLength;
		  if (size > MAX_MODEL_RESPONSE_BYTES) {
			await reader.cancel();
			throw new HttpError(502, "AI returned oversized header details. Please try a clearer first page.");
		  }
		  responseChunks.push(value);
		}
	  } finally {
		reader.releaseLock();
	  }
	  responseData = new Uint8Array(size);
	  let offset = 0;
	  for (const chunk of responseChunks) {
		responseData.set(chunk, offset);
		offset += chunk.byteLength;
	  }
	  if (!response.ok) {
		console.error("Gemini header extraction failed", response.status, size);
		if (attempt === 0 && [429, 500, 502, 503, 504].includes(response.status)) continue;
		throw new HttpError(response.status === 429 ? 429 : 502, "Could not analyze the paper header right now. Please try again later.");
	  }
	  break;
	} catch (error) {
	  if (error instanceof HttpError) throw error;
	  if (controller.signal.aborted) throw new HttpError(504, "Header analysis timed out. Please try again later.");
	  if (attempt === 1) throw new HttpError(502, "Could not analyze the paper header right now. Please try again later.");
	} finally {
	  clearTimeout(timeout);
	}
  }
  if (!responseData) throw new HttpError(502, "Could not analyze the paper header right now. Please try again later.");
  let result: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
	result = JSON.parse(new TextDecoder().decode(responseData));
  } catch {
	throw new HttpError(422, "AI returned unreadable header details. Try another scan or a clearer first page.");
  }
  const text = result?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
  return parseMetadata(parseHeaderResponse(text));
}

/** Store the uploaded PDF once per request. Upsert so a retry of the same
 *  request simply replaces it. */
async function storeFile(db: ReturnType<typeof createClient>, uploaderId: string, requestId: string, bytes: Uint8Array) {
  const storagePath = `${uploaderId}/${requestId}.pdf`;
  const { error } = await db.storage.from(BUCKET).upload(storagePath, new Blob([bytes], { type: "application/pdf" }), {
	contentType: "application/pdf", cacheControl: "3600", upsert: true,
  });
  if (error) throw new HttpError(500, "Could not securely upload your paper. Please try again.");
  return storagePath;
}

/** The duplicate branch of finalize_student_paper_contribution leaves
 *  storage_path NULL; attach the stored file afterwards. */
async function attachFileToContribution(db: ReturnType<typeof createClient>, uploaderId: string, requestId: string, storagePath: string) {
  const { error } = await db.from("student_paper_contribution").update({ storage_path: storagePath })
	.eq("uploader_id", uploaderId).eq("idempotency_key", requestId);
  if (error) console.error("Could not attach stored file to contribution", error.message);
}

async function recordFailure(db: ReturnType<typeof createClient>, params: {
  uploaderId: string; requestId: string; aliasId: string | null; branchId: string; schemeId: string;
  semester: number; customSubjectName: string | null; fileName: string;
  fileHash: string; metadata: HeaderMetadata | Record<string, never>; message: string;
  storagePath?: string | null;
}) {
  const failure = {
	subject_alias_id: params.aliasId,
	branch_id: params.branchId,
	scheme_id: params.schemeId,
	semester: params.semester,
	custom_subject_name: params.customSubjectName,
	file_name: params.fileName.slice(0, 255),
    // The PDF is always stored, so an admin can review/delete failed submissions too.
    storage_path: params.storagePath ?? null,
	file_hash: params.fileHash,
	extracted_metadata: params.metadata,
	status: "failed",
	failure_detail: params.message.slice(0, 1000),
	credits_awarded: 0,
  };
  const { data: previous, error: previousError } = await db.from("student_paper_contribution")
	.select("id,status")
	.eq("uploader_id", params.uploaderId)
	.eq("idempotency_key", params.requestId)
	.maybeSingle();
  if (previousError) {
	console.error("Could not inspect paper contribution before recording failure", previousError.message);
	return;
  }
  if (["accepted", "pending", "duplicate", "rejected"].includes(previous?.status)) return;
  const result = previous
	? await db.from("student_paper_contribution").update(failure).eq("id", previous.id).eq("status", "failed")
	: await db.from("student_paper_contribution").insert({ ...failure, uploader_id: params.uploaderId, idempotency_key: params.requestId });
  if (result.error) console.error("Could not record paper contribution failure", result.error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return jsonResponse({ error: "Server configuration is incomplete." }, 500);
  if (!authHeader?.startsWith("Bearer ")) return jsonResponse({ error: "Sign in required." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return jsonResponse({ error: "Sign in required." }, 401);
  const uploaderId = userData.user.id;
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const header = resolveHeaderModels(await loadAiSettings(db));
    MODELS = header.models;
    MODEL = header.models[0];
  } catch (err) {
    console.warn(`[ai-settings] header read model default kept: ${(err as Error).message}`);
  }

  let requestId = "";
  let aliasId = "";
  let branchId = "";
  let schemeId = "";
  let selectedSemester = 0;
  let customSubjectName: string | null = null;
  let fileName = "question-paper.pdf";
  let fileHash = "";
  let metadata: HeaderMetadata | Record<string, never> = {};
  let storagePath: string | null = null;
  let uploaded = false;

  try {
	const form = await req.formData();
	const file = form.get("file");
	requestId = String(form.get("requestId") ?? "");
	aliasId = String(form.get("subjectAliasId") ?? "");
	branchId = String(form.get("branchId") ?? "");
	schemeId = String(form.get("schemeId") ?? "");
	selectedSemester = Number(form.get("semester") ?? 0);
	customSubjectName = String(form.get("customSubjectName") ?? "").trim() || null;
	if (!(file instanceof File) || file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) {
	  throw new HttpError(400, "Choose a valid PDF question paper.");
	}
	if (file.size === 0) throw new HttpError(400, "Choose a non-empty PDF question paper.");
	if (file.size > MAX_FILE_BYTES) throw new HttpError(413, "The PDF is larger than 25 MB. Choose a smaller question paper.");
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
	  throw new HttpError(400, "Invalid upload request. Please select the file again.");
	}
	const isCustomSubject = aliasId === "__custom__";
	aliasId = isCustomSubject ? "" : aliasId;
	if ((!isCustomSubject && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(aliasId))
	  || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(branchId)
	  || (schemeId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(schemeId))
	  || !Number.isInteger(selectedSemester) || selectedSemester < 1 || selectedSemester > 10) {
	  throw new HttpError(400, "Select a valid subject and academic context.");
	}
	if (customSubjectName && customSubjectName.length > 200) {
	  throw new HttpError(400, "Subject name must be 200 characters or fewer.");
	}
	fileName = file.name.split(/[\\/]/).pop() || "question-paper.pdf";

	const { data: previous, error: previousError } = await db.from("student_paper_contribution")
	  .select("id,status,credits_awarded,subject_alias_id,file_hash,branch_id,scheme_id,semester,custom_subject_name")
	  .eq("uploader_id", uploaderId)
	  .eq("idempotency_key", requestId)
	  .maybeSingle();
	if (previousError) throw new HttpError(500, "Could not verify this upload request.");
	if (previous && (previous.subject_alias_id !== (aliasId || null) || previous.branch_id !== branchId
	  || (schemeId && previous.scheme_id !== schemeId) || Number(previous.semester) !== selectedSemester
	  || (customSubjectName && String(previous.custom_subject_name ?? "").toLowerCase() !== customSubjectName.toLowerCase()))) {
	  throw new HttpError(409, "This upload request was already used for another subject.");
	}
	const { data: settings, error: settingsError } = await db.from("paper_contribution_settings")
	  .select("enabled,credits_per_paper")
	  .eq("id", 1)
	  .single();
	if (settingsError) throw new HttpError(500, "Could not verify paper contribution settings.");
	if (!settings.enabled) throw new HttpError(403, "Paper contributions are not available right now.");

	const { data: branch, error: branchError } = await db.from("branch")
	  .select("id,program_id,is_active")
	  .eq("id", branchId)
	  .maybeSingle();
	if (branchError) throw new HttpError(500, "Could not verify the selected branch.");
	if (!branch?.is_active) throw new HttpError(400, "The selected branch is no longer available.");
	// The scheme is no longer chosen by the student. A scheme id may still be
	// sent (older clients) and is used only as a fallback when the printed
	// subject code cannot be read; the header decides otherwise.
	let scheme: { id: string; name: string; year_start: number | string | null; university_id: string } | null = null;
	if (schemeId) {
	  const { data: schemeRow, error: schemeError } = await db.from("scheme")
		.select("id,name,year_start,university_id,program_id,is_active")
		.eq("id", schemeId)
		.maybeSingle();
	  if (schemeError) throw new HttpError(500, "Could not verify the selected scheme.");
	  if (schemeRow && schemeYearFromSchemeRow(schemeRow) >= 2021) scheme = schemeRow;
	}
	let alias = null;
	if (aliasId) {
	  const { data: aliasData, error: aliasError } = await db.from("subject_alias")
		.select("id,semester,scheme:scheme_id(id,name,year_start,university_id,program_id,is_active),subject:subject_id(id,full_name,canonical_name,branch_id,is_active)")
		.eq("id", aliasId)
		.maybeSingle();
	  if (aliasError) throw new HttpError(500, "Could not verify the selected subject.");
	  // is_active on the subject only marks whether the subject itself is
	  // offered; the alias' scheme must simply be a current one (2021+).
	  if (!aliasData || !aliasData.subject?.is_active || !aliasData.scheme || schemeYearFromSchemeRow(aliasData.scheme) < 2021) {
		throw new HttpError(400, "The selected subject is no longer available.");
	  }
	  alias = aliasData;
	  // The alias already identifies the scheme; use it until the printed
	  // subject code (if readable) resolves the scheme from the paper.
	  if (!schemeId && alias.scheme?.id) schemeId = alias.scheme.id;
	  if (Number(alias.semester) !== selectedSemester) {
		throw new HttpError(400, "The selected subject does not match your academic context.");
	  }
	}
	const { data: program, error: programError } = await db.from("program")
	  .select("id,code,name,university_id,is_active")
	  .eq("id", branch.program_id)
	  .maybeSingle();
	if (programError) throw new HttpError(500, "Could not verify the selected program.");
	if (!program?.is_active) throw new HttpError(400, "The selected academic details do not match.");
	if (scheme && scheme.university_id !== program.university_id) throw new HttpError(400, "The selected academic details do not match.");
	const subjectNameExpected = alias?.subject.full_name ?? customSubjectName;

	const bytes = new Uint8Array(await file.arrayBuffer());
	if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
	  throw new HttpError(400, "The selected file is not a valid PDF.");
	}
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	fileHash = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
	if (previous?.file_hash && previous.file_hash !== fileHash) throw new HttpError(409, "Choose the same PDF to retry this upload request.");
	if (previous && previous.status !== "failed") return jsonResponse({ status: previous.status, creditsAwarded: previous.credits_awarded, replay: true });

	// Store the PDF up front: accepted, pending, duplicate AND failed
	// submissions all keep their file for admin review / deletion.
	storagePath = await storeFile(db, uploaderId, requestId, bytes);
	uploaded = true;

	let exactContribution = null;
	if (aliasId) {
	  let hashQuery = db.from("student_paper_contribution").select("id")
		.eq("branch_id", branchId).eq("semester", selectedSemester);
	  if (schemeId) hashQuery = hashQuery.eq("scheme_id", schemeId);
	  const { data, error: hashError } = await hashQuery
		.eq("subject_alias_id", aliasId).eq("file_hash", fileHash).in("status", ["accepted", "pending"]).maybeSingle();
	  if (hashError) throw new HttpError(500, "Could not check for duplicate papers.");
	  exactContribution = data;
	}
	let exactPaper = null;
	if (aliasId) {
	  const { data, error: paperHashError } = await db.from("question_paper").select("id")
		.eq("subject_alias_id", aliasId).eq("file_hash", fileHash).maybeSingle();
	  if (paperHashError) throw new HttpError(500, "Could not check for duplicate papers.");
	  exactPaper = data;
	}

	if (exactContribution || exactPaper) {
	  const { data: duplicateResult, error: duplicateError } = await db.rpc("finalize_student_paper_contribution", {
		p_uploader_id: uploaderId, p_idempotency_key: requestId, p_subject_alias_id: aliasId || null,
		p_branch_id: branchId, p_scheme_id: schemeId, p_semester: selectedSemester,
	p_custom_subject_name: customSubjectName, p_file_name: fileName, p_storage_path: storagePath,
	p_file_hash: fileHash, p_metadata: {}, p_year: null, p_session: null, p_exam_variant: "REGULAR",
	  });
	  if (duplicateError) throw new HttpError(500, "Could not record the duplicate-paper check.");
	  if (!duplicateResult || !["accepted", "duplicate"].includes(duplicateResult.status)) {
		throw new HttpError(500, "Could not record the duplicate-paper result. Please try again.");
	  }
	  if (duplicateResult.status === "accepted") return jsonResponse({ status: "accepted", creditsAwarded: Number(duplicateResult.credits_awarded), replay: true });
	if (storagePath) await attachFileToContribution(db, uploaderId, requestId, storagePath);
	  return jsonResponse({ status: "duplicate", creditsAwarded: 0, message: "This paper is already available." });
	}

	metadata = await extractHeader(bytes);
	const semester = normalizeSemester(metadata.semester);
	if (!metadata.subject_name || (!isCustomSubject && (!subjectNameExpected || !subjectNamesMatch(subjectNameExpected, metadata.subject_name)))) {
	  throw new HttpError(422, "This paper doesn’t appear to match the selected subject. Check your selection and upload the correct paper.");
	}
	if (isCustomSubject) {
	  customSubjectName = metadata.subject_name;
	  if (previous?.custom_subject_name && String(previous.custom_subject_name).toLowerCase() !== customSubjectName.toLowerCase()) {
		throw new HttpError(409, "The paper header subject changed on retry. Start a new upload.");
	  }
	}
	if (semester == null || semester !== selectedSemester) {
	  throw new HttpError(422, "The semester in the paper header does not match your selected semester.");
	}
	// ── Scheme comes from the subject code printed on the paper ──────────
	const printedSchemeYear = schemeYearFromCode(metadata.subject_code);
	if (printedSchemeYear && printedSchemeYear < 2022) {
	  throw new HttpError(422, `This paper is from the ${printedSchemeYear} scheme. We accept uploads only for the 2022 and 2025 schemes.`);
	}
	const targetSchemeYear = printedSchemeYear ?? schemeYearFromSchemeRow(scheme);
	if (!targetSchemeYear) {
	  throw new HttpError(422, "The subject code could not be read from the paper, so its scheme is unknown. Upload a clearer first page.");
	}
	const { data: schemeRows, error: schemeLookupError } = await db.from("scheme")
	  .select("id,name,year_start,university_id,program_id,is_active")
	  .eq("program_id", branch.program_id)
	  .eq("year_start", targetSchemeYear)
	  .limit(2);
	if (schemeLookupError) throw new HttpError(500, "Could not verify the paper's scheme.");
	if (!schemeRows?.length) throw new HttpError(422, `We don't have the ${targetSchemeYear} scheme for your program yet, so this paper can't be matched to it.`);
	if (schemeRows.length > 1) throw new HttpError(500, "Several schemes match this year; please contact support.");
	scheme = schemeRows[0];
	if (program.university_id !== scheme.university_id) throw new HttpError(400, "The selected academic details do not match.");
	schemeId = scheme.id;
	if (alias && alias.scheme?.id !== scheme.id) {
	  // Same subject + semester under the paper's scheme? Otherwise the
	  // paper is reviewed as a custom submission for that subject.
	  const { data: altAlias, error: altError } = await db.from("subject_alias")
		.select("id")
		.eq("subject_id", alias.subject.id).eq("scheme_id", scheme.id).eq("semester", selectedSemester)
		.maybeSingle();
	  if (altError) throw new HttpError(500, "Could not match the paper's scheme to the subject.");
	  if (altAlias) alias = { ...alias, id: altAlias.id, scheme };
	  else {
		customSubjectName = customSubjectName ?? alias.subject.full_name ?? alias.subject.canonical_name;
		aliasId = "";
		alias = null;
	  }
	}
	// Common subjects may be taught in several branches; any branch linked
	// through subject_branch (or the subject's primary branch) may contribute.
	if (alias) {
	  const { data: membership, error: membershipError } = await db.from("subject_branch")
		.select("subject_id")
		.eq("subject_id", alias.subject.id)
		.eq("branch_id", branchId)
		.limit(1);
	  if (membershipError) throw new HttpError(500, "Could not verify the selected subject.");
	  if (!membership?.length && alias.subject.branch_id !== branchId) {
		throw new HttpError(400, "The selected subject is not taught in this branch.");
	  }
	}
	const selectedSchemeYear = String(scheme.year_start ?? "").match(/\b(19|20|21)\d{2}\b/)?.[0]
	  ?? scheme.name.match(/\b(19|20|21)\d{2}\b/)?.[0];
	if (metadata.program) {
	  const printedProgram = normalizeText(metadata.program).replace(/[^a-z0-9]/g, "");
	  const selectedProgramNames = [program.code, program.name].filter(Boolean).map((value: string) => normalizeText(value).replace(/[^a-z0-9]/g, ""));
	  const selectedSchemeNames = [scheme.name, String(scheme.year_start ?? "")]
		.filter(Boolean)
		.map((value: string) => normalizeText(value).replace(/[^a-z0-9]/g, ""));
	  const printedSchemeYear = metadata.program.match(/\b(19|20|21)\d{2}\b/)?.[0];
	  const printedSchemeName = normalizeText(metadata.scheme_name).replace(/[^a-z0-9]/g, "");
	  const printedSchemeMetadataYear = metadata.scheme_name?.match(/\b(19|20|21)\d{2}\b/)?.[0];
	  const matchesProgram = selectedProgramNames.some((name) => name && printedProgram.includes(name));
	  const matchesScheme = selectedSchemeNames.some((name) => name && printedProgram.includes(name))
		|| Boolean(printedSchemeYear && selectedSchemeYear && printedSchemeYear === selectedSchemeYear)
		|| Boolean(printedSchemeName && selectedSchemeNames.some((name) => name && printedSchemeName.includes(name)))
		|| Boolean(printedSchemeMetadataYear && selectedSchemeYear && printedSchemeMetadataYear === selectedSchemeYear);
	  if (!matchesProgram && !matchesScheme) {
		throw new HttpError(422, "The program or scheme in the paper header does not match the selected program or scheme.");
	  }
	}
	if (metadata.scheme_name) {
	  const printedSchemeYear = metadata.scheme_name.match(/\b(19|20|21)\d{2}\b/)?.[0];
	  if (printedSchemeYear && selectedSchemeYear && printedSchemeYear !== selectedSchemeYear) {
		throw new HttpError(422, "The scheme in the paper header does not match the selected scheme.");
	  }
	}
	if (!metadata.exam_year || !metadata.exam_session) {
	  throw new HttpError(422, "The exam year or session could not be read. Upload a clearer first page.");
	}

	const examVariant = normalizeExamVariant(metadata.exam_variant);
	const sessionCode = normalizeSession(metadata.exam_session);
	if (!sessionCode) throw new HttpError(422, "The exam session could not be matched to the paper archive.");
	const examYear = resolveSessionYear(metadata.exam_session, sessionCode, metadata.exam_year);
	const normalizedSession = sessionCode;
	let duplicateMetadata = null;
	let duplicateMetadataError = null;
	if (aliasId) {
	  const { data, error } = await db.from("question_paper").select("id")
		.eq("subject_alias_id", aliasId).eq("year", examYear)
		.ilike("session", normalizedSession).ilike("exam_variant", examVariant).maybeSingle();
	  duplicateMetadata = data;
	  duplicateMetadataError = error;
	}
	if (duplicateMetadataError) throw new HttpError(500, "Could not check for duplicate papers.");
	let duplicateSubmissionRequest = db.from("student_paper_contribution").select("id")
	  .eq("branch_id", branchId).eq("semester", selectedSemester);
	if (schemeId) duplicateSubmissionRequest = duplicateSubmissionRequest.eq("scheme_id", schemeId);
	duplicateSubmissionRequest = duplicateSubmissionRequest
	  .eq("year", examYear).ilike("session", normalizedSession).ilike("exam_variant", examVariant).in("status", ["accepted", "pending"]);
	duplicateSubmissionRequest = aliasId
	  ? duplicateSubmissionRequest.eq("subject_alias_id", aliasId)
	  : duplicateSubmissionRequest.is("subject_alias_id", null).eq("custom_subject_name", customSubjectName!);
	const { data: duplicateSubmission, error: duplicateSubmissionError } = await duplicateSubmissionRequest.maybeSingle();
	if (duplicateSubmissionError) throw new HttpError(500, "Could not check for duplicate papers.");
	if (duplicateMetadata || duplicateSubmission) {
	  const { data: duplicateResult, error: duplicateError } = await db.rpc("finalize_student_paper_contribution", {
		p_uploader_id: uploaderId, p_idempotency_key: requestId, p_subject_alias_id: aliasId || null,
		p_branch_id: branchId, p_scheme_id: schemeId, p_semester: selectedSemester,
	p_custom_subject_name: customSubjectName, p_file_name: fileName, p_storage_path: storagePath,
	p_file_hash: fileHash, p_metadata: metadata, p_year: examYear, p_session: normalizedSession, p_exam_variant: examVariant,
	  });
	  if (duplicateError) throw new HttpError(500, "Could not record the duplicate-paper check.");
	  if (!duplicateResult || !["accepted", "duplicate"].includes(duplicateResult.status)) {
		throw new HttpError(500, "Could not record the duplicate-paper result. Please try again.");
	  }
	  if (duplicateResult.status === "accepted") return jsonResponse({ status: "accepted", creditsAwarded: Number(duplicateResult.credits_awarded), replay: true });
	if (storagePath) await attachFileToContribution(db, uploaderId, requestId, storagePath);
	  return jsonResponse({ status: "duplicate", creditsAwarded: 0, message: "This paper is already available." });
	}


	const { data: result, error: finalizeError } = await db.rpc("finalize_student_paper_contribution", {
	  p_uploader_id: uploaderId,
	  p_idempotency_key: requestId,
	  p_subject_alias_id: aliasId || null,
	  p_branch_id: branchId,
	  p_scheme_id: schemeId,
	  p_semester: selectedSemester,
	  p_custom_subject_name: customSubjectName,
	  p_file_name: fileName,
	  p_storage_path: storagePath,
	  p_file_hash: fileHash,
	  p_metadata: metadata,
	  p_year: examYear,
	  p_session: normalizedSession,
	p_exam_variant: examVariant,
  });
  if (finalizeError) throw new HttpError(500, "Could not finalize your contribution. Please try again.");
  if (!result || !["accepted", "pending", "duplicate"].includes(result.status)) {
	throw new HttpError(500, "Could not finalize your contribution correctly. Please try again.");
  }

  if (result.status === "duplicate") {
	if (storagePath) await attachFileToContribution(db, uploaderId, requestId, storagePath);
	  return jsonResponse({ status: "duplicate", creditsAwarded: 0, message: "This paper is already available." });
	}
	if (result.status === "pending") {
	  return jsonResponse({ status: "pending", creditsAwarded: 0, replay: Boolean(result.idempotent_replay) });
	}
	return jsonResponse({ status: "accepted", creditsAwarded: Number(result.credits_awarded), balance: Number(result.balance), replay: Boolean(result.idempotent_replay) });
  } catch (error) {
	const message = error instanceof Error ? error.message : "Paper upload failed. Please try again.";
	// The stored PDF is kept on failure too (admin can review/delete it).
	if (fileHash && branchId && schemeId && selectedSemester) {
	  await recordFailure(db, {
		uploaderId, requestId, aliasId: aliasId || null, branchId, schemeId, semester: selectedSemester,
		customSubjectName, fileName, fileHash, metadata, message, storagePath,
	  });
	}
	const status = error instanceof HttpError ? error.status : 500;
	if (status >= 500) console.error("Student paper contribution failed", status, message.slice(0, 500));
	return jsonResponse({ error: status >= 500 ? "Paper upload could not be completed. Please try again." : message }, status);
  }
});
