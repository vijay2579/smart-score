import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readGeneratedReportProjection } from "../supabase/functions/_shared/personal-report-response.ts";

const REPORT_ID = "10000000-0000-4000-8000-000000000001";
const questions = (count) => Array.from({ length: count }, (_, i) => ({
  id: `q-${i + 1}`, question_text: `Synthetic question ${i + 1}`, marks: 10,
}));
function row({ full = false, total = 40, payments = true } = {}) {
  const returned = full ? total : Math.min(total, 6);
  return {
    id: REPORT_ID, questions: questions(returned),
    ai_report: full ? { summary: "Full owner-only analysis", questionPriorities: [] } : null,
    full_access: full, preview_locked: !full && total > 6,
    total_questions: total, returned_questions: returned, preview_limit: 6, max_questions: 40,
    payments_enabled: payments, subscription_required: !full,
  };
}
function client(data, error = null) {
  const calls = [];
  return { calls, rpc: async (name, args) => { calls.push({ name, args }); return { data, error }; } };
}

test("unpaid generated response uses only the owner-derived RPC six-question slice and no AI analysis", async () => {
  const db = client(row());
  const result = await readGeneratedReportProjection(db, REPORT_ID);
  assert.deepEqual(db.calls, [{ name: "get_my_syllabus_search_report", args: { p_report_id: REPORT_ID } }]);
  assert.equal(result.questions.length, 6);
  assert.equal(result.totalQuestions, 40);
  assert.equal(result.returnedQuestions, 6);
  assert.equal(result.previewLocked, true);
  assert.equal(result.aiReport, null);
  assert.equal(result.previewLimit, 6);
  assert.equal(result.maxQuestions, 40);
  assert.doesNotMatch(JSON.stringify(result), /Synthetic question 7|Full owner-only/);
});

test("disabled payments preserve the complete authorized own generated report", async () => {
  const result = await readGeneratedReportProjection(client(row({ full: true, payments: false })), REPORT_ID);
  assert.equal(result.questions.length, 40);
  assert.equal(result.previewLocked, false);
  assert.equal(result.paymentsEnabled, false);
  assert.equal(result.fullAccess, true);
  assert.equal(result.aiReport.summary, "Full owner-only analysis");
});

test("paid/admin authorized full projection is honored while payments are enabled", async () => {
  const result = await readGeneratedReportProjection(client(row({ full: true })), REPORT_ID);
  assert.equal(result.questions.length, 40);
  assert.equal(result.previewLocked, false);
  assert.equal(result.subscriptionRequired, false);
});

test("a small unpaid report has no hidden questions, but still never receives full AI analysis", async () => {
  const result = await readGeneratedReportProjection(client(row({ total: 4 })), REPORT_ID);
  assert.equal(result.questions.length, 4);
  assert.equal(result.previewLocked, false);
  assert.equal(result.fullAccess, false);
  assert.equal(result.aiReport, null);
});

test("missing report, missing RPC, RPC denial and legacy envelope fail closed without data fallback", async () => {
  for (const db of [client(null), client(null, { code: "PGRST202" }), client(null, { code: "42501" }), client([row()])]) {
    await assert.rejects(readGeneratedReportProjection(db, REPORT_ID), (error) => error.status === 503);
  }
});

test("invalid report ID does not call any database method", async () => {
  for (const id of [null, "another-account-id", "", undefined]) {
    const db = client(row());
    await assert.rejects(readGeneratedReportProjection(db, id), (error) => error.status === 503);
    assert.equal(db.calls.length, 0);
  }
});

test("malformed access metadata and hidden full analytics are rejected", async () => {
  const changes = [
    { id: "20000000-0000-4000-8000-000000000002" },
    { full_access: undefined }, { preview_locked: undefined }, { payments_enabled: undefined },
    { subscription_required: undefined }, { preview_limit: 7 }, { max_questions: 41 },
    { total_questions: 41 }, { total_questions: -1 }, { returned_questions: 40 },
    { preview_locked: false }, { questions: questions(7), returned_questions: 7 },
    { ai_report: { summary: "HIDDEN QUESTION SENTINEL" } },
    { questions: [{ id: "q-1", question_text: "" }], returned_questions: 1 },
    { questions: [{ id: "q-1", question_text: "a" }, { id: "q-1", question_text: "b" }], returned_questions: 2 },
  ];
  for (const change of changes) {
    await assert.rejects(readGeneratedReportProjection(client({ ...row(), ...change }), REPORT_ID),
      (error) => error.status === 503, JSON.stringify(change));
  }
});

test("local generator persists its full report but returns only authenticated authorized projection", async () => {
  const source = await readFile(new URL("../supabase/functions/syllabus-search/index.ts", import.meta.url), "utf8");
  const start = source.indexOf("const authorizedReport = await readGeneratedReportProjection(userClient, reportId)");
  assert.ok(start > source.indexOf('.from("syllabus_search_report")'));
  const response = source.slice(start);
  assert.match(response, /\.\.\.authorizedReport/);
  assert.doesNotMatch(response, /questions:\s*matchedQuestions|\baiReport\s*,/);
  assert.doesNotMatch(response, /readGeneratedReportProjection\(db,/);
});

test("generated-report UI honors server lock and fixed six-row preview instead of local free-limit config", async () => {
  const source = await readFile(new URL("../src/pages/SyllabusSearchPage.jsx", import.meta.url), "utf8");
  assert.match(source, /typeof result\?\.previewLocked === "boolean"/);
  assert.match(source, /previewLocked \? questions\.slice\(0, 6\) : questions/);
  assert.doesNotMatch(source, /freeQuestionLimit/);
});
