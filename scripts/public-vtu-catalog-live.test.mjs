import assert from "node:assert/strict";
import test from "node:test";

// Intentionally pinned to staging. These tests invoke only the metadata catalog;
// they never create accounts/reports, consume credits, or process paper contents.
const endpoint = "https://oxzejyvnegziudlolxow.supabase.co/functions/v1/public-vtu-catalog";
const timeout = () => AbortSignal.timeout(30000);

async function request(body, options = {}) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: timeout(),
    ...options,
  });
  const text = await response.text();
  assert.ok(Buffer.byteLength(text, "utf8") <= 128 * 1024);
  return { response, body: JSON.parse(text) };
}

function allowKeys(row, expected) {
  assert.deepEqual(Object.keys(row).sort(), [...expected].sort());
}

test("staging public catalog serves only bounded existing metadata without a login", async (t) => {
  let branch;
  let semester;

  await t.test("anonymous branch read is populated and allowlisted", async () => {
    const { response, body } = await request({ action: "branches" });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.match(response.headers.get("cache-control"), /^public,/);
    allowKeys(body, ["data"]);
    assert.ok(body.data.length > 0 && body.data.length <= 32);
    for (const row of body.data) {
      allowKeys(row, ["id", "name", "code"]);
      assert.equal(typeof row.id, "string");
      assert.ok(row.name.length > 0 && row.name.length <= 160);
    }
    branch = body.data.find((row) => row.code === "CSE") ?? body.data[0];
  });

  await t.test("anonymous semester read is valid and populated for the existing default branch", async () => {
    assert.ok(branch, "branch response must succeed first");
    const { response, body } = await request({ action: "semesters", branchId: branch.id });
    assert.equal(response.status, 200);
    allowKeys(body, ["data"]);
    assert.ok(body.data.length > 0 && body.data.length <= 8);
    assert.ok(body.data.every((value) => Number.isInteger(value) && value >= 1 && value <= 8));
    assert.deepEqual(body.data, [...new Set(body.data)].sort((a, b) => a - b));
    semester = body.data[0];
  });

  await t.test("anonymous subject read contains actual labels and no private fields", async () => {
    assert.ok(branch && semester, "branch and semester responses must succeed first");
    const { response, body } = await request({ action: "subjects", branchId: branch.id, semester });
    assert.equal(response.status, 200);
    allowKeys(body, ["data"]);
    assert.ok(body.data.length > 0 && body.data.length <= 60);
    for (const row of body.data) {
      allowKeys(row, ["id", "canonical_name", "full_name", "semester", "scheme_names"]);
      assert.ok(row.canonical_name || row.full_name);
      assert.ok(Array.isArray(row.scheme_names) && row.scheme_names.length <= 8);
      assert.ok(row.scheme_names.every((name) => typeof name === "string" && name.length <= 80));
    }
    console.log(`Verified existing staging catalog: ${branch.code ?? branch.name}, semester ${semester}, ${body.data.length} subject labels.`);
  });

  await t.test("CORS preflight permits only the intended catalog request headers and methods", async () => {
    const response = await fetch(endpoint, {
      method: "OPTIONS",
      headers: {
        Origin: "https://www.smart-score.in",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,x-client-info,apikey,content-type",
      },
      redirect: "error",
      signal: timeout(),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.equal(response.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  });

  await t.test("unsupported actions and malformed selections are rejected", async () => {
    for (const body of [
      { action: "questions" },
      { action: "semesters", branchId: "not-a-uuid" },
      { action: "subjects", branchId: branch.id, semester: 9 },
    ]) {
      const result = await request(body);
      assert.equal(result.response.status, 400);
      allowKeys(result.body, ["error"]);
      assert.equal(result.response.headers.get("cache-control"), "no-store");
    }
  });

  await t.test("non-catalog branch IDs are not accepted", async () => {
    const { response, body } = await request({
      action: "semesters",
      branchId: "00000000-0000-4000-8000-000000000000",
    });
    assert.equal(response.status, 404);
    allowKeys(body, ["error"]);
  });

  await t.test("oversized bodies and incorrect methods are rejected", async () => {
    const oversized = await request({ action: "branches", extra: "x".repeat(4100) });
    assert.equal(oversized.response.status, 413);
    const get = await request(null, { method: "GET", body: undefined });
    assert.equal(get.response.status, 405);
    allowKeys(get.body, ["error"]);
  });
});
