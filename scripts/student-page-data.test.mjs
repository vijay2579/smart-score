import test from "node:test";
import assert from "node:assert/strict";
import {
  handleStudentPageDataRequest,
  parseStudentPageDataRequest,
  sanitizeAcademicContent,
  sanitizePredictionStats,
  STUDENT_PAGE_KEYS,
} from "../supabase/functions/_shared/student-page-data.ts";

const subjectId = "00000000-0000-4000-8000-000000000010";
const topicId = "00000000-0000-4000-8000-000000000011";
const questionId = "00000000-0000-4000-8000-000000000012";
const paperId = "00000000-0000-4000-8000-000000000013";
const aliasId = "00000000-0000-4000-8000-000000000014";
const schemeId = "00000000-0000-4000-8000-000000000015";
const studentId = "00000000-0000-4000-8000-000000000016";
const questionTwoId = "00000000-0000-4000-8000-000000000017";
const questionThreeId = "00000000-0000-4000-8000-000000000018";
const otherSubjectId = "00000000-0000-4000-8000-000000000019";
const otherTopicId = "00000000-0000-4000-8000-00000000001a";
const appearanceId = "00000000-0000-4000-8000-00000000001b";
const inactiveAppearanceId = "00000000-0000-4000-8000-00000000001c";
const crossSubjectAppearanceId = "00000000-0000-4000-8000-00000000001d";
const inactiveTopicAppearanceId = "00000000-0000-4000-8000-00000000001e";
const universityId = "3ab5faeb-746d-471e-a626-bfa79ce126b3";
const programId = "a4f19e30-8dea-42ba-9f6c-8731daf3eae8";

function pageRows(loginRequired = false, publicPages = []) {
  return STUDENT_PAGE_KEYS.map((page_key) => ({ page_key, login_required: publicPages.includes(page_key) ? false : loginRequired, updated_at: "2026-12-30T00:00:00.000Z" }));
}

function matches(row, filters) {
  return filters.every(({ method, column, value }) => {
    if (method === "eq") return row?.[column] === value;
    if (method === "in") return Array.isArray(value) && value.includes(row?.[column]);
    if (method === "ilike") return String(row?.[column] ?? "").toLowerCase().includes(String(value).replace(/^%|%$/g, "").toLowerCase());
    return true;
  });
}

class FakeQuery {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.filters = [];
    this._limit = null;
    this._rows = null;
  }
  select() { return this; }
  eq(column, value) { this.filters.push({ method: "eq", column, value }); return this; }
  in(column, value) { this.filters.push({ method: "in", column, value }); return this; }
  ilike(column, value) { this.filters.push({ method: "ilike", column, value }); return this; }
  order() { return this; }
  range(from, to) { this._rows = [from, to]; return this; }
  limit(value) { this._limit = value; return this; }
  async execute() {
    let rows = (this.db.tables[this.table] ?? []).filter((row) => matches(row, this.filters));
    if (this._rows) rows = rows.slice(this._rows[0], this._rows[1] + 1);
    if (this._limit != null) rows = rows.slice(0, this._limit);
    return { data: rows, error: null };
  }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
  async maybeSingle() {
    const result = await this.execute();
    return { data: result.data[0] ?? null, error: null };
  }
}

