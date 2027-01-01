import { lazy } from "react";

const RELOAD_GUARD_KEY = "smart_score_chunk_reload_at";
const RELOAD_COOLDOWN_MS = 15000;

export function isChunkLoadError(error) {
  const msg = String(error?.message || error || "");
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /ChunkLoadError/i.test(msg) ||
    /Loading chunk [\d]+ failed/i.test(msg) ||
    /Expected a JavaScript-or-Wasm module script/i.test(msg)
  );
}

/**
 * Reloads the page at most once per cooldown window so a browser tab left open
 * across an Amplify deployment cleanly picks up fresh index.html chunk hashes
 * instead of crashing to a blank screen.
 */
export function triggerGuardedChunkReload() {
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (last && now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function lazyWithRetry(importer) {
  return lazy(() =>
    importer().catch((error) => {
      if (isChunkLoadError(error) && triggerGuardedChunkReload()) {
        // Keep Suspense fallback visible while the browser reloads.
        return new Promise(() => {});
      }
      throw error;
    }),
  );
}
