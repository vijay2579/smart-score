import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  DEFAULT_IDLE_MS,
  PENDING_INTENT_MS,
  TRUSTED_DEVICE_MS,
  TRUSTED_DEVICE_PREFIX,
  TRUSTED_INTENT_KEY,
  clearTrustedSignInIntent,
  consumeTrustedSignInIntent,
  forgetTrustedDevice,
  getIdleState,
  getSessionIdlePolicy,
  readTrustedDevice,
  rememberTrustedDevice,
  setTrustedSignInIntent,
} from "../src/utils/trustedDevice.js";

const NOW = 1_700_000_000_000;

function storageFake({ failGet = false, failSet = false, failRemove = false } = {}) {
  const values = new Map();
  return {
    values,
    getItem(key) {
      if (failGet) throw new Error("get failed");
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      if (failSet) throw new Error("set failed");
      values.set(key, String(value));
    },
    removeItem(key) {
      if (failRemove) throw new Error("remove failed");
      values.delete(key);
    },
  };
}

let previousLocalStorage;
let previousSessionStorage;

beforeEach(() => {
  previousLocalStorage = globalThis.localStorage;
  previousSessionStorage = globalThis.sessionStorage;
  globalThis.localStorage = storageFake();
  globalThis.sessionStorage = storageFake();
});

