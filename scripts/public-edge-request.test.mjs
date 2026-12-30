import test from "node:test";
import assert from "node:assert/strict";
import { publicEdgeRequest } from "../src/utils/publicEdgeRequest.js";

const baseUrl = "https://oxzejyvnegziudlolxow.supabase.co";
const options = (fetchImpl) => ({ baseUrl, fetchImpl });

test("public catalog transport omits API keys, session headers and cookies", async () => {
  let request;
  const result = await publicEdgeRequest("public-vtu-catalog", { action: "branches" }, {
    ...options(async (url, init) => { request = { url, ...init }; return new Response(JSON.stringify({ data: [{ id: "fixture" }] })); }),
    accessToken: "deliberately-invalid-account-token",
  });
  assert.deepEqual(result, { data: { data: [{ id: "fixture" }] } });
  assert.equal(request.url, `${baseUrl}/functions/v1/public-vtu-catalog`);
  assert.deepEqual(request.headers, { "Content-Type": "application/json" });
  assert.equal(request.credentials, "omit");
  assert.equal(request.cache, "no-store");
  assert.deepEqual(JSON.parse(request.body), { action: "branches" });
});

test("only the student page endpoint accepts an explicitly supplied account token", async () => {
  let headers;
  await publicEdgeRequest("student-page-data", { action: "questions" }, {
    ...options(async (_url, init) => { headers = init.headers; return new Response('{"data":[]}'); }),
    accessToken: "synthetic-fixture",
  });
  assert.equal(headers.Authorization, "Bearer synthetic-fixture");
  assert.equal(headers.apikey, undefined);
});

test("public transport cannot target protected functions or a different database", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response('{}'); };
  assert.ok((await publicEdgeRequest("process-paper", {}, options(fetchImpl))).error);
  assert.ok((await publicEdgeRequest("public-vtu-catalog", {}, { baseUrl: "https://wrong.example", fetchImpl })).error);
  assert.equal(calls, 0);
});

test("HTTP failures, invalid JSON and oversized responses are honest errors", async () => {
  const denied = await publicEdgeRequest("public-vtu-catalog", {}, options(async () => new Response('{"error":"Sign in required."}', { status: 401 })));
  assert.equal(denied.error.status, 401);
  assert.equal(denied.error.error, "Sign in required.");
  assert.ok((await publicEdgeRequest("public-vtu-catalog", {}, options(async () => new Response('<html>bad gateway</html>')))).error);
  assert.ok((await publicEdgeRequest("public-vtu-catalog", {}, options(async () => new Response('x'.repeat(2 * 1024 * 1024 + 1))))).error);
});

test("public transport times out rather than leaving dropdowns loading forever", async () => {
  const result = await publicEdgeRequest("public-vtu-catalog", {}, {
    baseUrl, timeoutMs: 5,
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))),
  });
  assert.equal(result.error.status, "FETCH_ERROR");
  assert.match(result.error.error, /too long/i);
});
