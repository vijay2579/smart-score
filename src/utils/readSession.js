let readSession = null;

// This is only a transport hint. The server validates every supplied token.
export function setReadSession(session) { readSession = session ?? null; }
export function getReadAccessToken(now = Date.now()) {
  if (!readSession?.user?.id || typeof readSession.access_token !== "string") return null;
  if (!Number.isFinite(readSession.expires_at) || readSession.expires_at * 1000 <= now + 30_000) return null;
  return readSession.access_token;
}
