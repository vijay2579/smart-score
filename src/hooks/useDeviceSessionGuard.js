import { useEffect, useRef } from "react";
import { supabase } from "../utils/supabase";
import { getDeviceFingerprint, getDeviceLabel } from "../utils/deviceFingerprint";

// How often (and on tab focus) to confirm this device still holds the
// account's one active session. No realtime/websocket connection —
// worst case a bumped device notices up to this long after the fact.
// Keep sparse for Supabase free-plan RPC budgets (~12/hour vs ~80/hour).
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Enforces the registered-device cap per account (admin-configurable via
// security_settings, default 5) and only one active session at a time
// (server-side, via register_device()/check_device_session() in
// 02_permissions.sql):
//   1. On sign-in, registers this device. If the account already has the
//      maximum number of OTHER registered devices, the sign-in is rejected —
//      onBlocked(maxDevices) is called (should sign the user back out).
//   2. Otherwise, periodically confirms this device is still the active
//      one; if a different device has since signed in and taken over,
//      onKicked() is called (should sign out with a distinct message).
// `isActive` should be a stable boolean (session-present, not the
// session object itself) — see useInactivityLogout for the same
// convention and why.
export default function useDeviceSessionGuard(isActive, { onBlocked, onKicked }) {
  const onBlockedRef = useRef(onBlocked);
  const onKickedRef = useRef(onKicked);
  onBlockedRef.current = onBlocked;
  onKickedRef.current = onKicked;

  useEffect(() => {
    if (!isActive) return undefined;

    let cancelled = false;
    let interval = null;

    async function checkStillActive(fingerprint) {
      const { data, error } = await supabase.rpc("check_device_session", { p_fingerprint: fingerprint });
      if (cancelled || error) return;
      if (!data?.valid) {
        cancelled = true;
        clearInterval(interval);
        onKickedRef.current();
      }
    }

    function handleVisibility(fingerprint) {
      if (document.visibilityState === "visible") checkStillActive(fingerprint);
    }

    let visibilityHandler = null;

    async function start() {
      const fingerprint = await getDeviceFingerprint();
      if (cancelled) return;

      const { data, error } = await supabase.rpc("register_device", {
        p_fingerprint: fingerprint,
        p_label: getDeviceLabel(),
      });
      if (cancelled) return;

      if (error) {
        // Fail OPEN on an actual RPC/network error — it means we
        // couldn't confirm anything either way, not that the device was
        // rejected. Treating every error as "blocked" is what caused a
        // brand-new user's very first sign-in to be misreported as
        // "device limit reached" (the real cause was an unrelated
        // backend race, now fixed) — don't repeat that mistake for
        // whatever unrelated hiccup happens next.
        console.warn("[useDeviceSessionGuard] register_device failed, skipping enforcement for this session:", error);
        return;
      }

      if (!data?.allowed) {
        onBlockedRef.current(data?.max_devices ?? undefined);
        return;
      }

      interval = setInterval(() => checkStillActive(fingerprint), CHECK_INTERVAL_MS);
      visibilityHandler = () => handleVisibility(fingerprint);
      document.addEventListener("visibilitychange", visibilityHandler);
    }

    start();

    return () => {
      cancelled = true;
      clearInterval(interval);
      if (visibilityHandler) document.removeEventListener("visibilitychange", visibilityHandler);
    };
  }, [isActive]);
}
