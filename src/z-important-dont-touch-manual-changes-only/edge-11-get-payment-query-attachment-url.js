// Return a short-lived signed URL for a payment-help attachment.
// Callers may only open files in their own folder; admins may open any.
//
// Deploy: supabase functions deploy get-payment-query-attachment-url
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "payment-query-attachments";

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

function ownerFromPath(path: string) {
  return path.split("/")[0] ?? "";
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
    const userId = userData.user.id;

    let path = "";
    try {
      const body = await req.json();
      path = typeof body.path === "string" ? body.path.trim() : "";
    } catch {
      throw httpError(400, "Invalid request body");
    }

    if (!path || path.includes("..")) throw httpError(400, "path is required");

    const db = createClient(supabaseUrl, serviceRoleKey);

    const { data: profile, error: profileError } = await db
      .from("app_user")
      .select("is_admin")
      .eq("id", userId)
      .maybeSingle();

    if (profileError) throw httpError(500, profileError.message);

    const isAdmin = Boolean(profile?.is_admin);
    const ownerId = ownerFromPath(path);

    if (!isAdmin && ownerId !== userId) {
      throw httpError(403, "Not allowed to access this attachment");
    }

    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error) throw httpError(500, error.message);

    return jsonResponse({ signedUrl: data?.signedUrl ?? null });
  } catch (err) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Could not create signed URL";
    return jsonResponse({ error: message }, status);
  }
});
