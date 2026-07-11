// Identifies a "device" for the max-2-device login limit using signals
// the browser/OS expose (user-agent, screen, timezone, ...) hashed
// together — deliberately NOT a cookie or localStorage id. Nothing here
// is stored client-side, so clearing the cache/site data doesn't reset
// it the way it would a stored id, which is the whole point: a blocked
// 3rd device can't just wipe its storage and look "new" again.
//
// Trade-off, and it's a real one: this isn't a cryptographically unique
// hardware id (browsers don't expose one to web apps at all). Two
// physically different machines with an identical OS/browser/screen/
// timezone combination could collide, and a major browser upgrade can
// shift the user-agent string enough to look like a "new" device. It's
// the standard practical approach for this kind of limit, not a hard
// security guarantee.
function collectSignals() {
  const nav = window.navigator ?? {};
  const screenInfo = window.screen ?? {};
  let timeZone = "";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    // ignore — some environments don't support this
  }

  return [
    nav.userAgent ?? "",
    nav.platform ?? "",
    nav.language ?? "",
    String(nav.hardwareConcurrency ?? ""),
    String(nav.maxTouchPoints ?? ""),
    `${screenInfo.width ?? ""}x${screenInfo.height ?? ""}x${screenInfo.colorDepth ?? ""}`,
    timeZone,
  ].join("|");
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hashBuffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

let cachedFingerprint = null;

// Cached per page load (the underlying signals never change while the
// tab is open) — cheap, but no need to recompute/re-hash on every call.
export async function getDeviceFingerprint() {
  if (cachedFingerprint) return cachedFingerprint;
  cachedFingerprint = await sha256Hex(collectSignals());
  return cachedFingerprint;
}

// Human-readable label for the admin "Devices" view — just a trimmed
// user-agent string. Not trying to parse it into "Chrome on Windows"
// (would need a UA-parsing dependency for marginal benefit); the raw
// string is unambiguous enough for an admin glancing at the list.
export function getDeviceLabel() {
  return (window.navigator?.userAgent ?? "Unknown device").slice(0, 180);
}
