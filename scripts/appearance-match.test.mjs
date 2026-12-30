import test from "node:test";
import assert from "node:assert/strict";
import { getAppearanceMatchScore } from "../src/utils/appearanceMatch.js";

const question = {
  id: "question-1",
  question_text: "Explain briefly regarding the international law of the sea and the key aspects included.",
};

function appearance(overrides = {}) {
  return {
    question_id: question.id,
    question_text: question.question_text,
    similarity_score: 0,
    ...overrides,
  };
}

test("turns an exact wording match with a zero placeholder into 100%", () => {
  assert.equal(getAppearanceMatchScore(appearance({ similarity_score: 0 }), question), 1);
});

test("turns an exact wording match with a missing score into 100%", () => {
  assert.equal(getAppearanceMatchScore(appearance({ similarity_score: null }), question), 1);
});

test("preserves a real approximate score for different wording", () => {
  assert.equal(
    getAppearanceMatchScore(
      appearance({ question_text: "Explain the principal aspects of the law of the sea.", similarity_score: 0.93 }),
      question,
    ),
    0.93,
  );
});

test("preserves a legitimate zero for different wording", () => {
  assert.equal(
    getAppearanceMatchScore(
      appearance({ question_text: "Describe the territorial sea and its legal limits.", similarity_score: 0 }),
      question,
    ),
    0,
  );
});

test("does not fabricate a score when wording and similarity are missing or invalid", () => {
  assert.equal(getAppearanceMatchScore({ question_text: null, similarity_score: null }, question), null);
  assert.equal(getAppearanceMatchScore({ question_text: "A different question", similarity_score: NaN }, question), null);
  assert.equal(getAppearanceMatchScore({ question_text: "A different question", similarity_score: 1.01 }, question), null);
  assert.equal(getAppearanceMatchScore({ question_text: "A different question", similarity_score: "0.93" }, question), null);
});

test("does not erase meaningful math-number differences while normalizing formatting", () => {
  const mathQuestion = { id: "math-1", question_text: "Find the value of x² + 2x + 1." };
  assert.equal(
    getAppearanceMatchScore(
      { question_id: mathQuestion.id, question_text: "Find the value of x² + 2x + 1.", similarity_score: 0 },
      mathQuestion,
    ),
    1,
  );
  assert.equal(
    getAppearanceMatchScore(
      { question_id: mathQuestion.id, question_text: "Find the value of x³ + 2x + 1.", similarity_score: 0 },
      mathQuestion,
    ),
    0,
  );
  assert.equal(
    getAppearanceMatchScore(
      { question_id: mathQuestion.id, question_text: "Find the value of x² + 3x + 1.", similarity_score: 0.93 },
      mathQuestion,
    ),
    0.93,
  );
});


test("canonical Unicode and whitespace normalize without flattening mathematical notation", () => {
  assert.equal(getAppearanceMatchScore({ question_text: "  Explain\n cafe\u0301. ", similarity_score: 0 }, { question_text: "Explain café." }), 1);
  assert.equal(getAppearanceMatchScore({ question_text: "Evaluate x2.", similarity_score: 0 }, { question_text: "Evaluate x²." }), 0);
  assert.equal(getAppearanceMatchScore({ question_text: "Describe H2O.", similarity_score: null }, { question_text: "Describe H₂O." }), null);
});
