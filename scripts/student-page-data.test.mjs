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

function reportId(number) {
  return `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
}

function reportFixture({ signinRequired = true, completedPaperCount = 4, subjectName = "Computer Networks" } = {}) {
  const db = fixture();
  db.tables.subject[0].full_name = subjectName;
  db.tables.syllabus_report_access = [{ id: 1, signin_required: signinRequired, updated_at: "2026-12-30T00:00:00.000Z" }];
  const reportTopics = Array.from({ length: 6 }, (_, index) => ({
    id: reportId(50 + index), subject_id: subjectId, name: `Module ${index + 1} cache`, unit_number: index + 1, is_active: true,
  }));
  db.tables.topic = reportTopics;
  const reportQuestions = Array.from({ length: 48 }, (_, index) => ({
    id: reportId(100 + index), topic_id: reportTopics[index % reportTopics.length].id,
    university_id: universityId, question_text: `Cache memory networking question ${index + 1}`,
    content: { stem: `Cache memory networking question ${index + 1}`, solution: "must not be returned" },
    marks: 10, question_type: "theory", difficulty: "Medium", concept: "Cache memory",
    keywords: ["cache", "memory", "networking"], occurrence_count: 100 - index, ai_importance_score: 5, is_active: true,
  }));
  db.tables.question = reportQuestions;
  const basePaper = db.tables.question_paper[0];
  const reportPapers = Array.from({ length: completedPaperCount }, (_, index) => ({
    ...basePaper, id: reportId(200 + index), year: 2020 + index,
  }));
  db.tables.question_paper = reportPapers;
  db.tables.question_appearance = reportPapers.flatMap((paper) => reportQuestions.map((question) => ({
    id: reportId(400 + (paper.year - 2020) * 100 + Number(question.id.slice(-3))),
    question_id: question.id, question_paper_id: paper.id,
  })));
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

test("syllabus report settings expose only the bounded public contract and fail closed when missing", async () => {
  const db = reportFixture({ signinRequired: true });
  const settings = await call(db, { action: "syllabusReportSettings" });
  assert.equal(settings.response.status, 200);
  assert.deepEqual(settings.json.data, {
    signinRequired: true, previewLimit: 6, maxQuestions: 40, updatedAt: "2026-12-30T00:00:00.000Z",
  });
  delete db.tables.syllabus_report_access;
  const unavailable = await call(db, { action: "syllabusReportSettings" });
  assert.equal(unavailable.response.status, 503);
  db.tables.syllabus_report_access = [{ id: 1, signin_required: "true", updated_at: "not-a-timestamp" }];
  const malformed = await call(db, { action: "syllabusReportSettings" });
  assert.equal(malformed.response.status, 503);
});

test("syllabus report preview locks only the guest slice and signed-in users receive the full selected set", async () => {
  const db = reportFixture({ signinRequired: true });
  const guest = await call(db, { action: "syllabusSearch", subjectId, text: "cache memory networking" });
  assert.equal(guest.response.status, 200);
  const { normalizeSyllabusSearchResponse } = await import("../src/lib/syllabusReportAccess.js");
  const clientResult = normalizeSyllabusSearchResponse(guest.json.data);
  assert.ok(clientResult, "actual server envelope must be consumable by the frontend normalizer");
  assert.equal(clientResult.returnedQuestions, 6);
  assert.equal(guest.json.data.questions.length, 6);
  assert.equal(guest.json.data.totalQuestions, 40);
  assert.equal(guest.json.data.returnedQuestions, 6);
  assert.equal(guest.json.data.previewLocked, true);
  assert.equal(guest.json.data.signinRequired, true);
  assert.equal(guest.json.data.retrieval.mode, "keyword");
  assert.equal(JSON.stringify(guest.json).includes("question 7"), false);
  assert.equal(guest.json.data.questions.every((row) => row.content?.solution === undefined), true);

  const signedIn = await call(db, { action: "syllabusSearch", subjectId, text: "cache memory networking" }, { Authorization: "Bearer valid-token" });
  assert.equal(signedIn.response.status, 200);
  assert.equal(signedIn.json.data.questions.length, 40);
  assert.equal(signedIn.json.data.totalQuestions, 40);
  assert.equal(signedIn.json.data.returnedQuestions, 40);
  assert.equal(signedIn.json.data.previewLocked, false);
  assert.equal(new Set(signedIn.json.data.questions.map((row) => row.id)).size, 40);
  const modules = new Map();
  for (const row of signedIn.json.data.questions) modules.set(row.unit_number, (modules.get(row.unit_number) ?? 0) + 1);
  assert.ok([...modules.values()].every((count) => count <= 8));
});

test("admin report switch off unlocks guests but the whole-page policy and forged tokens still fail safely", async () => {
  const open = reportFixture({ signinRequired: false });
  const guest = await call(open, { action: "syllabusSearch", subjectId, text: "cache memory" }, { Authorization: "Bearer forged-token" });
  assert.equal(guest.response.status, 200);
  assert.equal(guest.json.data.questions.length, 40);
  assert.equal(guest.json.data.previewLocked, false);

  const protectedPage = reportFixture({ signinRequired: false });
  protectedPage.tables.student_page_access = pageRows(true, []);
  const denied = await call(protectedPage, { action: "syllabusSearch", subjectId, text: "cache memory" });
  assert.equal(denied.response.status, 401);
  const invalidToken = await call(protectedPage, { action: "syllabusSearch", subjectId, text: "cache memory" }, { Authorization: "Bearer forged-token" });
  assert.equal(invalidToken.response.status, 401);
});

test("paid subject restrictions remain independent of report sign-in and do not expose hidden counts", async () => {
  const db = reportFixture({ signinRequired: false });
  db.tables.paywall_settings[0].free_question_limit = 2;
  db.tables.subject_pricing = [{ subject_id: subjectId, is_active: true, base_amount: 99, currency: "INR", validity_days: 90 }];
  const result = await call(db, { action: "syllabusSearch", subjectId, text: "cache memory" });
  assert.equal(result.response.status, 200);
  assert.equal(result.json.data.subscriptionRequired, true);
  assert.equal(result.json.data.totalQuestions, 40);
  assert.equal(result.json.data.returnedQuestions, 2);
  assert.equal(result.json.data.previewLocked, false);
  assert.equal(result.json.data.signinRequired, false);
});

test("syllabus report requires four completed papers, validates text and subject scope, and performs no RPC/write work", async () => {
  const insufficient = reportFixture({ completedPaperCount: 3 });
  const noCorpus = await call(insufficient, { action: "syllabusSearch", subjectId, text: "cache memory" });
  assert.equal(noCorpus.response.status, 200);
  assert.equal(noCorpus.json.data.totalQuestions, 0);
  assert.match(noCorpus.json.data.message, /four completed papers/i);

  assert.equal(parseStudentPageDataRequest({ action: "syllabusSearch", subjectId, text: "x".repeat(8001) }).ok, false);
  assert.equal(parseStudentPageDataRequest({ action: "syllabusSearch", subjectId, text: "cache", pageKey: "syllabusSearch" }).ok, false);
  assert.equal(parseStudentPageDataRequest({ action: "syllabusSearch", subjectId, text: "   " }).ok, false);

  const unrelated = reportFixture();
  const originalQuestionCount = unrelated.tables.question.length;
  const originalPaperCount = unrelated.tables.question_paper.length;
  let rpcCalls = 0;
  unrelated.rpc = async () => { rpcCalls += 1; throw new Error("LLM/RPC must not be called"); };
  const result = await call(unrelated, { action: "syllabusSearch", subjectId: otherSubjectId, text: "cache memory" });
  assert.equal(result.response.status, 503);
  assert.equal(rpcCalls, 0);
  assert.equal(unrelated.tables.question.length, originalQuestionCount);
  assert.equal(unrelated.tables.question_paper.length, originalPaperCount);
});

test("networking DLL matching is subject-specific and reports actual unmatched counts", async () => {
  const networking = reportFixture({ signinRequired: false, subjectName: "Computer Networks" });
  for (const question of networking.tables.question) question.keywords = ["data", "link", "layer", "dll"];
  const dll = await call(networking, { action: "syllabusSearch", subjectId, text: "Data Link Layer DLL" });
  assert.equal(dll.response.status, 200);
  assert.equal(dll.json.data.retrieval.mode, "keyword");
  assert.equal(dll.json.data.totalQuestions, 40);

  const nonNetworking = reportFixture({ signinRequired: false, subjectName: "Operating Systems" });
  const noMatch = await call(nonNetworking, { action: "syllabusSearch", subjectId, text: "Data Link Layer" });
  assert.equal(noMatch.response.status, 200);
  assert.equal(noMatch.json.data.totalQuestions, 0);
  assert.equal(noMatch.json.data.returnedQuestions, 0);
  assert.equal(noMatch.json.data.questions.length, 0);
});


test("appearance and paper-question reads preserve unknown similarity without changing real scores", async () => {
  const samples = [
    [undefined, null], [null, null], ["", null], ["   ", null],
    [false, null], [true, null], [[], null], [{}, null],
    ["invalid", null], [-0.1, null], [1.01, null], [Infinity, null],
    [0, 0], [0.93, 0.93], [1, 1], ["0.93", 0.93],
  ];
  for (const action of ["appearances", "paperQuestions"]) {
    const db = fixture({ paymentsEnabled: false });
    db.tables.question[0].topic = db.tables.topic[0];
    const base = db.tables.question_appearance[0];
    db.tables.question_appearance = samples.map(([score], index) => ({
      ...base,
      id: reportId(900 + index),
      question_id: questionId,
      question_paper: db.tables.question_paper[0],
      similarity_score: score,
    }));
    const body = action === "appearances"
      ? { action, questionId, pageKey: "mostAppeared", schemeIds: [] }
      : { action, paperId };
    const result = await call(db, body);
    assert.equal(result.response.status, 200, action);
    assert.deepEqual(result.json.data.map((row) => row.similarity_score), samples.map(([, expected]) => expected), action);
    assert.equal(result.json.meta.returned, samples.length, action);
  }
});

test("sanitizeAcademicContent and public paper reads preserve same-origin question-images and strip untrusted URLs", async () => {
  const stagingUrl = "https://oxzejyvnegziudlolxow.supabase.co";
  const validImageUrl = `${stagingUrl}/storage/v1/object/public/question-images/${paperId}/2b-diagram-0.png?v=df3f324d13`;
  const rawContent = {
    context: "For the figure shown below calculate the current in 2Ω resistor",
    images: [
      {
        url: validImageUrl,
        alt: "Circuit diagram with resistors and voltage sources",
        type: "diagram",
        hash: "df3f324d13b547484d992db8ca58d02a514939a941df1ad1c41daf459ad42585",
        phash: "6ada9e1625ad0a4a",
      },
      { url: "https://evil.example.com/diagram.png", alt: "External", type: "diagram" },
      { url: "javascript:alert(1)", alt: "XSS", type: "diagram" },
      { url: `${stagingUrl}/storage/v1/object/public/question-papers/secret.pdf`, alt: "Wrong bucket", type: "diagram" },
      { url: `${stagingUrl}/storage/v1/object/public/question-images/../question-papers/secret.pdf`, alt: "Traversal", type: "diagram" },
    ],
    visuals: [{ page: 1, box_2d: [0, 0, 100, 100], type: "diagram" }],
    solution: "private",
  };

  // Fail closed when supabaseUrl is omitted
  assert.deepEqual(sanitizeAcademicContent(rawContent), {
    context: "For the figure shown below calculate the current in 2Ω resistor",
  });

  // Preserve only sanitized same-origin question-images entries when supabaseUrl is provided
  assert.deepEqual(sanitizeAcademicContent(rawContent, stagingUrl), {
    context: "For the figure shown below calculate the current in 2Ω resistor",
    images: [
      {
        url: validImageUrl,
        alt: "Circuit diagram with resistors and voltage sources",
        type: "diagram",
      },
    ],
  });

  // End-to-end anonymous public paperQuestions, questions, and appearances reads include the diagram URL
  const db = fixture({ paymentsEnabled: false });
  db.tables.question[0].content = rawContent;
  db.tables.question[0].topic = db.tables.topic[0];
  db.tables.question_appearance[0].question_id = questionId;
  db.tables.question_appearance[0].content = rawContent;
  db.tables.question_appearance[0].question = db.tables.question[0];
  db.tables.question_appearance[0].question_paper = db.tables.question_paper[0];

  const paperResult = await call(db, { action: "paperQuestions", paperId });
  assert.equal(paperResult.response.status, 200);
  assert.deepEqual(paperResult.json.data[0].content.images, [
    { url: validImageUrl, alt: "Circuit diagram with resistors and voltage sources", type: "diagram" },
  ]);
  assert.deepEqual(paperResult.json.data[0].question.content.images, [
    { url: validImageUrl, alt: "Circuit diagram with resistors and voltage sources", type: "diagram" },
  ]);
  assert.equal(paperResult.json.data[0].content.images[0].hash, undefined);
  assert.equal(paperResult.json.data[0].content.visuals, undefined);

  const questionsResult = await call(db, { action: "questions", subjectId, pageKey: "mostAppeared", schemeIds: [] });
  assert.equal(questionsResult.response.status, 200);
  const diagramQuestion = questionsResult.json.data.find((q) => q.id === questionId);
  assert.ok(diagramQuestion);
  assert.deepEqual(diagramQuestion.content.images, [
    { url: validImageUrl, alt: "Circuit diagram with resistors and voltage sources", type: "diagram" },
  ]);

  const appearancesResult = await call(db, { action: "appearances", questionId, pageKey: "mostAppeared", schemeIds: [] });
  assert.equal(appearancesResult.response.status, 200);
  assert.deepEqual(appearancesResult.json.data[0].content.images, [
    { url: validImageUrl, alt: "Circuit diagram with resistors and voltage sources", type: "diagram" },
  ]);
});

test("paperQuestions prefers per-paper question_appearance.marks over canonical question.marks when linked across exams", async () => {
  const db = fixture({ paymentsEnabled: false });
  db.tables.question[0].marks = 8;
  db.tables.question[0].topic = db.tables.topic[0];
  db.tables.question_appearance[0].question_id = questionId;
  db.tables.question_appearance[0].marks = 6;
  db.tables.question_appearance[0].question = db.tables.question[0];

  const paperResult = await call(db, { action: "paperQuestions", paperId });
  assert.equal(paperResult.response.status, 200);
  assert.equal(paperResult.json.data[0].marks, 6);
  assert.equal(paperResult.json.data[0].question.marks, 6);

  // Falls back cleanly to canonical question.marks when appearance marks is null
  db.tables.question_appearance[0].marks = null;
  const fallbackResult = await call(db, { action: "paperQuestions", paperId });
  assert.equal(fallbackResult.response.status, 200);
  assert.equal(fallbackResult.json.data[0].marks, 8);
  assert.equal(fallbackResult.json.data[0].question.marks, 8);
});
