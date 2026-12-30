import test from "node:test";
import assert from "node:assert/strict";

// Intentionally fixed staging-only, read-only checks. Never follow returned file URLs.
const ENDPOINT = "https://oxzejyvnegziudlolxow.supabase.co/functions/v1/student-page-data";
const SUBJECT = "739b8190-ab38-49b8-989a-b66c7382d91c";
const MAX_BYTES = 2 * 1024 * 1024;
const PAGE_KEYS = ["dashboard", "mostAppeared", "predictionAnalysis", "mostTopics", "mostKeywords", "predicted", "browsePaper", "bookmarks", "syllabusSearch", "insights", "insightReport", "compareQuestionPaper", "vtuResults", "subscriptions", "details"];
const questionKeys = ["id", "question_text", "content", "marks", "question_type", "difficulty", "concept", "keywords", "occurrence_count", "ai_importance_score", "topic_id", "topic_name", "unit_number"];

async function call(body, { status = 200, headers = {} } = {}) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    credentials: "omit",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  assert.equal(response.status, status, `${body.action}: ${text.slice(0, 200)}`);
  assert.ok(Buffer.byteLength(text) <= MAX_BYTES);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  return JSON.parse(text);
}

let questionsPromise;
let papersPromise;
let schemesPromise;
const questions = () => questionsPromise ??= call({ action: "questions", subjectId: SUBJECT, pageKey: "mostAppeared" });
const papers = () => papersPromise ??= call({ action: "papers", subjectId: SUBJECT, pageKey: "browsePaper" });
const schemes = () => schemesPromise ??= call({ action: "schemes", subjectId: SUBJECT });

test("public policy has exactly the fifteen registered boolean rows", async () => {
  const result = await call({ action: "access" });
  assert.deepEqual(result.data.map((row) => row.page_key), PAGE_KEYS);
  assert.ok(result.data.every((row) => typeof row.login_required === "boolean"));
  if (process.env.EXPECT_ALL_STUDENT_PAGES_PUBLIC === "1") {
    assert.ok(result.data.every((row) => row.login_required === false));
  }
});

test("public paywall display contains only safe display settings", async () => {
  const { data } = await call({ action: "publicSettings" });
  assert.equal(typeof data.payments_enabled, "boolean");
  assert.deepEqual(Object.keys(data).sort(), ["payments_enabled", "free_question_limit", "free_topics_count", "free_keywords_count", "free_questions_per_section", "free_papers_count", "donation_button_enabled"].sort());
});

test("existing BCS302 questions are populated and academically whitelisted", async () => {
  const result = await questions();
  assert.ok(result.data.length > 0 && result.data.length <= 1000);
  assert.equal(result.meta.returned, result.data.length);
  for (const row of result.data) {
    assert.deepEqual(Object.keys(row).sort(), [...questionKeys].sort());
    assert.ok(row.id && (row.question_text || row.content));
    assert.equal(row.embedding, undefined);
    assert.equal(row.solution, undefined);
    assert.equal(row.user_id, undefined);
  }
});

test("an invalid optional bearer does not break an otherwise-public view", async () => {
  const result = await call({ action: "questions", subjectId: SUBJECT, pageKey: "mostAppeared" }, { headers: { Authorization: "Bearer invalid-test-token" } });
  assert.ok(result.data.length > 0);
});

test("completed-paper schemes and server-side scheme ranking work", async () => {
  const schemeResult = await schemes();
  assert.ok(schemeResult.data.length > 0);
  const result = await call({ action: "questions", subjectId: SUBJECT, schemeIds: [schemeResult.data[0].id], pageKey: "mostAppeared" });
  assert.ok(result.data.length > 0);
  assert.ok(result.data.every((row) => row.occurrence_count > 0));
});

test("topics and topic units remain bounded public academic metadata", async () => {
  const { data } = await call({ action: "topics", subjectId: SUBJECT, pageKey: "mostTopics" });
  assert.ok(data.length > 0);
  const units = await call({ action: "topicUnits", topicIds: data.slice(0, 10).map((row) => row.id) });
  assert.equal(units.data.length, Math.min(data.length, 10));
  assert.ok(units.data.every((row) => Object.keys(row).every((key) => ["id", "unit_number"].includes(key))));
});

test("paper metadata and child questions read existing completed records only", async () => {
  const { data } = await papers();
  assert.ok(data.length > 0 && data.length <= 100);
  assert.ok(data.every((paper) => paper.processing_status === "completed"));
  const children = await call({ action: "paperQuestions", paperId: data[0].id });
  assert.ok(children.data.length > 0);
  assert.ok(children.data.every((row) => row.question?.id));
});

test("question appearances contain completed academic metadata without private fields", async () => {
  const question = (await questions()).data[0];
  const { data } = await call({ action: "appearances", questionId: question.id, pageKey: "mostAppeared" });
  assert.ok(data.length > 0);
  assert.ok(data.every((row) => row.question_paper?.processing_status === "completed"));
  assert.ok(data.every((row) => row.user_id === undefined && row.answer === undefined));
});

test("retrospective summary and shortlist retain real RPC fields without generating", async () => {
  const { data } = await call({ action: "predictionStats", subjectId: SUBJECT });
  assert.equal(data.eligible, true);
  assert.ok(data.prior_paper_count >= 4);
  assert.ok(data.latest_paper?.id);
  assert.ok(data.preparedness?.question_count > 0);
  assert.ok(data.ranked_prior_questions.length > 0 && data.ranked_prior_questions.length <= 40);
  assert.equal(data.ai_report, undefined);
});

test("official syllabus reads return stored text, not PDFs", async () => {
  const list = await call({ action: "syllabusList", scheme: 2022 });
  assert.ok(list.data.length > 0);
  assert.ok(list.data.every((row) => row.source_pdf === undefined));
  const content = await call({ action: "syllabusContent", id: list.data[0].id });
  assert.equal(content.data.id, list.data[0].id);
  assert.equal(typeof content.data.content, "string");
  assert.equal(content.data.source_pdf, undefined);
});

test("invalid actions, identifiers and page bindings fail before arbitrary reads", async () => {
  await call({ action: "process-paper" }, { status: 400 });
  await call({ action: "questions", subjectId: "not-a-uuid" }, { status: 400 });
  await call({ action: "questions", subjectId: SUBJECT, pageKey: "details" }, { status: 400 });
  await call({ action: "publicSettings", table: "app_user" }, { status: 400 });
  await call({ action: "syllabusContent", id: "00000000-0000-4000-8000-000000000001", extra: "x".repeat(17000) }, { status: 413 });
});

test("CORS preflight is public and non-POST methods are rejected", async () => {
  const options = await fetch(ENDPOINT, { method: "OPTIONS", signal: AbortSignal.timeout(30000) });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("access-control-allow-origin"), "*");
  const get = await fetch(ENDPOINT, { method: "GET", signal: AbortSignal.timeout(30000) });
  assert.equal(get.status, 405);
});
