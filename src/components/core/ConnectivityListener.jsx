import { useEffect, useRef } from "react";
import { useToast } from "../../context/ToastContext";

const OFFLINE_MESSAGE = "You're offline — check your internet connection.";
const ONLINE_MESSAGE = "Back online.";

// Safety net in case the browser never fires "online" (flaky captive
// portals, etc.) — the toast still clears itself instead of sitting on
// screen forever.
const OFFLINE_TOAST_MAX_DURATION = 5 * 60 * 1000;

// Mounted once at the app root (inside ToastProvider) so a connection
// drop mid-payment or mid-search — anywhere in the app — surfaces the
// same notification instead of failing silently.
export default function ConnectivityListener() {
  const { showToast, dismissToast } = useToast();
  const offlineToastIdRef = useRef(null);
  const wasOfflineRef = useRef(typeof navigator !== "undefined" && !navigator.onLine);

  useEffect(() => {
    function handleOffline() {
      wasOfflineRef.current = true;
      offlineToastIdRef.current = showToast(OFFLINE_MESSAGE, {
        type: "error",
        duration: OFFLINE_TOAST_MAX_DURATION,
      });
    }

    function handleOnline() {
      if (offlineToastIdRef.current != null) {
        dismissToast(offlineToastIdRef.current);
        offlineToastIdRef.current = null;
      }
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        showToast(ONLINE_MESSAGE, { type: "success" });
      }
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [showToast, dismissToast]);

  return null;
}
