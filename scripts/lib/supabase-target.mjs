import { Buffer } from "node:buffer";

export const STAGING_SUPABASE_REF = "oxzejyvnegziudlolxow";
export const STAGING_SUPABASE_URL = `https://${STAGING_SUPABASE_REF}.supabase.co`;

// Configuration guard only. Supabase still authenticates requests and verifies JWTs.
// Never log key values or rely on decoded claims as authorization.
export function assertStagingSupabaseConfig(env) {
  let url;
  try {
    url = new URL(String(env.VITE_SUPABASE_URL ?? "").trim());
  } catch {
    throw new Error(`Set VITE_SUPABASE_URL to ${STAGING_SUPABASE_URL} using the protected environment settings.`);
  }

  if (
    url.origin !== STAGING_SUPABASE_URL ||
    url.username || url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search || url.hash
  ) {
    throw new Error(`Smart Score is restricted to staging. Set VITE_SUPABASE_URL to ${STAGING_SUPABASE_URL}; the inherited former-project configuration must not be used.`);
  }

  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  if (!key || key.length > 16384) {
    throw new Error("Set VITE_SUPABASE_PUBLISHABLE_KEY to staging's browser-safe publishable key using protected environment settings.");
  }
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return;

  let claims;
  try {
    const parts = key.split(".");
    if (parts.length !== 3) throw new Error("Not a legacy anon key");
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY must be a browser-safe publishable or legacy anon key, never a server-only secret.");
  }
  if (claims?.role !== "anon" || claims?.ref !== STAGING_SUPABASE_REF) {
    throw new Error("The browser key must be an anon key for the authorized staging project. Server-role and other-project keys are not allowed.");
  }
}
