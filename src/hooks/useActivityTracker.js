import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "../utils/supabase";
import { hadSavedSessionAtLoad, trackEvent, trackEventOnExit } from "../utils/activityTracker";

const TAB_USER_KEY = "ss_activity_uid";
const MIN_DWELL_MS = 1000;

// Records logins, return sessions, page views and dwell time for the
// admin "User activity" page. Mounted once in AppLayout, so it covers
// every authenticated page. Never throws — tracking must not affect UX.
export default function useActivityTracker(userId) {
  const { pathname } = useLocation();
  const last = useRef({ path: null, at: 0 });
  const uidRef = useRef(null);

  // Auth listener registered once, so a password / OTP sign-in that
  // happens after mount is still captured as a real "login". Reloads with
  // a saved session fire INITIAL_SESSION, not SIGNED_IN, so they don't
  // inflate the login count.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id;
      if (event !== "SIGNED_IN" || !uid) return;
      let known = null;
      try {
        known = window.sessionStorage.getItem(TAB_USER_KEY);
        window.sessionStorage.setItem(TAB_USER_KEY, uid);
      } catch {
        // ignore
      }
      if (known === uid) return; // same tab re-emitting SIGNED_IN (token refresh edge)
      trackEvent("login", { user_id: uid, path: window.location.pathname });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Return session detection: app opened with an existing saved login.
  useEffect(() => {
    if (!userId) {
      try {
        window.sessionStorage.removeItem(TAB_USER_KEY);
      } catch {
        // ignore
      }
      return;
    }
    let tabUid = null;
    try {
      tabUid = window.sessionStorage.getItem(TAB_USER_KEY);
      window.sessionStorage.setItem(TAB_USER_KEY, userId);
    } catch {
      // ignore
    }
    if (tabUid !== userId) {
      // No stored login when the app loaded → this is a fresh sign-in
      // (AppLayout mounts only after login, so SIGNED_IN has already fired).
      const eventType = hadSavedSessionAtLoad ? "session_start" : "login";
      trackEvent(eventType, { user_id: userId, path: pathname });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Page views + dwell time.
  useEffect(() => {
    if (!userId) return undefined;
    const now = Date.now();
    const prev = last.current;
    if (prev.path && prev.at && now - prev.at >= MIN_DWELL_MS) {
      trackEvent("page_leave", {
        user_id: userId,
        path: prev.path,
        dwell_seconds: Math.min(86400, Math.round((now - prev.at) / 1000)),
      });
    }
    last.current = { path: pathname, at: now };
    trackEvent("page_view", {
      user_id: userId,
      path: pathname,
      page_title: (document.title || "").slice(0, 200),
    });
    return undefined;
  }, [pathname, userId]);

  // Leaving the app / tab in background: flush the open page's dwell time.
  useEffect(() => {
    if (!userId) return undefined;
    function flush() {
      const prev = last.current;
      const now = Date.now();
      if (!prev.path || !prev.at) return;
      const seconds = Math.round((now - prev.at) / 1000);
      if (seconds < MIN_DWELL_MS / 1000) return;
      trackEventOnExit("page_leave", {
        user_id: uidRef.current,
        path: prev.path,
        dwell_seconds: Math.min(86400, seconds),
      });
      last.current = { path: prev.path, at: now };
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") flush();
    }
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId]);
}