function fixture({ requireLogin = false, publicPages = [], paid = false, freeQuestionLimit = 1, activeSubscription = false, admin = false, paymentsEnabled = true } = {}) {
  const subject = {
    id: subjectId,
    university_id: universityId,
    program_id: programId,
    branch_id: "00000000-0000-4000-8000-000000000020",
    is_active: true,
  };
  const topic = { id: topicId, subject_id: subjectId, name: "Memory systems", unit_number: 2, is_active: true };
  const question = {
    id: questionId,
    topic_id: topicId,
    question_text: "Explain memory hierarchy",
    content: { stem: "Explain memory hierarchy", embedding: [1, 2], sub_parts: [{ label: "a", text: "Compare cache", private: "omit" }] },
    marks: 10,
    question_type: "theory",
    difficulty: "Medium",
    concept: "Caching",
    keywords: ["cache", "memory"],
    occurrence_count: 4,
    ai_importance_score: 9,
    is_active: true,
  };
  const questionTwo = { ...question, id: questionTwoId, question_text: "Compare cache levels", marks: 5 };
  const questionThree = { ...question, id: questionThreeId, question_text: "Describe virtual memory", marks: 15 };
  const otherSubject = { id: otherSubjectId, university_id: universityId, program_id: programId, branch_id: subject.branch_id, is_active: true };
  const otherTopic = { id: otherTopicId, subject_id: otherSubjectId, name: "Other subject topic", unit_number: 1, is_active: true };
  const paper = {
    id: paperId,
    subject_alias_id: aliasId,
    year: 2025,
    session: "June",
    exam_variant: "REGULAR",
    pdf_url: "https://oxzejyvnegziudlolxow.supabase.co/storage/v1/object/public/question-papers/paper.pdf",
    storage_path: "VTU/BE/paper.pdf",
    total_questions: 10,
    processing_status: "completed",
    subject_alias: {
      id: aliasId,
      subject_id: subjectId,
      scheme_id: schemeId,
      subject,
      scheme: { id: schemeId, university_id: universityId, program_id: programId, is_active: true },
    },
  };
  const alias = { id: aliasId, subject_id: subjectId, scheme_id: schemeId, scheme: { id: schemeId, name: "2025 Scheme", year_start: 2025, year_end: null, university_id: universityId, program_id: programId, is_active: true } };
  const scheme = { id: schemeId, university_id: universityId, program_id: programId, is_active: true, name: "2025 Scheme", year_start: 2025, year_end: null };
  const validNestedQuestion = { id: questionId, is_active: true, content: question.content, marks: 10, question_type: "theory", difficulty: "Medium", question_text: question.question_text, topic: { id: topicId, subject_id: subjectId, is_active: true, name: topic.name } };
  const inactiveNestedQuestion = { ...validNestedQuestion, id: questionTwoId, is_active: false };
  const crossSubjectNestedQuestion = { ...validNestedQuestion, id: questionThreeId, topic: { id: otherTopicId, subject_id: otherSubjectId, is_active: true, name: otherTopic.name } };
  const inactiveTopicNestedQuestion = { ...validNestedQuestion, id: questionTwoId, topic: { id: topicId, subject_id: subjectId, is_active: false, name: topic.name } };
  const predictionQuestion = (id, text, extra = {}) => ({ id, question_text: text, content: { stem: text, solution: "private", embedding: [1, 2] }, marks: 10, question_type: "theory", topic_id: topicId, topic_name: topic.name, prior_appearance_count: 4, ...extra });
  const predictionStats = {
    eligible: true,
    prior_paper_count: 7,
    required_prior_papers: 4,
    latest_paper: { id: paperId, year: 2026, session: "JUN", sort_key: 202606, exam_variant: "REGULAR", storage_path: "private" },
    preparedness: { marks_rate: 5, topics_hit: 5, topics_rate: 100, total_marks: 200, topics_total: 5, question_hits: 1, question_rate: 4, prepared_marks: 10, question_count: 24, ai_report: "private" },
    ranked_prior_questions: [predictionQuestion(questionId, "Ranked memory question", { repeat_rank: 1, unit_number: 1 })],
    predicted_questions: [predictionQuestion(questionTwoId, "Predicted cache question", { appeared_on_latest_exam: false, unit_number: 1 })],
    prior_repeat_pool: [predictionQuestion(questionThreeId, "Repeat virtual memory question", { unit_number: 2 })],
    latest_exam_questions: [predictionQuestion(questionId, "Latest memory question", { was_predicted: true, matched_prior_question_id: questionTwoId, matched_prior_appearance_count: 2 })],
    user_id: studentId,
    ai_report: { prompt: "private", summary: "private" },
  };
  const appearances = [
    { id: appearanceId, question_paper_id: paperId, question_number: "1", question_text: "Valid appearance", content: { stem: "Valid appearance" }, similarity_score: 0.9, question: validNestedQuestion },
    { id: inactiveAppearanceId, question_paper_id: paperId, question_number: "2", question_text: "Inactive child", content: { stem: "Inactive child" }, similarity_score: 0.8, question: inactiveNestedQuestion },
    { id: crossSubjectAppearanceId, question_paper_id: paperId, question_number: "3", question_text: "Cross subject child", content: { stem: "Cross subject child" }, similarity_score: 0.7, question: crossSubjectNestedQuestion },
    { id: inactiveTopicAppearanceId, question_paper_id: paperId, question_number: "4", question_text: "Inactive topic child", content: { stem: "Inactive topic child" }, similarity_score: 0.6, question: inactiveTopicNestedQuestion },
  ];
  const db = {
    tables: {
      student_page_access: pageRows(requireLogin, publicPages),
      subject: [subject],
      topic: [topic, otherTopic],
      question: [question, questionTwo, questionThree],
      other_subject: [otherSubject],
      question_paper: [paper],
      subject_alias: [alias],
      scheme: [scheme],
      paywall_settings: [{ id: 1, payments_enabled: paymentsEnabled, free_question_limit: freeQuestionLimit, free_topics_count: 3, free_keywords_count: 3, free_questions_per_section: 1, free_papers_count: 3, donation_button_enabled: true }],
      subject_pricing: paid ? [{ subject_id: subjectId, is_active: true, base_amount: 99, currency: "INR", validity_days: 90 }] : [],
      app_user: [{ id: studentId, is_admin: admin }],
      subscription: activeSubscription ? [{ user_id: studentId, subject_id: subjectId, status: "active", expires_at: "2027-12-30T00:00:00.000Z" }] : [],
      question_appearance: appearances,
      vtu_syllabus: [{ id: "00000000-0000-4000-8000-000000000021", scheme: 2025, code: "1BCS101", title: "Memory", semester: 1, branches: ["CSE"], content: "MODULE-1: Memory\nCache" }],
    },
    from(table) { return new FakeQuery(this, table); },
    async rpc(name) {
      if (name === "get_question_appearance_counts_by_scheme") return { data: [{ question_id: questionId, appearance_count: 2 }], error: null };
      if (name === "get_prediction_retrospective_analysis") return { data: predictionStats, error: null };
      throw new Error(`unexpected rpc ${name}`);
    },
    auth: { async getUser() { return { data: { user: { id: studentId } }, error: null }; } },
  };
  return db;
}

