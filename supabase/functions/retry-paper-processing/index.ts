// Admin-triggered re-processing for a paper that failed, without
// requiring a fresh re-upload. Two flavors, chosen by which id the
// caller sends:
//
//   - paper_id set: the question_paper row already exists (extraction
//     failed) — re-runs parse-question-paper for it.
//   - storage_path set, no paper_id: the failure happened *before* a
//     question_paper row was ever created (e.g. "upload_failed" — the
//     PDF's own metadata couldn't be read). A matching unresolved failed
//     issue is required; the file is still sitting in the bucket.
//
// Only admins may call this. Successful completion never re-queues
// processing/completed papers, nor bypasses a paper row using its path.
//
// Deploy: supabase functions deploy retry-paper-processing
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "question-papers";
const PIPELINE_TIMEOUT_MS = 300_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REQUEST_BYTES = 64 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
interface IssueClaim { id: string; claimedAt: string }
// One paper per request. Per-isolate admission prevents piled-up work;
// DB/issue reservations below also stop cross-instance duplicate claims
// of the SAME paper. Parser slots remain the global extraction-work cap.
let activeRetries = 0;

function httpError(status: number, message: string) {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}

function safeMessage(message: string): string {
  return message.replace(/((?:api[_-]?key|token|authorization)\s*[=:]\s*)[^\s&,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").slice(0, 400);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function validateStoragePath(path: unknown): string {
  if (typeof path !== "string" || !path || path.length > 1024 || path.startsWith("/") ||
      /[\x00-\x1f\x7f\\%]/.test(path)) {
    throw httpError(400, "Invalid storage path");
  }
  const parts = path.split("/");
  if (parts.length < 5 || parts.some((part) => !part || part === "." || part === "..")) {
    throw httpError(400, "Invalid storage path");
  }
  const name = parts[parts.length - 1];
  if (name.length > 255 || !name.toLowerCase().endsWith(".pdf")) throw httpError(400, "Invalid PDF storage path");
  return path;
}

async function readJsonBody(req: Request): Promise<any> {
  const length = Number(req.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_REQUEST_BYTES) throw httpError(413, "Request body is too large");
  if (!req.body) throw httpError(400, "Invalid request body");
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
    throw httpError(400, "Invalid request body");
  } finally {
    reader.releaseLock();
  }
}

async function invokePipeline(url: string, key: string, payload: Record<string, unknown>): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PIPELINE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
      await response.body?.cancel();
      throw httpError(502, "The processing pipeline returned an oversized response");
    }
    let text = "";
    let size = 0;
    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_RESPONSE_BYTES) {
            await reader.cancel();
            throw httpError(502, "The processing pipeline returned an oversized response");
          }
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
      } finally {
        reader.releaseLock();
      }
    }
    let result: any;
    try { result = JSON.parse(text); } catch { throw httpError(502, "The processing pipeline returned an invalid response"); }
    if (!response.ok || result?.success === false) throw httpError(502, "Could not re-queue this paper; inspect its processing issue");
    if (result?.paper_id != null && !isUuid(result.paper_id)) throw httpError(502, "The processing pipeline returned an invalid paper identifier");
    return { success: true, paper_id: result?.paper_id ?? null };
  } catch (err) {
    if ((err as any)?.status) throw err;
    throw httpError(503, controller.signal.aborted ? "The processing pipeline timed out" : "Could not reach the processing pipeline");
  } finally {
    clearTimeout(timeout);
  }
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  let reserved = false;
  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) throw httpError(500, "Server misconfigured");

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!/^Bearer\s+\S+$/i.test(authHeader)) throw httpError(401, "Sign in required");
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Invalid or expired session");

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await db
      .from("app_user").select("is_admin").eq("id", userData.user.id).maybeSingle();
    if (profileError) throw httpError(500, "Could not verify admin access");
    if (!profile?.is_admin) throw httpError(403, "Admin access required");

    let body: any;
    body = await readJsonBody(req);
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw httpError(400, "Invalid request body");
    if (body.paper_id != null && !isUuid(body.paper_id)) throw httpError(400, "paper_id must be a UUID");
    if (body.issue_id != null && !isUuid(body.issue_id)) throw httpError(400, "issue_id must be a UUID");
    const paperId: string | null = body.paper_id ?? null;
    const storagePathInput = body.storage_path == null ? null : validateStoragePath(body.storage_path);
    const issueId: string | null = body.issue_id ?? null;
    if (!paperId && !storagePathInput) throw httpError(400, "paper_id or storage_path is required");
    if (paperId && storagePathInput) throw httpError(400, "Send paper_id or storage_path, not both");

    if (activeRetries >= 1) throw httpError(429, "Too many retries are in progress; try again shortly");
    activeRetries++;
    reserved = true;

    // A unique timestamp update is the claim for an upload-stage issue.
    // This works across Edge isolates without changing the database schema.
    async function claimIssue(path: string): Promise<IssueClaim> {
      let query = db.from("paper_processing_issue")
        .select("id, question_paper_id")
        .eq("storage_path", path).is("resolved_at", null).eq("outcome", "failed");
      if (issueId) query = query.eq("id", issueId);
      const { data: rows, error: issueError } = await query.order("created_at", { ascending: false }).limit(1);
      if (issueError) throw httpError(500, "Could not check the processing issue");
      const issue = rows?.[0];
      if (!issue) throw httpError(issueId ? 404 : 409, "No matching failed processing issue");
      if (issue.question_paper_id) throw httpError(409, "Retry this paper using its paper_id");
      const claimedAt = new Date().toISOString();
      const { data: claimed, error: claimError } = await db.from("paper_processing_issue")
        .update({ resolved_at: claimedAt }).eq("id", issue.id).is("resolved_at", null)
        .select("id");
      if (claimError) throw httpError(500, "Could not reserve the processing issue");
      if (!claimed?.length) throw httpError(409, "This issue is already being retried");
      return { id: issue.id, claimedAt };
    }

    async function restoreIssue(claim: IssueClaim | null) {
      if (!claim) return;
      const { error } = await db.from("paper_processing_issue")
        .update({ resolved_at: null }).eq("id", claim.id).eq("resolved_at", claim.claimedAt);
      if (error) console.error("[retry-paper] Could not restore the outstanding issue");
    }

    // Flavor 1: the existing paper must explicitly be in failed state.
    if (paperId) {
      const { data: paper, error: paperErr } = await db.from("question_paper")
        .select("id, storage_path, file_name, processing_status, processing_error, updated_at")
        .eq("id", paperId).maybeSingle();
      if (paperErr) throw httpError(500, "Could not load the question paper");
      if (!paper) throw httpError(404, "Question paper not found");
      if (!paper.storage_path || validateStoragePath(paper.storage_path) !== paper.storage_path) {
        throw httpError(400, "This paper has no valid stored file path on record");
      }
      // A paper stuck in "processing" (worker timed out or was killed) is
      // retryable once its claim is older than the parse-slot window.
      const stuckBefore = new Date(Date.now() - 10 * 60_000).toISOString();
      const isStuck = paper.processing_status === "processing" && String(paper.updated_at ?? "") < stuckBefore;
      if (paper.processing_status !== "failed" && !isStuck) throw httpError(409, "Only failed papers can be retried");

      const issueClaim = issueId ? await claimIssue(paper.storage_path) : null;
      const { data: resetRows, error: resetErr } = await db.from("question_paper")
        .update({ processing_status: "pending", processing_error: null })
        .eq("id", paperId).eq("processing_status", paper.processing_status).select("id");
      if (resetErr) {
        await restoreIssue(issueClaim);
        throw httpError(500, "Could not reserve the paper for retry");
      }
      if (!resetRows?.length) {
        await restoreIssue(issueClaim);
        throw httpError(409, "This paper is no longer eligible for retry");
      }

      let triggerResult: any;
      try {
        const { data: urlData, error: urlError } = db.storage.from(BUCKET).getPublicUrl(paper.storage_path);
        if (urlError) throw httpError(500, "Could not resolve the stored paper URL");
        triggerResult = await invokePipeline(`${supabaseUrl}/functions/v1/parse-question-paper`, serviceRoleKey, {
          paper_id: paperId,
          storage_path: paper.storage_path,
          pdf_url: urlData?.publicUrl ?? null,
        });
      } catch (err) {
        const { error: rollbackError } = await db.from("question_paper")
          .update({ processing_status: paper.processing_status, processing_error: paper.processing_error })
          .eq("id", paperId).eq("processing_status", "pending");
        if (rollbackError) console.error("[retry-paper] Could not restore failed processing state");
        await restoreIssue(issueClaim);
        throw err;
      }

      return jsonResponse({ success: true, paper_id: paperId, result: triggerResult });
    }

    // Flavor 2: failed before a question_paper row existed. Require the
    // server-side issue, not an arbitrary client-supplied bucket path.
    const storagePath = storagePathInput!;
    const issueClaim = await claimIssue(storagePath);
    const { data: exists, error: existsErr } = await db.storage.from(BUCKET)
      .list(storagePath.split("/").slice(0, -1).join("/"), { search: storagePath.split("/").pop()! });
    if (existsErr) {
      await restoreIssue(issueClaim);
      throw httpError(500, "Could not check the stored PDF");
    }
    if (!exists?.some((object) => object.name === storagePath.split("/").pop())) {
      await restoreIssue(issueClaim);
      throw httpError(404, "This file is no longer in storage — it may need to be re-uploaded.");
    }

    let triggerResult: any;
    try {
      triggerResult = await invokePipeline(`${supabaseUrl}/functions/v1/handle-paper-upload`, serviceRoleKey, {
        name: storagePath, bucket_id: BUCKET,
      });
    } catch (err) {
      await restoreIssue(issueClaim);
      throw err;
    }

    return jsonResponse({ success: true, storage_path: storagePath, result: triggerResult });
  } catch (err) {
    const requestedStatus = (err as any)?.status;
    const status = typeof requestedStatus === "number" && [400, 401, 403, 404, 405, 409, 413, 429, 500, 502, 503].includes(requestedStatus) ? requestedStatus : 500;
    const message = err instanceof Error ? err.message : "Could not retry this paper.";
    console.error(`[retry-paper] ${new Date().toISOString()} request failed (${status}): ${safeMessage(message)}`);
    return jsonResponse({ success: false, error: safeMessage(status >= 500 ? "Could not retry this paper; inspect its processing issue" : message) }, status);
  } finally {
    if (reserved) activeRetries--;
  }
});
