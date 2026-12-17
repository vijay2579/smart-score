// Lightweight client-side activity tracking for the admin "User activity"
// page: logins, page views with dwell time, and device info. Writes go
// straight to public.user_activity_event (RLS: users may insert their own
// rows only; admins may read all). All calls are fire-and-forget so a
// tracking failure can never break the app.
import { supabase } from "./supabase";

const SESSION_KEY = "ss_activity_session";
const REST_URL = `${import.meta.env.VITE_SUPABASE_URL || "https://oxzejyvnegziudlolxow.supabase.co"}/rest/v1/user_activity_event`;
const PUB_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_K5PgyVVGYNF0JJcnyNUphA_g2AdaYeG";

// True when the browser already had a Supabase login stored when the app
// loaded. If it didn't, the first user we see this load was a fresh sign-in.
export const hadSavedSessionAtLoad = (() => {
  try {
    return Object.keys(window.localStorage ?? {}).some((k) => k.includes("-auth-token"));
  } catch {
    return true;
  }
})();

export function getActivitySessionId() {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return /^[0-9a-f-]{32,36}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Coarse device fingerprint used only for display grouping.
export function describeClient() {
  const ua = window.navigator?.userAgent ?? "";
  const touch = (window.navigator?.maxTouchPoints ?? 0) > 0;
  const w = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0);
  let deviceType = "desktop";
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua) || (touch && w >= 600)) deviceType = "tablet";
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua) || (touch && w < 600)) deviceType = "mobile";

  let os = "Unknown";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Unknown";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/SamsungBrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return { deviceType, os, browser, userAgent: ua.slice(0, 300) };
}

let clientInfo = null;
export function getClientInfo() {
  if (!clientInfo) clientInfo = describeClient();
  return clientInfo;
}

function basePayload(eventType) {
  const info = getClientInfo();
  return {
    event_type: eventType,
    session_id: getActivitySessionId(),
    device_type: info.deviceType,
    os: info.os,
    browser: info.browser,
    user_agent: info.userAgent,
  };
}

// Normal insert (works while the page is alive).
export function trackEvent(eventType, extra = {}) {
  const payload = { ...basePayload(eventType), ...extra };
  if (!payload.user_id) return Promise.resolve();
  return supabase
    .from("user_activity_event")
    .insert(payload)
    .then(({ error }) => {
      if (error && import.meta.env.DEV) console.warn("[activity]", error.message);
    })
    .catch(() => {});
}

// Used from pagehide/visibilitychange, where an awaited request would be
// cancelled — sends a keep-alive fetch instead.
export function trackEventOnExit(eventType, extra = {}) {
  const payload = { ...basePayload(eventType), ...extra };
  if (!payload.user_id || !window.fetch) return;
  try {
    supabase.auth.getSession().then(({ data }) => {
      const token = data?.session?.access_token;
      if (!token) return;
      window
        .fetch(REST_URL, {
          method: "POST",
          keepalive: true,
          headers: {
            apikey: PUB_KEY,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify(payload),
        })
        .catch(() => {});
    });
  } catch {
    // ignore
  }
}
