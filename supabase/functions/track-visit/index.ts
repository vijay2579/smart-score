import { createClient } from "npm:@supabase/supabase-js@2.108.1";

// Public, write-only visit tracker for the admin "Traffic & visitors" page.
//
// - One insert per page view (action "view"), by signed-in or anonymous
//   visitors. Returns a random leave token the browser presents later
//   (action "leave") to add dwell time and scroll depth to that row.
// - The service role is the only writer; page_visit has RLS with no policies.
// - Payloads are validated and capped; obvious bots are stored with is_bot so
//   admins can see them filtered out but they never reach the metrics.
//
// Deploy with --no-verify-jwt (anonymous visitors must be able to call it);
// a user JWT, when present, is validated here to attribute the view.

const STAGING_URL = "https://oxzejyvnegziudlolxow.supabase.co";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_BODY_BYTES = 8192;
const SOURCES = new Set([
  "direct",
  "whatsapp",
  "share_link",
  "google",
  "instagram",
  "facebook",
  "youtube",
  "telegram",
  "x",
  "linkedin",
  "email",
  "referral",
  "internal",
  "other",
]);
const DEVICES = new Set(["mobile", "tablet", "desktop"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT_RE =
  /bot|crawler|spider|crawling|slurp|facebookexternalhit|embedly|preview|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|pingdom|uptime|monitor|curl\/|wget\/|python-requests|go-http-client|java\/|axios\/|okhttp|node-fetch|undici/i;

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function str(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function uuidOrNull(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0]?.trim() ?? "";
}

// "/dashboard/", "/dashboard?tab=1" and "/dashboard" are the same page:
// drop query/hash and trailing slashes so page totals never split.
function canonicalPath(path: string): string {
  let p = path.split("#")[0].split("?")[0] || "/";
  if (!p.startsWith("/")) p = "/" + p;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}

// IP is used only to recognise this browser's earlier rows (unique visitor
// fallback) and is never stored: only a short salted hash is kept.
async function ipHash(ip: string): Promise<string | null> {
  if (!ip) return null;
  const salt = Deno.env.get("TRACK_IP_SALT") ?? "smart-score-visits";
  const bytes = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!db) return json({ error: "Tracking unavailable" }, 503);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Dwell-time update for a row this browser created.
  if (body.action === "leave") {
    const id = Number(body.id);
    const token = uuidOrNull(body.leave_token);
    if (!Number.isSafeInteger(id) || id <= 0 || !token) return json({ error: "Invalid leave payload" }, 400);
    const dwell = Math.max(0, Math.min(86400, Math.round(Number(body.dwell_seconds) || 0)));
    const scroll = Math.max(0, Math.min(100, Math.round(Number(body.scrolled_pct) || 0)));
    const { error } = await db
      .from("page_visit")
      .update({ dwell_seconds: dwell, scrolled_pct: scroll })
      .eq("id", id)
      .eq("leave_token", token)
      .is("dwell_seconds", null);
    if (error) return json({ error: "Update failed" }, 500);
    return json({ ok: true });
  }

  const rawPath = str(body.path, 300);
  if (!rawPath || !rawPath.startsWith("/")) return json({ error: "Invalid path" }, 400);
  const path = canonicalPath(rawPath);

  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 300);
  if (!userAgent) return json({ ok: true, skipped: "no user agent" });
  const isBot = BOT_RE.test(userAgent);

  let userId: string | null = null;
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (token) {
    const { data, error } = await db.auth.getUser(token);
    if (!error && data?.user) userId = data.user.id;
  }

  const visitorId = uuidOrNull(body.visitor_id) ?? crypto.randomUUID();
  const sessionId = uuidOrNull(body.session_id) ?? crypto.randomUUID();
  const referrer = str(body.referrer, 500);
  const referrerHost = hostOf(referrer);
  const source = SOURCES.has(String(body.source)) ? String(body.source) : "direct";
  const device = DEVICES.has(String(body.device_type)) ? String(body.device_type) : null;
  const ip = clientIp(request);
  const country =
    str(request.headers.get("cf-ipcountry"), 2) ??
    str(request.headers.get("cloudfront-viewer-country"), 2) ??
    str(request.headers.get("x-vercel-ip-country"), 2) ??
    str(request.headers.get("x-country"), 2);

  const hash = await ipHash(ip);
  let isNewVisitor = false;
  if (!isBot) {
    // Returning when this browser id (or the same network with a cleared
    // browser id) has been seen before.
    const filter = hash ? `visitor_id.eq.${visitorId},ip_hash.eq.${hash}` : `visitor_id.eq.${visitorId}`;
    const { data: seen, error: seenError } = await db.from("page_visit").select("id").or(filter).limit(1);
    if (seenError) return json({ error: "Lookup failed" }, 500);
    isNewVisitor = !seen?.length;
  }

  const leaveToken = crypto.randomUUID();
  const { data, error } = await db
    .from("page_visit")
    .insert({
      visitor_id: visitorId,
      user_id: userId,
      session_id: sessionId,
      path,
      page_title: str(body.page_title, 200),
      referrer,
      referrer_host: referrerHost,
      source,
      utm_source: str(body.utm_source, 100),
      utm_medium: str(body.utm_medium, 100),
      utm_campaign: str(body.utm_campaign, 100),
      device_type: device,
      os: str(body.os, 40),
      browser: str(body.browser, 40),
      user_agent: userAgent,
      country,
      is_bot: isBot,
      is_admin_view: body.is_admin_view === true,
      is_new_visitor: isNewVisitor,
      ip_hash: hash,
      leave_token: leaveToken,
    })
    .select("id")
    .single();
  if (error) return json({ error: "Insert failed" }, 500);
  return json({ ok: true, id: data.id, leave_token: leaveToken, is_bot: isBot });
});