function request(body, headers = {}) {
  return new Request("https://student-page-data.test", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}

async function call(db, body, headers = {}) {
  const response = await handleStudentPageDataRequest(request(body, headers), {
    db,
    authenticate: async (token) => token === "valid-token" ? { id: studentId } : null,
  }, "https://oxzejyvnegziudlolxow.supabase.co");
  return { response, json: await response.json() };
}

test("request parser and sanitizers reject proxies and remove private content", () => {
  assert.equal(parseStudentPageDataRequest({ action: "table", table: "question" }).ok, false);
  assert.equal(parseStudentPageDataRequest({ action: "questions", subjectId, pageKey: "details" }).ok, false);
  assert.equal(parseStudentPageDataRequest({ action: "topicUnits", topicIds: Array(201).fill(topicId) }).ok, false);
  assert.equal(parseStudentPageDataRequest({ action: "syllabusList", scheme: "2025" }).ok, true);
  assert.deepEqual(sanitizeAcademicContent({ stem: "safe", embedding: [1], solution: "private" }), { stem: "safe" });
  const sanitized = sanitizePredictionStats({
    eligible: true,
    prior_paper_count: 7,
    latest_paper: { id: paperId, year: 2026, session: "JUN", storage_path: "private" },
    ranked_prior_questions: [{ id: questionId, question_text: "safe", content: { stem: "safe", solution: "private", embedding: [1] }, marks: 10 }],
    user_id: studentId,
    ai_report: { prompt: "private" },
  });
  assert.equal(sanitized.eligible, true);
  assert.equal(sanitized.prior_paper_count, 7);
  assert.equal(sanitized.latest_paper.storage_path, undefined);
  assert.equal(sanitized.ranked_prior_questions[0].content.solution, undefined);
  assert.equal(sanitized.user_id, undefined);
  assert.equal(sanitized.ai_report, undefined);
});

test("access is an exact fifteen-row public policy read and defaults are public", async () => {
  const db = fixture();
  const access = await call(db, { action: "access" });
  assert.equal(access.response.status, 200);
  assert.equal(access.json.data.length, 15);
  assert.deepEqual(access.json.data.map((row) => row.page_key), [...STUDENT_PAGE_KEYS]);
  const settings = await call(db, { action: "publicSettings" });
  assert.equal(settings.response.status, 200);
  assert.equal(settings.json.data.free_question_limit, 1);
  assert.equal(settings.response.headers.get("cache-control"), "no-store");
});

test("anonymous academic reads are public by default, use scheme counts, and strip private fields", async () => {
  const db = fixture();
  const result = await call(db, { action: "questions", subjectId, schemeIds: [schemeId], search: "memory", pageKey: "mostAppeared" }, { Authorization: "Bearer malformed" });
  assert.equal(result.response.status, 200);
  assert.equal(result.json.data[0].id, questionId);
  assert.equal(result.json.data[0].occurrence_count, 2);
  assert.equal(result.json.data[0].embedding, undefined);
  assert.equal(result.json.data[0].content.embedding, undefined);
});

test("page policy and paid preview are enforced server-side", async () => {
  const protectedDb = fixture({ requireLogin: true, paid: true });
  const anonymous = await call(protectedDb, { action: "questions", subjectId, pageKey: "mostAppeared" });
  assert.equal(anonymous.response.status, 401);
  const invalid = await call(protectedDb, { action: "questions", subjectId, pageKey: "mostAppeared" }, { Authorization: "Bearer expired" });
  assert.equal(invalid.response.status, 401);

  const guestDb = fixture({ paid: true, freeQuestionLimit: 0 });
  const guest = await call(guestDb, { action: "questions", subjectId, pageKey: "mostAppeared" });
  assert.equal(guest.response.status, 200);
  assert.deepEqual(guest.json.data, []);
  assert.equal(guest.json.meta.preview, true);
  const signedIn = await call(guestDb, { action: "questions", subjectId, pageKey: "mostAppeared" }, { Authorization: "Bearer valid-token" });
  assert.equal(signedIn.response.status, 200);
  assert.equal(signedIn.json.data.length, 0); // valid sign-in without a subscription remains a paid preview
});

test("prediction stats preserve the real RPC contract and cap guest IDs across every question list", async () => {
  const guest = await call(fixture({ paid: true, freeQuestionLimit: 2 }), { action: "predictionStats", subjectId, schemeIds: [] });
  assert.equal(guest.response.status, 200);
  assert.equal(guest.json.data.prior_paper_count, 7);
  assert.equal(guest.json.data.required_prior_papers, 4);
  assert.deepEqual(guest.json.data.latest_paper, { id: paperId, year: 2026, session: "JUN", sort_key: 202606, exam_variant: "REGULAR" });
  assert.deepEqual(guest.json.data.preparedness, { marks_rate: 5, topics_hit: 5, topics_rate: 100, total_marks: 200, topics_total: 5, question_hits: 1, question_rate: 4, prepared_marks: 10, question_count: 24 });
  assert.equal(guest.json.data.preview, true);
  assert.equal(guest.json.meta.preview, true);
  const guestLists = ["ranked_prior_questions", "predicted_questions", "prior_repeat_pool", "latest_exam_questions"];
  const guestIds = new Set(guestLists.flatMap((key) => guest.json.data[key] ?? []).map((row) => row.id));
  assert.equal(guestIds.size, 2);
  assert.equal(guest.json.data.ranked_prior_questions[0].content.solution, undefined);
  assert.equal(guest.json.data.ranked_prior_questions[0].content.embedding, undefined);
  assert.equal(guest.json.data.latest_exam_questions[0].ai_prepared, undefined);

  const paid = await call(fixture({ paid: true, activeSubscription: true }), { action: "predictionStats", subjectId, schemeIds: [] }, { Authorization: "Bearer valid-token" });
  assert.equal(paid.response.status, 200);
  assert.equal(paid.json.data.preview, false);
  const paidIds = new Set(guestLists.flatMap((key) => paid.json.data[key] ?? []).map((row) => row.id));
  assert.equal(paidIds.size, 3);
  assert.equal(paid.json.data.predicted_questions[0].appeared_on_latest_exam, false);
});

test("shared metadata is denied when every academic page is protected but opens for one public academic page", async () => {
  const protectedDb = fixture({ requireLogin: true });
  const deniedUnits = await call(protectedDb, { action: "topicUnits", topicIds: [topicId] });
  const deniedSchemes = await call(protectedDb, { action: "schemes", subjectId });
  assert.equal(deniedUnits.response.status, 401);
  assert.equal(deniedSchemes.response.status, 401);

  const predictionPublicDb = fixture({ requireLogin: true, publicPages: ["predictionAnalysis"] });
  const publicUnits = await call(predictionPublicDb, { action: "topicUnits", topicIds: [topicId] });
  const publicSchemes = await call(predictionPublicDb, { action: "schemes", subjectId });
  assert.equal(publicUnits.response.status, 200);
  assert.equal(publicSchemes.response.status, 200);
  const boundTopics = await call(predictionPublicDb, { action: "topics", subjectId, pageKey: "mostTopics" });
  assert.equal(boundTopics.response.status, 401);
  const predictionBoundTopics = await call(predictionPublicDb, { action: "topics", subjectId, pageKey: "predictionAnalysis" });
  assert.equal(predictionBoundTopics.response.status, 200);
});

test("paper questions require active scoped children but permit a valid historical scheme", async () => {
  const db = fixture();
  db.tables.question_appearance[1].question_text = null;
  db.tables.question_appearance[1].question.question_text = "INELIGIBLE CHILD FALLBACK MUST NOT LEAK";
  const result = await call(db, { action: "paperQuestions", paperId });
  assert.equal(result.response.status, 200);
  assert.equal(result.json.data.length, 1);
  assert.equal(result.json.meta.total, 1);
  assert.equal(result.json.data[0].question.id, questionId);
  assert.equal(JSON.stringify(result.json).includes("INELIGIBLE CHILD FALLBACK"), false);

  db.tables.question_paper[0].subject_alias.scheme.is_active = false;
  db.tables.scheme[0].is_active = false;
  const historicalScheme = await call(db, { action: "paperQuestions", paperId });
  assert.equal(historicalScheme.response.status, 200);
  assert.equal(historicalScheme.json.data.length, 1);
  const historicalQuestions = await call(db, { action: "questions", subjectId, schemeIds: [schemeId], pageKey: "mostAppeared" });
  assert.equal(historicalQuestions.response.status, 200);
  assert.ok(historicalQuestions.json.data.length > 0);

  db.tables.question_paper[0].subject_alias.scheme.program_id = "00000000-0000-4000-8000-000000000999";
  const foreignScheme = await call(db, { action: "paperQuestions", paperId });
  assert.equal(foreignScheme.response.status, 503);
});

test("paid preview search only filters the authorized ranked preview", async () => {
  const db = fixture({ paid: true, freeQuestionLimit: 1 });
  db.tables.question.push({
    ...db.tables.question[0],
    id: "00000000-0000-4000-8000-000000000099",
    question_text: "A hidden low-ranked question about unique circuitry",
    occurrence_count: 0,
  });
  const result = await call(db, { action: "questions", subjectId, pageKey: "mostAppeared", search: "unique circuitry" });
  assert.equal(result.response.status, 200);
  assert.equal(result.json.meta.preview, true);
  assert.deepEqual(result.json.data, []);
});

test("scope validation, syllabus contract, and transport bounds fail closed", async () => {
  const db = fixture();
  const pricing = await call(db, { action: "subjectPricing", subjectId });
  assert.equal(pricing.response.status, 200);
  assert.equal(pricing.json.data, null);
  const syllabus = await call(db, { action: "syllabusList", scheme: 2025 });
  assert.equal(syllabus.response.status, 200);
  assert.equal(syllabus.json.data[0].code, "1BCS101");
  const oversized = await call(db, { action: "syllabusContent", id: "00000000-0000-4000-8000-000000000021", extra: "x".repeat(20000) });
  assert.equal(oversized.response.status, 413);
  const options = await handleStudentPageDataRequest(new Request("https://test", { method: "OPTIONS" }), { db });
  assert.equal(options.status, 204);
  const method = await handleStudentPageDataRequest(new Request("https://test", { method: "GET" }), { db });
  assert.equal(method.status, 405);
});
