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
const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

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
  return EXTENSIONS[file.type] ?? "bin";
}

function hasExpectedSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === "application/pdf") return bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mimeType === "image/webp") return bytes.length >= 12
    && new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF"
    && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP";
  if (mimeType === "image/gif") return bytes.length >= 6
    && new TextDecoder().decode(bytes.subarray(0, 6)).match(/^GIF8[79]a$/i) !== null;
  return false;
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

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      throw httpError(400, "Upload a valid PDF or image file.");
    }
    const file = formData.get("file");
    if (!(file instanceof File)) throw httpError(400, "file is required");

    if (!ALLOWED_TYPES.has(file.type)) {
      throw httpError(400, "Upload a PDF or image file (JPG, PNG, WebP, or GIF).");
    }
    if (file.size === 0) throw httpError(400, "Upload a non-empty file.");
    if (file.size > MAX_BYTES) {
      throw httpError(413, "File must be smaller than 3 MB.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasExpectedSignature(bytes, file.type)) {
      throw httpError(400, "The file contents do not match its PDF or image type.");
    }
    const path = `${userId}/${crypto.randomUUID()}.${extensionFor(file)}`;

    const db = createClient(supabaseUrl, serviceRoleKey);
    const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });

    if (uploadError) {
      console.error("Payment attachment upload failed", uploadError.message.slice(0, 500));
      throw httpError(500, "Could not securely upload this attachment. Please try again.");
    }

    return jsonResponse({ path });
  } catch (err) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = status < 500 && err instanceof Error ? err.message : "Upload could not be completed. Please try again.";
    return jsonResponse({ error: message }, status);
  }
});
