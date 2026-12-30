import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSyllabusReportSettings,
  normalizeSyllabusSearchResponse,
  validateSyllabusSearchInput,
} from "../src/lib/syllabusReportAccess.js";
import {
  clearSyllabusSearchDraft,
  normalizeSyllabusSearchDraft,
  readSyllabusSearchDraft,
  saveSyllabusSearchDraft,
} from "../src/utils/syllabusSearchDraft.js";

const questionId = "00000000-0000-4000-8000-000000000010";
const subjectId = "00000000-0000-4000-8000-000000000011";

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("syllabus policy normalizer fails closed and preserves fixed bounds", () => {
  assert.deepEqual(normalizeSyllabusReportSettings({ signinRequired: true, previewLimit: 6, maxQuestions: 40, updatedAt: null }), {
    signinRequired: true,
    previewLimit: 6,
    maxQuestions: 40,
    updatedAt: null,
  });
  assert.equal(normalizeSyllabusReportSettings({ signinRequired: "true", previewLimit: 6, maxQuestions: 40 }), null);
  assert.equal(normalizeSyllabusReportSettings({ signinRequired: true, previewLimit: 7, maxQuestions: 40 }), null);
});

test("search response normalizer rejects hidden or oversized preview data", () => {
  const base = {
    questions: [{ id: questionId, question_text: "Explain the protocol", topic_name: "Routing", unit_number: 2 }],
    totalQuestions: 8,
    returnedQuestions: 1,
    previewLimit: 6,
    maxQuestions: 40,
    signinRequired: true,
    previewLocked: true,
    subscriptionRequired: false,
    retrieval: { mode: "keyword" },
    message: null,
  };
  assert.equal(normalizeSyllabusSearchResponse(base).questions.length, 1);
  assert.equal(normalizeSyllabusSearchResponse({ ...base, returnedQuestions: 7 }), null);
  assert.equal(normalizeSyllabusSearchResponse({ ...base, totalQuestions: 41 }), null);
  assert.equal(normalizeSyllabusSearchResponse({ ...base, retrieval: { mode: "hybrid" } }), null);
});

test("search input is bounded to a valid subject and 8000 characters", () => {
  assert.equal(validateSyllabusSearchInput({ subjectId, text: "  modules and topics  " }).value.text, "modules and topics");
  assert.equal(validateSyllabusSearchInput({ subjectId, text: "x".repeat(8001) }).ok, false);
  assert.equal(validateSyllabusSearchInput({ subjectId: "not-a-uuid", text: "topics" }).ok, false);
});

test("draft storage keeps valid catalog context and drops forged or oversized fields", () => {
  const store = storage();
  assert.equal(saveSyllabusSearchDraft({
    text: "  Module 1 topics  ",
    subject: { id: subjectId, label: "BCS302 Data Link Layer" },
    branchId: "00000000-0000-4000-8000-000000000012",
    semester: 3,
    resumeSearch: true,
    returnPath: "/search/syllabus",
  }, store), true);
  assert.deepEqual(readSyllabusSearchDraft(store), {
    text: "Module 1 topics",
    subject: { id: subjectId, label: "BCS302 Data Link Layer" },
    branchId: "00000000-0000-4000-8000-000000000012",
    programId: null,
    universityId: null,
    semester: 3,
    resumeSearch: true,
    returnPath: "/search/syllabus",
  });
  const bounded = normalizeSyllabusSearchDraft({ text: "x".repeat(9000), subject: { id: "bad", label: "forged" } });
  assert.equal(bounded.subject, null);
  assert.equal(bounded.text.length, 8000);
  clearSyllabusSearchDraft(store);
  assert.equal(readSyllabusSearchDraft(store), null);
});
