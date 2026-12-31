import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { sendPageLeave, sendPageView } from "../utils/trafficClient";

const MIN_DWELL_MS = 1000;
const VIEW_DELAY_MS = 600; // let the page set document.title first
const LEAVE_FLUSH_MS = 30000; // also flush long-open pages periodically

function scrollPercent() {
  const doc = document.documentElement;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  return Math.min(100, Math.round((window.scrollY / max) * 100));
}

// Records every page view (signed in or anonymous) for the admin
// "Traffic & visitors" page. Mounted once for the whole app, so public pages
// (sign-in, shared reports, legal pages) are counted too. Never throws.
export default function useTrafficTracker() {
  const { pathname, search } = useLocation();
  const { user, profile } = useAuth();
  const signedIn = Boolean(user?.id);
  const isAdmin = Boolean(profile?.is_admin);
  const current = useRef(null);
  const scroll = useRef(0);

  // Track the deepest scroll position of the current page.
  useEffect(() => {
    function onScroll() {
      scroll.current = Math.max(scroll.current, scrollPercent());
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function flushLeave(reason) {
    const cur = current.current;
    if (!cur) return;
    const now = Date.now();
    const seconds = Math.round((now - cur.at) / 1000);
    if (cur.id && cur.token && seconds * 1000 >= MIN_DWELL_MS) {
      sendPageLeave({ id: cur.id, leave_token: cur.token, dwellSeconds: seconds, scrolledPct: scroll.current });
      cur.at = now; // later flushes (visibility + pagehide) only report the remainder
    }
    cur.lastReason = reason;
  }

  useEffect(() => {
    flushLeave("route");
    const started = { path: pathname, at: Date.now(), id: null, token: null };
    current.current = started;
    scroll.current = 0;
    const timer = window.setTimeout(async () => {
      const result = await sendPageView({
        path: pathname,
        search,
        title: document.title,
        referrer: document.referrer,
        signedIn,
        isAdminView: isAdmin,
      });
      if (result && current.current === started) {
        started.id = result.id;
        started.token = result.leave_token;
      }
    }, VIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
    // signedIn/isAdmin only affect attribution, not which page is counted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  useEffect(() => {
    function onHidden() {
      if (document.visibilityState === "hidden") flushLeave("hidden");
    }
    function onPageHide() {
      flushLeave("pagehide");
    }
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") flushLeave("interval");
    }, LEAVE_FLUSH_MS);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
}
