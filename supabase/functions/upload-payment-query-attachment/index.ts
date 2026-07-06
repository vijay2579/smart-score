// Upload a payment-help receipt/screenshot (PDF or image, max 3 MB).
// Uses the service role so storage.objects RLS policies are not required.
//
// Deploy: supabase functions deploy upload-payment-query-attachment
import { createClient } from "npm:@supabase/supabase-js@2.108.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "payment-query-attachments";
const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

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

function extensionFor(file: File) {
  const fromName = file.name?.split(".").pop()?.toLowerCase();
  if (fromName && fromName.length <= 5) return fromName;

  switch (file.type) {
    case "application/pdf":
      return "pdf";
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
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

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) throw httpError(400, "file is required");

    if (!ALLOWED_TYPES.has(file.type)) {
      throw httpError(400, "Upload a PDF or image file (JPG, PNG, WebP, or GIF).");
    }
    if (file.size > MAX_BYTES) {
      throw httpError(400, "File must be smaller than 3 MB.");
    }

    const path = `${userId}/${crypto.randomUUID()}.${extensionFor(file)}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });

    if (uploadError) throw httpError(500, uploadError.message);

    return jsonResponse({ path });
  } catch (err) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Upload failed";
    return jsonResponse({ error: message }, status);
  }
});
