// Admin-triggered re-processing for a paper that failed, without
// requiring a fresh re-upload. Two flavors, chosen by which id the
// caller sends:
//
//   - paper_id set: the question_paper row already exists (extraction
//     failed, or a stalled parse-question-paper trigger) — re-runs
//     parse-question-paper for it.
//   - storage_path set, no paper_id: the failure happened *before* a
//     question_paper row was ever created (e.g. "upload_failed" — the
//     PDF's own metadata couldn't be read). The file is still sitting
//     in the bucket, so this re-runs handle-paper-upload against that
//     same storage path, exactly as if the file had just landed there.
//
// Only admins may call this (checked via app_user.is_admin, same pattern
// as get-payment-query-attachment-url) — handle-paper-upload/
// parse-question-paper themselves have no caller check because they're
// normally only ever invoked internally (storage webhook / each other)
// with the service-role key, so this function is the gate for the new
// "Retry" button in the admin UI.
//
// Deploy: supabase functions deploy retry-paper-processing
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "question-papers";

function httpError(status: number, message: string) {
  // deno-lint-ignore no-explicit-any
  const err: any = new Error(message);
  err.status = status;
  return err;
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(500, "Server misconfigured: missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");

    const db = createClient(supabaseUrl, serviceRoleKey);

    const { data: profile, error: profileError } = await db
      .from("app_user")
      .select("is_admin")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (profileError) throw httpError(500, profileError.message);
    if (!profile?.is_admin) throw httpError(403, "Admin access required");

    let body: any;
    try {
      body = await req.json();
    } catch {
      throw httpError(400, "Invalid request body");
    }

    const paperId = typeof body?.paper_id === "string" ? body.paper_id : null;
    const storagePathInput = typeof body?.storage_path === "string" ? body.storage_path : null;
    const issueId = typeof body?.issue_id === "string" ? body.issue_id : null;
    if (!paperId && !storagePathInput) {
      throw httpError(400, "paper_id or storage_path is required");
    }

    async function resolveIssue() {
      if (!issueId) return;
      // Superseded by this fresh attempt — clear it off the outstanding
      // queue now so it doesn't linger if the retry succeeds. A new issue
      // row is recorded automatically if it fails again.
      await db
        .from("paper_processing_issue")
        .update({ resolved_at: new Date().toISOString() })
        .eq("id", issueId)
        .is("resolved_at", null);
    }

    // ── Flavor 1: question_paper row already exists ──────────────
    if (paperId) {
      const { data: paper, error: paperErr } = await db
        .from("question_paper")
        .select("id, storage_path, file_name, processing_status")
        .eq("id", paperId)
        .maybeSingle();
      if (paperErr) throw httpError(500, paperErr.message);
      if (!paper) throw httpError(404, "Question paper not found");
      if (!paper.storage_path) {
        throw httpError(400, "This paper has no stored file path on record, so it can't be re-processed.");
      }
      if (paper.processing_status === "processing") {
        throw httpError(409, "This paper is already being processed — wait for it to finish before retrying.");
      }

      const { data: urlData } = db.storage.from(BUCKET).getPublicUrl(paper.storage_path);
      const pdfUrl = urlData?.publicUrl ?? null;

      // claim_question_paper_for_processing (called inside parse-question-paper)
      // only accepts 'pending'/'failed' — reset here so a retry works
      // regardless of whether this paper previously failed outright or
      // "completed" with some pages flagged (page_extraction_blocked).
      const { error: resetErr } = await db
        .from("question_paper")
        .update({ processing_status: "pending", processing_error: null })
        .eq("id", paperId);
      if (resetErr) throw httpError(500, resetErr.message);

      await resolveIssue();

      const triggerResp = await fetch(`${supabaseUrl}/functions/v1/parse-question-paper`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          paper_id: paperId,
          storage_path: paper.storage_path,
          pdf_url: pdfUrl,
        }),
      });

      let triggerResult: any;
      try {
        triggerResult = await triggerResp.json();
      } catch (parseErr) {
        triggerResult = { success: false, error: `Non-JSON response: ${(parseErr as Error).message}` };
      }

      if (!triggerResp.ok || triggerResult?.success === false) {
        throw httpError(502, triggerResult?.error ?? "Re-processing failed to start.");
      }

      return jsonResponse({ success: true, paper_id: paperId, result: triggerResult });
    }

    // ── Flavor 2: failed before a question_paper row existed ──────
    // (e.g. "upload_failed" — Gemini/metadata read failed on the PDF
    // itself). The file is still in the bucket; re-run the whole
    // upload pipeline against it, same as a fresh webhook delivery.
    const { data: exists, error: existsErr } = await db.storage
      .from(BUCKET)
      .list(storagePathInput!.split("/").slice(0, -1).join("/") || undefined, {
        search: storagePathInput!.split("/").pop(),
      });
    if (existsErr) throw httpError(500, existsErr.message);
    if (!exists || exists.length === 0) {
      throw httpError(404, "This file is no longer in storage — it may need to be re-uploaded.");
    }

    await resolveIssue();

    const triggerResp = await fetch(`${supabaseUrl}/functions/v1/handle-paper-upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({ name: storagePathInput, bucket_id: BUCKET }),
    });

    let triggerResult: any;
    try {
      triggerResult = await triggerResp.json();
    } catch (parseErr) {
      triggerResult = { success: false, error: `Non-JSON response: ${(parseErr as Error).message}` };
    }

    if (!triggerResp.ok || triggerResult?.success === false) {
      throw httpError(502, triggerResult?.error ?? triggerResult?.reason ?? "Re-processing failed to start.");
    }

    return jsonResponse({ success: true, storage_path: storagePathInput, result: triggerResult });
  } catch (err) {
    const status = typeof (err as any)?.status === "number" ? (err as any).status : 500;
    const message = err instanceof Error ? err.message : "Could not retry this paper.";
    return jsonResponse({ success: false, error: message }, status);
  }
});
