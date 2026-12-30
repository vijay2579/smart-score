import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSyllabusSearchResponse } from "../src/lib/syllabusReportAccess.js";

const ENDPOINT = "https://oxzejyvnegziudlolxow.supabase.co/functions/v1/student-page-data";
const SUBJECT = "739b8190-ab38-49b8-989a-b66c7382d91c";
const TEXT = "Digital logic Boolean algebra adders multiplexers computer organization instruction addressing processor memory cache arithmetic multiplication division input output interrupts DMA bus control registers pipelining virtual memory";

async function read(body) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://www.smart-score.in" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  return { response, body: await response.json() };
}

test("live report policy exposes fixed public bounds without an API key or account", async () => {
  const result = await read({ action: "syllabusReportSettings" });
  assert.equal(result.response.status, 200);
  assert.equal(typeof result.body.data.signinRequired, "boolean");
  assert.equal(result.body.data.previewLimit, 6);
  assert.equal(result.body.data.maxQuestions, 40);
  assert.equal(result.response.headers.get("cache-control"), "no-store");
  assert.deepEqual(Object.keys(result.body.data).sort(), ["maxQuestions", "previewLimit", "signinRequired", "updatedAt"]);
});

test("live existing-paper search returns a client-valid authorized slice and no generated report", async () => {
  const result = await read({ action: "syllabusSearch", subjectId: SUBJECT, text: TEXT });
  assert.equal(result.response.status, 200);
  const data = normalizeSyllabusSearchResponse(result.body.data);
  assert.ok(data, "real deployed DTO must pass the actual frontend normalizer");
  assert.ok(data.totalQuestions > 6 && data.totalQuestions <= 40);
  assert.equal(data.returnedQuestions, data.questions.length);
  assert.equal(data.questions.length, data.signinRequired ? 6 : data.totalQuestions);
  assert.equal(data.previewLocked, data.signinRequired);
  assert.equal(data.retrieval.mode, "keyword");
  assert.equal(new Set(data.questions.map((q) => q.id)).size, data.questions.length);
  assert.equal(Object.hasOwn(result.body.data, "reportId"), false);
  assert.equal(Object.hasOwn(result.body.data, "aiReport"), false);
  for (const row of result.body.data.questions) {
    assert.equal(Object.hasOwn(row, "answers"), false);
    assert.equal(Object.hasOwn(row, "embedding"), false);
    assert.equal(Object.hasOwn(row, "pdf_url"), false);
  }
  console.log(JSON.stringify({ liveSyllabusPreview: true, returnedQuestions: data.returnedQuestions, totalQuestions: data.totalQuestions, signInRequired: data.signinRequired, generationOrCredits: false }));
});

test("live search rejects client attempts to disable sign-in or change its page binding", async () => {
  for (const extra of [{ signinRequired: false }, { limit: 40 }, { pageKey: "mostAppeared" }]) {
    const result = await read({ action: "syllabusSearch", subjectId: SUBJECT, text: TEXT, ...extra });
    assert.equal(result.response.status, 400);
    assert.equal(Object.hasOwn(result.body, "data"), false);
  }
});

test("live unrelated syllabus query returns no invented questions", async () => {
  const result = await read({ action: "syllabusSearch", subjectId: SUBJECT, text: "zzqxvnomatch91377" });
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body.data.questions, []);
  assert.equal(result.body.data.totalQuestions, 0);
  assert.equal(result.body.data.returnedQuestions, 0);
  assert.equal(result.body.data.previewLocked, false);
});
