// Admin API for Admin > AI models.
//   GET  -> { settings, defaults, labels, models }
//   PUT  { settings: { featureKey: {...} } } -> validated settings
// Requires an admin JWT (same check as retry-paper-processing).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AI_MODELS,
  AI_SETTINGS_DEFAULTS,
  AI_SETTINGS_LABELS,
  sanitizeAiSettings,
  type AiSettingsKey,
} from "../_shared/ai-settings.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const FEATURE_KEYS = Object.keys(AI_SETTINGS_DEFAULTS) as AiSettingsKey[];

async function loadStored(db: any): Promise<Record<string, unknown>> {
  const { data, error } = await db.from("ai_model_settings").select("key, value, updated_at").limit(50);
  if (error) throw new Error(error.message);
  const out: Record<string, any> = {};
  for (const row of data ?? []) out[row.key] = { value: row.value, updatedAt: row.updated_at };
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Server misconfigured" }, 500);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authHeader)) return json({ error: "Sign in required" }, 401);
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) return json({ error: "Sign in required" }, 401);
  const db = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: profile } = await db.from("app_user").select("is_admin").eq("id", userData.user.id).maybeSingle();
  if (!profile?.is_admin) return json({ error: "Admin access required" }, 403);

  try {
    if (req.method === "GET") {
      const stored = await loadStored(db);
      const raw: Record<string, unknown> = {};
      for (const key of FEATURE_KEYS) raw[key] = stored[key]?.value;
      return json({
        settings: sanitizeAiSettings(raw),
        defaults: AI_SETTINGS_DEFAULTS,
        labels: AI_SETTINGS_LABELS,
        models: AI_MODELS,
        updatedAt: Object.fromEntries(FEATURE_KEYS.map((k) => [k, stored[k]?.updatedAt ?? null])),
      });
    }

    if (req.method === "PUT") {
      const body = await req.json().catch(() => null);
      if (!body || typeof body.settings !== "object" || body.settings === null) {
        return json({ error: "settings object required" }, 400);
      }
      const clean = sanitizeAiSettings(body.settings);
      const rows = FEATURE_KEYS.map((key) => ({
        key,
        value: (clean as any)[key],
        updated_at: new Date().toISOString(),
        updated_by: userData.user.id,
      }));
      const { error } = await db.from("ai_model_settings").upsert(rows, { onConflict: "key" });
      if (error) throw new Error(error.message);
      return json({ settings: clean });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    console.error(`[admin-ai-settings] ${(err as Error).message}`);
    return json({ error: "Could not load or save AI settings" }, 500);
  }
});
