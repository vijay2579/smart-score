import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import {
  parsePublicCatalogRequest,
  sanitizePublicBranches,
  sanitizePublicSemesters,
  sanitizePublicSubjects,
  serializePublicCatalogResponse,
  VTU_BE_PROGRAM_ID,
  VTU_UNIVERSITY_ID,
} from "../_shared/public-vtu-catalog.ts";

// Intentional no-login, read-only VTU catalog endpoint (staging deployment authorized).
// Deploy this function only, with:
//   supabase functions deploy public-vtu-catalog --no-verify-jwt
// It exposes catalog labels only; other functions and database policies remain protected.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const db = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

function jsonResponse(body: unknown, status = 200, cache = false) {
  return new Response(serializePublicCatalogResponse(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": cache ? "public, max-age=60, s-maxage=300" : "no-store",
    },
  });
}

async function isVtuBeProgramValid() {
  if (!db) return false;
  const { data, error } = await db
    .from("program")
    .select("id, university_id, is_active")
    .eq("id", VTU_BE_PROGRAM_ID)
    .maybeSingle();
  if (error) throw error;
  return data?.id === VTU_BE_PROGRAM_ID && data.university_id === VTU_UNIVERSITY_ID && data.is_active === true;
}

async function isAllowedVtuBranch(branchId: string) {
  if (!db) return false;
  const { data, error } = await db
    .from("branch")
    .select("id, program_id, is_active, is_common")
    .eq("id", branchId)
    .maybeSingle();
  if (error) throw error;
  return data?.id === branchId && data.program_id === VTU_BE_PROGRAM_ID && data.is_active === true && data.is_common === false;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  if (!db) return jsonResponse({ error: "Public catalog is unavailable." }, 503);

  try {
    const rawBody = await request.text();
    if (rawBody.length > 4096) return jsonResponse({ error: "Catalog request is too large." }, 413);

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid catalog request." }, 400);
    }

    const parsed = parsePublicCatalogRequest(body);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    if (!(await isVtuBeProgramValid())) {
      return jsonResponse({ error: "Public VTU catalog is unavailable." }, 503);
    }

    if (parsed.request.action === "branches") {
      const { data, error } = await db
        .from("branch")
        .select("id, name, code")
        .eq("program_id", VTU_BE_PROGRAM_ID)
        .eq("is_active", true)
        .eq("is_common", false)
        .order("name", { ascending: true })
        .limit(32);
      if (error) throw error;
      return jsonResponse({ data: sanitizePublicBranches(data ?? []) }, 200, true);
    }

    if (!(await isAllowedVtuBranch(parsed.request.branchId))) {
      return jsonResponse({ error: "That branch is not in the public VTU catalog." }, 404);
    }

    if (parsed.request.action === "semesters") {
      const { data, error } = await db.rpc("get_subject_semester_options", {
        p_branch_id: parsed.request.branchId,
        p_program_id: VTU_BE_PROGRAM_ID,
      });
      if (error) throw error;
      return jsonResponse({ data: sanitizePublicSemesters(data ?? []) }, 200, true);
    }

    const { data, error } = await db.rpc("get_subject_options", {
      p_branch_id: parsed.request.branchId,
      p_program_id: VTU_BE_PROGRAM_ID,
      p_semester: parsed.request.semester,
      p_search: parsed.request.search || null,
    });
    if (error) throw error;
    return jsonResponse({ data: sanitizePublicSubjects(data ?? []) }, 200, true);
  } catch (error) {
    console.error("public-vtu-catalog failed", error);
    return jsonResponse({ error: "Could not load the VTU catalog. Please try again." }, 503);
  }
});
