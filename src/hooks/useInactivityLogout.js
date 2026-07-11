import { useEffect, useRef } from "react";

const STORAGE_KEY = "smart-score-last-activity-at";
const INACTIVITY_LIMIT_MS = 8 * 60 * 60 * 1000; // 8 hours
// Don't write to localStorage on every single mouse/scroll event — once a
// minute is more than enough resolution for an 8-hour window.
const WRITE_THROTTLE_MS = 60 * 1000;
const ACTIVITY_EVENTS = [
  "mousedown",
  "keydown",
  "touchstart",
  "scroll",
  "wheel",
];

function readLastActivityAt() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function writeLastActivityAt(timestamp) {
  try {
    localStorage.setItem(STORAGE_KEY, String(timestamp));
  } catch {
    // Ignore storage errors (private mode, quota, etc.) — worst case the
    // timeout resets to "now" more often than strictly necessary.
  }
}

// Call this from every sign-out path (manual or inactivity-triggered).
// Without it, a fresh sign-in right after a >8h-idle sign-out would find
// the old stale timestamp still sitting in storage and immediately trip
// the idle check again, signing the user straight back out.
export function clearLastActivity() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

// Signs the user out after 8 hours with no keyboard/mouse/touch/scroll
// activity anywhere in the app. The last-activity timestamp is persisted
// to localStorage (not just an in-memory timer) for two reasons:
//   1. It survives the tab being closed and reopened — on reopen we check
//      the stored timestamp immediately, before any new activity, so a
//      session left open for days with a still-valid Supabase refresh
//      token still gets signed out.
//   2. `setTimeout` is unreliable across a laptop sleeping / tab being
//      backgrounded, so `visibilitychange` re-checks the real elapsed time
//      whenever the tab becomes visible again instead of trusting a timer
//      that may not have fired on schedule.
// `isActive` should be true only while there's a session to protect —
// pass a stable boolean (not the session object itself) so this doesn't
// tear down and re-arm on every token refresh.
export default function useInactivityLogout(isActive, onTimeout) {
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!isActive) return undefined;

    let timer = null;
    let lastWrite = 0;

    function scheduleCheck(delayMs) {
      clearTimeout(timer);
      timer = setTimeout(checkIdle, delayMs);
    }

    // Returns true if it timed out (and signed the user out), so callers
    // know not to turn around and immediately re-arm the timer.
    function checkIdle() {
      const last = readLastActivityAt() ?? Date.now();
      const idleForMs = Date.now() - last;
      if (idleForMs >= INACTIVITY_LIMIT_MS) {
        onTimeoutRef.current();
        return true;
      }
      scheduleCheck(INACTIVITY_LIMIT_MS - idleForMs);
      return false;
    }

    function recordActivity() {
      const now = Date.now();
      if (now - lastWrite > WRITE_THROTTLE_MS) {
        writeLastActivityAt(now);
        lastWrite = now;
      }
      scheduleCheck(INACTIVITY_LIMIT_MS);
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") checkIdle();
    }

    // Check against whatever was already stored BEFORE stamping "now" —
    // this is what catches a session reopened after being idle >8h.
    if (!checkIdle()) recordActivity();

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, recordActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearTimeout(timer);
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, recordActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isActive]);
}
