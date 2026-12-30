import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { assertStagingSupabaseConfig, STAGING_SUPABASE_REF, STAGING_SUPABASE_URL } from "./lib/supabase-target.mjs";

function config(overrides = {}) {
  return {
    VITE_SUPABASE_URL: STAGING_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_config_test",
    ...overrides,
  };
}

function syntheticLegacyKey(claims) {
  return `synthetic.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.not_a_signature`;
}

test("staging accepts a browser publishable key and an optional trailing slash", () => {
  assert.doesNotThrow(() => assertStagingSupabaseConfig(config()));
  assert.doesNotThrow(() => assertStagingSupabaseConfig(config({ VITE_SUPABASE_URL: `${STAGING_SUPABASE_URL}/` })));
});

test("missing, malformed, and different project URLs fail before app serving", () => {
  for (const url of ["", "invalid", "https://other-project.supabase.co", "http://oxzejyvnegziudlolxow.supabase.co"]) {
    assert.throws(() => assertStagingSupabaseConfig(config({ VITE_SUPABASE_URL: url })));
  }
});

test("credentials, paths, query strings, and fragments are not valid connection origins", () => {
  for (const url of [
    `https://user@${STAGING_SUPABASE_REF}.supabase.co`,
    `${STAGING_SUPABASE_URL}/rest/v1`,
    `${STAGING_SUPABASE_URL}?project=other`,
    `${STAGING_SUPABASE_URL}#other`,
  ]) {
    assert.throws(() => assertStagingSupabaseConfig(config({ VITE_SUPABASE_URL: url })));
  }
});

test("only staging anon claims are accepted for legacy browser keys", () => {
  assert.doesNotThrow(() => assertStagingSupabaseConfig(config({
    VITE_SUPABASE_PUBLISHABLE_KEY: syntheticLegacyKey({ role: "anon", ref: STAGING_SUPABASE_REF }),
  })));
  for (const claims of [
    { role: "service_role", ref: STAGING_SUPABASE_REF },
    { role: "anon", ref: "other-project" },
    { ref: STAGING_SUPABASE_REF },
  ]) {
    assert.throws(() => assertStagingSupabaseConfig(config({ VITE_SUPABASE_PUBLISHABLE_KEY: syntheticLegacyKey(claims) })));
  }
});

test("empty, malformed, oversized, and secret keys fail without exposing their value", () => {
  for (const key of ["", "malformed_config_test_key", "sb_secret_synthetic_config_test", "x".repeat(16385)]) {
    assert.throws(() => assertStagingSupabaseConfig(config({ VITE_SUPABASE_PUBLISHABLE_KEY: key })), (error) => {
      if (key) assert.equal(error.message.includes(key), false);
      return true;
    });
  }
});
