// Browser side of the traffic tracker. Every call is fire-and-forget: a
// tracking failure must never affect the app.
import { supabase } from "./supabase";
import { getClientInfo } from "./activityTracker";
import { classifyTrafficSource, isPreviewHost } from "./trafficSource.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://oxzejyvnegziudlolxow.supabase.co";
const PUB_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_K5PgyVVGYNF0JJcnyNUphA_g2AdaYeG";
const ENDPOINT = `${SUPABASE_URL}/functions/v1/track-visit`;
const VISITOR_KEY = "ss_visitor_id";
const SESSION_KEY = "ss_traffic_session";

/** DNT, or a development/preview host (its visits would pollute real traffic). */
export function trackingDisabled() {
  if (typeof window === "undefined") return true;
  const nav = window.navigator ?? {};
  if (nav.doNotTrack === "1" || window.doNotTrack === "1") return true;
  return isPreviewHost(window.location?.hostname);
}

function randomId() {
  return window.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-${Math.random().toString(16).slice(2, 14)}`;
}

/** Stable per-browser id (first-party storage only, no cookie sent to servers). */
export function getVisitorId() {
  try {
    let id = window.localStorage.getItem(VISITOR_KEY);
    if (!id || !/^[0-9a-f-]{32,36}$/i.test(id)) {
      id = randomId();
      window.localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Per-tab session id; a new tab or reopened browser counts as a new session. */
export function getSessionId() {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id || !/^[0-9a-f-]{32,36}$/i.test(id)) {
      id = randomId();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function utmFromSearch(search) {
  try {
    const params = new URLSearchParams(search || "");
    return {
      utm_source: params.get("utm_source") || null,
      utm_medium: params.get("utm_medium") || null,
      utm_campaign: params.get("utm_campaign") || null,
    };
  } catch {
    return { utm_source: null, utm_medium: null, utm_campaign: null };
  }
}

/** Records one page view. Resolves to { id, leave_token } or null. */
export async function sendPageView({ path, search, title, referrer, signedIn, isAdminView }) {
  if (trackingDisabled()) return null;
  const info = getClientInfo();
  const utm = utmFromSearch(search);
  const source = classifyTrafficSource({
    referrer,
    host: window.location.hostname,
    path,
    utmSource: utm.utm_source,
  });
  const headers = { apikey: PUB_KEY, "Content-Type": "application/json" };
  try {
    if (signedIn) {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // anonymous view
  }
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "view",
        visitor_id: getVisitorId(),
        session_id: getSessionId(),
        path: String(path || "/").slice(0, 300),
        page_title: (title || "").slice(0, 200),
        referrer: (referrer || "").slice(0, 500),
        source,
        ...utm,
        device_type: info.deviceType,
        os: info.os,
        browser: info.browser,
        is_admin_view: Boolean(isAdminView),
      }),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.ok && body.id ? { id: body.id, leave_token: body.leave_token } : null;
  } catch {
    return null;
  }
}

/** Adds dwell time / scroll depth to a recorded view (works while leaving). */
export function sendPageLeave({ id, leave_token, dwellSeconds, scrolledPct }) {
  if (!id || !leave_token || trackingDisabled() || !window.fetch) return;
  try {
    window
      .fetch(ENDPOINT, {
        method: "POST",
        keepalive: true,
        headers: { apikey: PUB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "leave",
          id,
          leave_token,
          dwell_seconds: Math.min(86400, Math.max(0, Math.round(dwellSeconds))),
          scrolled_pct: Math.min(100, Math.max(0, Math.round(scrolledPct))),
        }),
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}
