import { useEffect, useRef } from "react";
import { DEFAULT_IDLE_MS, getIdleState } from "../utils/trustedDevice";

const STORAGE_KEY = "smart-score-last-activity-at";
const WRITE_THROTTLE_MS = 60 * 1000;
// A30-day timeout exceeds the browser's signed32-bit timer maximum.
const MAX_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "scroll", "wheel"];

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
    // No persisted timestamp is available in storage-restricted browsers.
  }
}

export function clearLastActivity() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

// Protect only an existing session. A trusted policy is supplied only after
// resolving its matching server-backed administrator profile. Normal sessions
// retain8 hours; neither activity nor token refresh extends an absolute grant.
export default function useInactivityLogout(
  isActive,
  onTimeout,
  { idleLimitMs = DEFAULT_IDLE_MS, expiresAt = null } = {},
) {
  const onTimeoutRef = useRef(onTimeout);
  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (!isActive) return undefined;

    let timer = null;
    let lastWrite = 0;
    let timedOut = false;

    function scheduleCheck(remainingMs) {
      clearTimeout(timer);
      timer = setTimeout(checkIdle, Math.min(remainingMs, MAX_CHECK_INTERVAL_MS));
    }

    function checkIdle() {
      if (timedOut) return true;
      const state = getIdleState({ lastActivityAt: readLastActivityAt(), now: Date.now(), idleLimitMs, expiresAt });
      if (state.expired) {
        timedOut = true;
        clearTimeout(timer);
        onTimeoutRef.current(state.reason);
        return true;
      }
      scheduleCheck(state.remainingMs);
      return false;
    }

    function recordActivity() {
      // A late event must not revive an already-expired session.
      if (checkIdle()) return;
      const now = Date.now();
      if (now - lastWrite > WRITE_THROTTLE_MS) {
        writeLastActivityAt(now);
        lastWrite = now;
      }
      const state = getIdleState({ lastActivityAt: now, now, idleLimitMs, expiresAt });
      scheduleCheck(state.remainingMs);
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") checkIdle();
    }

    // Check the stored timestamp BEFORE recording new activity.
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
  }, [isActive, idleLimitMs, expiresAt]);
}