afterEach(() => {
  if (previousLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousLocalStorage;
  if (previousSessionStorage === undefined) delete globalThis.sessionStorage;
  else globalThis.sessionStorage = previousSessionStorage;
});

describe("trusted sign-in intent", () => {
  test("stores and consumes a boolean once within the ten-minute window", () => {
    assert.equal(setTrustedSignInIntent(true, NOW), true);
    assert.deepEqual(JSON.parse(globalThis.sessionStorage.getItem(TRUSTED_INTENT_KEY)), {
      version: 1,
      enabled: true,
      createdAt: NOW,
    });
    assert.equal(consumeTrustedSignInIntent(NOW + PENDING_INTENT_MS - 1), true);
    assert.equal(globalThis.sessionStorage.getItem(TRUSTED_INTENT_KEY), null);
    assert.equal(consumeTrustedSignInIntent(NOW + 1), null);
  });

  test("supports an explicit false intent and expires at ten minutes", () => {
    assert.equal(setTrustedSignInIntent(false, NOW), true);
    assert.equal(consumeTrustedSignInIntent(NOW + PENDING_INTENT_MS), null);
    assert.equal(setTrustedSignInIntent(false, NOW), true);
    assert.equal(consumeTrustedSignInIntent(NOW - 1), null);
  });

  test("rejects malformed or future intents and always consumes them", () => {
    const session = globalThis.sessionStorage;
    session.setItem(TRUSTED_INTENT_KEY, JSON.stringify({ version: 1, enabled: "yes", createdAt: NOW }));
    assert.equal(consumeTrustedSignInIntent(NOW), null);
    assert.equal(session.getItem(TRUSTED_INTENT_KEY), null);
    session.setItem(TRUSTED_INTENT_KEY, JSON.stringify({ version: 1, enabled: true, createdAt: NOW + 1 }));
    assert.equal(consumeTrustedSignInIntent(NOW), null);
    assert.equal(session.getItem(TRUSTED_INTENT_KEY), null);
    clearTrustedSignInIntent();
  });
});

describe("trusted device records", () => {
  test("stores account-scoped non-secret records and isolates accounts", () => {
    const alice = rememberTrustedDevice("alice", NOW);
    assert.deepEqual(alice, {
      version: 1,
      userId: "alice",
      createdAt: NOW,
      expiresAt: NOW + TRUSTED_DEVICE_MS,
    });
    assert.equal(globalThis.localStorage.values.size, 1);
    assert.equal(globalThis.localStorage.values.has(`${TRUSTED_DEVICE_PREFIX}alice`), true);
    assert.equal(readTrustedDevice("bob"), null);
    assert.deepEqual(readTrustedDevice("alice"), alice);
    assert.equal(JSON.stringify(alice).includes("token"), false);
  });

  test("keeps an expired record readable without sliding its absolute expiry", () => {
    const record = rememberTrustedDevice("alice", NOW);
    assert.deepEqual(readTrustedDevice("alice"), record);
    assert.deepEqual(readTrustedDevice("alice"), record);
    assert.equal(record.expiresAt, NOW + TRUSTED_DEVICE_MS);
  });

  test("rejects wrong, malformed, future, huge, and non-30-day records", () => {
    const storage = globalThis.localStorage;
    const key = `${TRUSTED_DEVICE_PREFIX}alice`;
    const valid = { version: 1, userId: "alice", createdAt: NOW, expiresAt: NOW + TRUSTED_DEVICE_MS };
    const badRecords = [
      { ...valid, userId: "bob" },
      { ...valid, version: 2 },
      { ...valid, expiresAt: NOW + TRUSTED_DEVICE_MS - 1 },
      { ...valid, createdAt: NOW + 1 },
      { ...valid, expiresAt: Number.MAX_SAFE_INTEGER },
      { ...valid, createdAt: Number.MAX_SAFE_INTEGER },
      { ...valid, extra: "unexpected" },
      "not-json-record",
    ];
    for (const bad of badRecords) {
      storage.setItem(key, JSON.stringify(bad));
      assert.equal(readTrustedDevice("alice"), null);
    }
    storage.setItem(key, "{");
    assert.equal(readTrustedDevice("alice"), null);
  });

  test("removes only the selected account during logout cleanup", () => {
    rememberTrustedDevice("alice", NOW);
    rememberTrustedDevice("bob", NOW);
    forgetTrustedDevice("alice");
    assert.equal(readTrustedDevice("alice"), null);
    assert.notEqual(readTrustedDevice("bob"), null);
    forgetTrustedDevice("bob");
    assert.equal(readTrustedDevice("bob"), null);
  });

  test("returns safe failure values for invalid IDs and storage failures", () => {
    assert.equal(rememberTrustedDevice("", NOW), null);
    assert.equal(rememberTrustedDevice(" ", NOW), null);
    assert.equal(rememberTrustedDevice("a".repeat(257), NOW), null);
    assert.equal(rememberTrustedDevice("alice@example.com", NOW), null);

    globalThis.localStorage = storageFake({ failSet: true });
    assert.equal(rememberTrustedDevice("alice", NOW), null);
    globalThis.localStorage = storageFake({ failGet: true, failRemove: true });
    assert.equal(readTrustedDevice("alice"), null);
    assert.doesNotThrow(() => forgetTrustedDevice("alice"));
  });
});

describe("session idle policy", () => {
  test("requires the matching verified administrator profile", () => {
    rememberTrustedDevice("admin", NOW);
    assert.deepEqual(getSessionIdlePolicy({ userId: "admin", profile: { id: "admin", is_admin: true }, now: NOW + 1 }), {
      idleLimitMs: TRUSTED_DEVICE_MS,
      expiresAt: NOW + TRUSTED_DEVICE_MS,
      trusted: true,
    });
    assert.equal(getSessionIdlePolicy({ userId: "admin", profile: { id: "other", is_admin: true }, now: NOW + 1 }).trusted, false);
    assert.equal(getSessionIdlePolicy({ userId: "admin", profile: { id: "admin", is_admin: false }, now: NOW + 1 }).trusted, false);
    assert.equal(getSessionIdlePolicy({ userId: "admin", profile: null, now: NOW + 1 }).trusted, false);
    assert.equal(getSessionIdlePolicy({ userId: "admin", profile: { id: "admin", is_admin: true }, now: NOW - 1 }).trusted, false);
  });

  test("keeps normal sessions at eight hours and trusted sessions at a fixed 30 days", () => {
    assert.deepEqual(getSessionIdlePolicy({ userId: "student", profile: { id: "student", is_admin: true }, now: NOW }), {
      idleLimitMs: DEFAULT_IDLE_MS,
      expiresAt: null,
      trusted: false,
    });
    rememberTrustedDevice("admin", NOW);
    const policy = getSessionIdlePolicy({ userId: "admin", profile: { id: "admin", is_admin: true }, now: NOW + 9 * 60 * 60 * 1000 });
    assert.equal(policy.trusted, true);
    assert.equal(policy.idleLimitMs, TRUSTED_DEVICE_MS);
    assert.equal(policy.expiresAt, NOW + TRUSTED_DEVICE_MS);
    const expiredPolicy = getSessionIdlePolicy({ userId: "admin", profile: { id: "admin", is_admin: true }, now: NOW + TRUSTED_DEVICE_MS });
    assert.equal(expiredPolicy.expiresAt, NOW + TRUSTED_DEVICE_MS);
    assert.equal(getIdleState({ lastActivityAt: NOW + TRUSTED_DEVICE_MS, now: NOW + TRUSTED_DEVICE_MS, ...expiredPolicy }).reason, "trusted-expired");
  });
});

describe("idle state", () => {
  test("gives absolute expiry precedence over inactivity", () => {
    assert.deepEqual(getIdleState({ lastActivityAt: NOW - DEFAULT_IDLE_MS - 1, now: NOW, expiresAt: NOW }), {
      expired: true,
      reason: "trusted-expired",
      remainingMs: 0,
    });
    assert.deepEqual(getIdleState({ lastActivityAt: NOW - DEFAULT_IDLE_MS - 1, now: NOW, expiresAt: NOW + 1000 }), {
      expired: true,
      reason: "inactive",
      remainingMs: 0,
    });
  });

  test("clamps invalid or future activity and returns the nearest remaining deadline", () => {
    assert.deepEqual(getIdleState({ lastActivityAt: NOW + 1000, now: NOW, idleLimitMs: 5000 }), {
      expired: false,
      reason: null,
      remainingMs: 5000,
    });
    assert.deepEqual(getIdleState({ lastActivityAt: null, now: NOW, idleLimitMs: 5000, expiresAt: NOW + 2000 }), {
      expired: false,
      reason: null,
      remainingMs: 2000,
    });
    assert.equal(getIdleState({ lastActivityAt: "bad", now: NOW, idleLimitMs: 5000 }).remainingMs, 5000);
  });

  test("does not return negative remaining time", () => {
    const state = getIdleState({ lastActivityAt: NOW, now: NOW + 100, idleLimitMs: 0, expiresAt: NOW + 1000 });
    assert.deepEqual(state, { expired: true, reason: "inactive", remainingMs: 0 });
  });
});

describe("storage cleanup failures", () => {
  test("does not replay consent when removal fails, even if reading succeeds", () => {
    globalThis.sessionStorage = storageFake({ failRemove: true });
    assert.equal(setTrustedSignInIntent(true, NOW), true);
    assert.equal(consumeTrustedSignInIntent(NOW), null);
    assert.equal(consumeTrustedSignInIntent(NOW + 1), null);
    assert.equal(globalThis.sessionStorage.getItem(TRUSTED_INTENT_KEY), "null");
  });

  test("tombstones a grant if removal alone fails and can explicitly opt in again", () => {
    globalThis.localStorage = storageFake({ failRemove: true });
    rememberTrustedDevice("cleanup-admin", NOW);
    forgetTrustedDevice("cleanup-admin");
    assert.equal(readTrustedDevice("cleanup-admin"), null);
    assert.equal(globalThis.localStorage.getItem(`${TRUSTED_DEVICE_PREFIX}cleanup-admin`), "null");
    assert.notEqual(rememberTrustedDevice("cleanup-admin", NOW + 1), null);
    assert.notEqual(readTrustedDevice("cleanup-admin"), null);
  });

  test("does not throw while clearing pending intent or device trust", () => {
    globalThis.sessionStorage = storageFake({ failRemove: true });
    globalThis.localStorage = storageFake({ failRemove: true });
    assert.doesNotThrow(() => clearTrustedSignInIntent());
    assert.doesNotThrow(() => forgetTrustedDevice("alice"));
    assert.equal(setTrustedSignInIntent(true, NOW), true);
  });

  test("reports pending-intent storage read/write failures without trusting", () => {
    globalThis.sessionStorage = storageFake({ failSet: true });
    assert.equal(setTrustedSignInIntent(true, NOW), false);
    globalThis.sessionStorage = storageFake({ failGet: true, failRemove: true });
    assert.equal(consumeTrustedSignInIntent(NOW), null);
  });
});
