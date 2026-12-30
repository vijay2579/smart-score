import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import {
  handleStudentPageDataRequest,
  type HandlerDeps,
} from "../_shared/student-page-data.ts";

// Intentional public, read-only academic gateway. Deploy only this function with
// `supabase functions deploy student-page-data --no-verify-jwt`.
// The gateway still validates optional user JWTs itself when a page policy or
// paid entitlement needs them. It never accepts a browser API key as authority.
const STAGING_URL = "https://oxzejyvnegziudlolxow.supabase.co";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const isAuthorizedStaging = (() => {
  try {
    return new URL(supabaseUrl).origin === STAGING_URL;
  } catch {
    return false;
  }
})();

const db = isAuthorizedStaging && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

const deps: HandlerDeps | null = db
  ? {
      db,
      authenticate: async (token: string) => {
        const { data, error } = await db.auth.getUser(token);
        return error || !data.user ? null : { id: data.user.id };
      },
    }
  : null;

function unavailable(): Response {
  return new Response(JSON.stringify({ error: "The requested data is unavailable." }), {
    status: 503,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (request) => {
  if (!deps) return unavailable();
  return handleStudentPageDataRequest(request, deps, STAGING_URL);
});
