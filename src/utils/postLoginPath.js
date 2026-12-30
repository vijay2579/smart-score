// Where to send a user right after sign-in (e.g. back to a shared report
// they were previewing). Stored in sessionStorage so it survives the
// Google OAuth round-trip, which lands on /signin?next=...
export const POST_LOGIN_KEY = "smtscore:postLoginPath";

/** Only same-site relative paths are honoured (no open redirects). */
export function safeNextPath(value) {
  if (!value || typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}

export function setPostLoginPath(path) {
  const safe = safeNextPath(path);
  try {
    if (safe) window.sessionStorage.setItem(POST_LOGIN_KEY, safe);
    else window.sessionStorage.removeItem(POST_LOGIN_KEY);
  } catch {
    /* sessionStorage unavailable — ignore */
  }
  return safe;
}

export function consumePostLoginPath() {
  try {
    const stored = window.sessionStorage.getItem(POST_LOGIN_KEY);
    window.sessionStorage.removeItem(POST_LOGIN_KEY);
    return safeNextPath(stored);
  } catch {
    return null;
  }
}
