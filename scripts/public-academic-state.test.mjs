import test from "node:test";
import assert from "node:assert/strict";
import { groupModuleQuestions, rankKeywords, rankTopics } from "../src/utils/academicQuestions.js";
import { getReadAccessToken, setReadSession } from "../src/utils/readSession.js";

const rows = Array.from({ length: 72 }, (_, i) => ({ id: String(i), topic_id: String(i % 6), topic_name: `Topic ${i % 6}`,
  unit_number: i % 6, marks: 10, occurrence_count: 72 - i, keywords: [i % 2 ? " DLL " : "dll"] }));

test("public occurrence shortlist retains maximum 40 questions and 8 per module", () => {
  const groups = groupModuleQuestions(rows, 99);
  assert.equal(groups.flatMap((g) => g.questions).length, 40);
  assert.ok(groups.every((g) => g.questions.length <= 8));
  assert.equal(groups.at(-1).unit, 0);
  assert.equal(new Set(groups.flatMap((g) => g.questions).map((q) => q.id)).size, 40);
});

test("topics and keywords aggregate only the server-authorized pool with existing shapes", () => {
  const visible = rows.slice(0, 3);
  assert.equal(rankTopics(visible).reduce((sum, t) => sum + t.questionCount, 0), 3);
  assert.deepEqual(rankKeywords(visible), [{ keyword: "dll", questionCount: 3, totalAppearances: 213 }]);
});

test("anonymous, expired and malformed sessions do not attach account credentials", () => {
  for (const session of [null, {}, { user: { id: "fixture" }, access_token: "fixture", expires_at: 1 }]) {
    setReadSession(session);
    assert.equal(getReadAccessToken(), null);
  }
  setReadSession({ user: { id: "fixture" }, access_token: "fixture-token", expires_at: 200 });
  assert.equal(getReadAccessToken(100_000), "fixture-token");
  setReadSession(null);
  assert.equal(getReadAccessToken(), null);
});
