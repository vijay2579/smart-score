export const DEFAULT_IDLE_MS = 8 * 60 * 60 * 1000;
export const TRUSTED_DEVICE_MS = 30 * 24 * 60 * 60 * 1000;
export const PENDING_INTENT_MS = 10 * 60 * 1000;
export const TRUSTED_DEVICE_PREFIX = "smart-score:trusted-device:";
export const TRUSTED_INTENT_KEY = "smart-score:trusted-device-intent-v1";

const RECORD_VERSION = 1;
const MAX_USER_ID_LENGTH = 256;
const forgottenAccounts = new Set();

function isUserId(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_USER_ID_LENGTH &&
    value.trim() === value &&
    !value.includes("@")
  );
}

function isTimestamp(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function getStorage(name) {
  try {
    return globalThis?.[name] ?? null;
  } catch {
    return null;
  }
}

function accountStorageKey(userId) {
  return `${TRUSTED_DEVICE_PREFIX}${encodeURIComponent(userId)}`;
}

function eraseStorageValue(storage, key) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    try {
      // A tombstone still invalidates the old record if removal alone fails.
      storage.setItem(key, "null");
    } catch {
      // Fully unavailable storage cannot be repaired by the application.
    }
    return false;
  }
}

function isPendingIntent(value, now) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (Object.keys(value).length !== 3) return false;
  if (value.version !== RECORD_VERSION || typeof value.enabled !== "boolean") return false;
  if (!isTimestamp(value.createdAt) || !isTimestamp(now)) return false;
  return value.createdAt <= now && now - value.createdAt < PENDING_INTENT_MS;
}

function parseTrustedDevice(value, userId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (Object.keys(value).length !== 4) return null;
  if (
    value.version !== RECORD_VERSION ||
    value.userId !== userId ||
    !isUserId(value.userId) ||
    !isTimestamp(value.createdAt) ||
    !isTimestamp(value.expiresAt) ||
    value.expiresAt - value.createdAt !== TRUSTED_DEVICE_MS
  ) {
    return null;
  }
  return {
    version: RECORD_VERSION,
    userId: value.userId,
    createdAt: value.createdAt,
    expiresAt: value.expiresAt,
  };
}

export function setTrustedSignInIntent(enabled, now = Date.now()) {
  if (typeof enabled !== "boolean" || !isTimestamp(now)) return false;
  const storage = getStorage("sessionStorage");
  if (!storage) return false;
  try {
    storage.setItem(
      TRUSTED_INTENT_KEY,
      JSON.stringify({ version: RECORD_VERSION, enabled, createdAt: now }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearTrustedSignInIntent() {
  eraseStorageValue(getStorage("sessionStorage"), TRUSTED_INTENT_KEY);
}

export function consumeTrustedSignInIntent(now = Date.now()) {
  const storage = getStorage("sessionStorage");
  if (!storage) return null;

  let raw = null;
  let removed;
  try {
    raw = storage.getItem(TRUSTED_INTENT_KEY);
  } catch {
    // Treat an unreadable intent as absent, but still attempt cleanup below.
  } finally {
    removed = eraseStorageValue(storage, TRUSTED_INTENT_KEY);
  }

  if (!removed || typeof raw !== "string" || !isTimestamp(now)) return null;
  try {
    const value = JSON.parse(raw);
    return isPendingIntent(value, now) ? value.enabled : null;
  } catch {
    return null;
  }
}

export function rememberTrustedDevice(userId, now = Date.now()) {
  if (!isUserId(userId) || !isTimestamp(now)) return null;
  const expiresAt = now + TRUSTED_DEVICE_MS;
  if (!isTimestamp(expiresAt)) return null;

  const record = {
    version: RECORD_VERSION,
    userId,
    createdAt: now,
    expiresAt,
  };
  const storage = getStorage("localStorage");
  if (!storage) return null;
  try {
    storage.setItem(accountStorageKey(userId), JSON.stringify(record));
    forgottenAccounts.delete(userId);
    return record;
  } catch {
    return null;
  }
}

export function readTrustedDevice(userId) {
  if (!isUserId(userId) || forgottenAccounts.has(userId)) return null;
  const storage = getStorage("localStorage");
  if (!storage) return null;

  let raw;
  try {
    raw = storage.getItem(accountStorageKey(userId));
  } catch {
    return null;
  }
  if (typeof raw !== "string") return null;

  try {
    return parseTrustedDevice(JSON.parse(raw), userId);
  } catch {
    return null;
  }
}

export function forgetTrustedDevice(userId) {
  if (!isUserId(userId)) return;
  forgottenAccounts.add(userId);
  eraseStorageValue(getStorage("localStorage"), accountStorageKey(userId));
}

function normalSessionPolicy() {
  return { idleLimitMs: DEFAULT_IDLE_MS, expiresAt: null, trusted: false };
}

export function getSessionIdlePolicy({ userId, profile, now = Date.now() }) {
  if (!isUserId(userId) || !profile || profile.id !== userId || profile.is_admin !== true) {
    return normalSessionPolicy();
  }
  if (!isTimestamp(now)) return normalSessionPolicy();

  const record = readTrustedDevice(userId);
  // Retain a valid expired deadline so the caller signs out immediately,
  // rather than accidentally granting a fresh normal eight-hour window.
  if (!record || record.createdAt > now) {
    return normalSessionPolicy();
  }
  return { idleLimitMs: TRUSTED_DEVICE_MS, expiresAt: record.expiresAt, trusted: true };
}

export function getIdleState({ lastActivityAt, now, idleLimitMs = DEFAULT_IDLE_MS, expiresAt = null }) {
  const currentNow = Number.isFinite(now) ? now : 0;
  const limit = Number.isFinite(idleLimitMs) && idleLimitMs >= 0 ? idleLimitMs : DEFAULT_IDLE_MS;
  const activity = Number.isFinite(lastActivityAt)
    ? Math.min(lastActivityAt, currentNow)
    : currentNow;
  const idleDeadline = activity + limit;
  const hasAbsoluteDeadline = Number.isFinite(expiresAt);

  if (hasAbsoluteDeadline && expiresAt <= currentNow) {
    return { expired: true, reason: "trusted-expired", remainingMs: 0 };
  }
  if (idleDeadline <= currentNow) {
    return { expired: true, reason: "inactive", remainingMs: 0 };
  }

  const deadline = hasAbsoluteDeadline ? Math.min(idleDeadline, expiresAt) : idleDeadline;
  return {
    expired: false,
    reason: null,
    remainingMs: Math.max(0, deadline - currentNow),
  };
}
