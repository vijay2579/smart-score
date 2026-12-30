import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  NonRetryableProcessingError,
  canonicalQuestionNumberKey,
  classifyProcessingError,
  detectMarkGroupSumAnomalies,
  ensureQuestionTopics,
  extractMainQuestionNumber,
  extractQuestionNumberParts,
  findConflictingMarkGroups,
  findMissingSubParts,
  findMissingWholeNumbers,
  isDeterministicDbError,
  mergeQuestionsByNumber,
  normalizeMarks,
  normalizeQuestionNumber,
  pickFallbackMark,
  shouldRetryParseTriggerResponse,
} from "../supabase/functions/_shared/paper-processing-rules.ts";

test("Finding 1: question numbers canonicalize Q.-prefixed and punctuated formats consistently", () => {
  assert.equal(normalizeQuestionNumber("Q.4a"), "4a");
  assert.equal(normalizeQuestionNumber("Q. 5 (b)."), "5b");
  assert.equal(normalizeQuestionNumber("Question 10 c"), "10c");
  assert.equal(normalizeQuestionNumber("9.a"), "9a");
  assert.equal(normalizeQuestionNumber("7-b"), "7b");
  assert.equal(normalizeQuestionNumber("8"), "8");
  assert.equal(normalizeQuestionNumber("0a"), null);
  assert.equal(normalizeQuestionNumber("abc"), null);

  assert.equal(canonicalQuestionNumberKey("Q.9a"), canonicalQuestionNumberKey("9a"));
  assert.equal(canonicalQuestionNumberKey("Q. 4 (a)."), "4a");
  assert.equal(extractMainQuestionNumber("Q.4a"), 4);
  assert.deepEqual(extractQuestionNumberParts("Q.10(b)"), { main: 10, subPart: "b" });

  // Reproduce 1BBEE105: Q1..3 plain, Q4..8 with Q. prefix, Q9..10 plain -> 0 false missing numbers
  const bbeeQuestions = [
    "1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "3c",
    "Q.4a", "Q.4b", "Q.4c", "Q.5a", "Q.5b", "Q.5c",
    "Q.6a", "Q.6b", "Q.6c", "Q.7a", "Q.7b", "Q.7c",
    "Q.8a", "Q.8b", "Q.8c", "9a", "9b", "9c", "10a", "10b", "10c",
  ].map((question_number) => ({ question_number }));

  assert.deepEqual(findMissingWholeNumbers(bbeeQuestions), []);
  assert.deepEqual(findMissingSubParts(bbeeQuestions), []);

  // Genuine hole in Q.-prefixed paper is still detected accurately
  const withHole = bbeeQuestions.filter((q) => !q.question_number.includes("6"));
  assert.deepEqual(findMissingWholeNumbers(withHole), [6]);
});

test("Finding 2: mergeQuestionsByNumber deduplicates Q.9a vs 9a and reconciles null-mark fragments without false conflicts", () => {
  const merge = (a, b) => ({ ...a, ...b, stem: (b.stem?.length ?? 0) > (a.stem?.length ?? 0) ? b.stem : a.stem });

  // Same question returned as Q.9a (6 marks) and 9a (null marks from recovery) -> cleanly merged with 6 marks
  const mergedNullRecovery = mergeQuestionsByNumber(
    [
      { question_number: "Q.9a", stem: "Explain electrochemical corrosion mechanism in detail.", marks: 6, _source_page: 3 },
      { question_number: "9a", stem: "Explain electrochemical corrosion.", marks: null, _source_page: 3 },
    ],
    merge,
  );
  assert.equal(mergedNullRecovery.length, 1);
  assert.equal(mergedNullRecovery[0].question_number, "9a");
  assert.equal(mergedNullRecovery[0].marks, 6);
  assert.deepEqual(findConflictingMarkGroups(mergedNullRecovery), []);

  // Genuine conflicting non-null marks on Q.9a vs 9a -> preserved and surfaced by findConflictingMarkGroups
  const conflicted = mergeQuestionsByNumber(
    [
      { question_number: "Q.9a", stem: "Explain electrochemical corrosion.", marks: 6, _source_page: 3 },
      { question_number: "9a", stem: "Explain electrochemical corrosion.", marks: 8, _source_page: 4 },
    ],
    merge,
  );
  assert.equal(conflicted.length, 2);
  const groups = findConflictingMarkGroups(conflicted);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].key, "9a");
  assert.deepEqual(groups[0].distinctMarks, [6, 8]);
  assert.deepEqual(groups[0].pages, [3, 4]);
});

test("Finding 3: ensureQuestionTopics guarantees non-empty topic_name via sibling inheritance, unit match, or deterministic fallback", () => {
  const knownTopics = [
    { name: "Vector Calculus", unit_number: 1, is_active: true },
    { name: "Differential Equations", unit_number: 3, is_active: true },
    { name: "Laplace Transforms", unit_number: 4, is_active: true },
    { name: "Multiple Integrals", unit_number: 4, is_active: true },
  ];
  const questions = [
    { question_number: "1a", topic_name: "Vector Calculus", topic_unit_number: 1 },
    { question_number: "1b", topic_name: null, topic_unit_number: null },       // inherits sibling 1a
    { question_number: "Q.5a", topic_name: "   ", topic_unit_number: null },    // unique unit 3 match -> Differential Equations
    { question_number: "7a", topic_name: null, topic_unit_number: null },       // ambiguous unit 4 -> deterministic Module 4 - General
    { question_number: "12a", topic_name: "", topic_unit_number: null },        // outside 1..10 -> General / Unclassified
  ];

  const report = ensureQuestionTopics(questions, knownTopics);
  assert.equal(questions[0].topic_name, "Vector Calculus");
  assert.equal(questions[1].topic_name, "Vector Calculus");
  assert.equal(questions[1].topic_unit_number, 1);
  assert.equal(questions[2].topic_name, "Differential Equations");
  assert.equal(questions[2].topic_unit_number, 3);
  assert.equal(questions[3].topic_name, "Module 4 - General");
  assert.equal(questions[3].topic_unit_number, 4);
  assert.equal(questions[4].topic_name, "General / Unclassified");

  assert.deepEqual(report.inherited, ["1b"]);
  assert.deepEqual(report.fallback, ["5a", "7a", "12a"]);
  assert.ok(questions.every((q) => typeof q.topic_name === "string" && q.topic_name.trim().length > 0));
});

test("Finding 4: detectMarkGroupSumAnomalies catches 1BBEE105 Q10 summing to 22 vs modal 20", () => {
  const questions = [];
  for (let n = 1; n <= 9; n++) {
    questions.push(
      { question_number: `${n}a`, marks: 6, _source_page: Math.ceil(n / 3) },
      { question_number: `${n}b`, marks: 8, _source_page: Math.ceil(n / 3) },
      { question_number: `${n}c`, marks: 6, _source_page: Math.ceil(n / 3) },
    );
  }
  // Q10 with misread 10b = 8 instead of printed 6 (total = 22)
  questions.push(
    { question_number: "10a", marks: 8, _source_page: 4 },
    { question_number: "10b", marks: 8, _source_page: 4 },
    { question_number: "10c", marks: 6, _source_page: 4 },
  );

  const result = detectMarkGroupSumAnomalies(questions);
  assert.equal(result.expectedSum, 20);
  assert.equal(result.anomalies.length, 1);
  assert.equal(result.anomalies[0].mainNumber, 10);
  assert.equal(result.anomalies[0].sum, 22);
  assert.deepEqual(result.anomalies[0].pages, [4]);

  // Once 10b is corrected to 6, zero anomalies remain
  questions[questions.length - 2].marks = 6;
  const fixed = detectMarkGroupSumAnomalies(questions);
  assert.equal(fixed.expectedSum, 20);
  assert.deepEqual(fixed.anomalies, []);
});

test("Finding 6: error classification and trigger retry policy stop immediately on permanent errors", () => {
  const conflictErr = new NonRetryableProcessingError("marks_conflict", "Conflicting marks for repeated question 9a");
  assert.deepEqual(classifyProcessingError(conflictErr), {
    nonRetryable: true,
    code: "marks_conflict",
    httpStatus: 422,
  });

  const dbNotNull = { code: "23502", message: 'null value in column "topic_id" of relation "question" violates not-null constraint' };
  assert.equal(isDeterministicDbError(dbNotNull), true);
  assert.equal(classifyProcessingError(dbNotNull).nonRetryable, true);
  assert.equal(classifyProcessingError(dbNotNull).httpStatus, 422);

  const dbCustomMissingTopic = { code: "22023", message: "missing_topic_for_question:5a" };
  assert.equal(isDeterministicDbError(dbCustomMissingTopic), true);
  assert.equal(classifyProcessingError(dbCustomMissingTopic).nonRetryable, true);

  const timeoutErr = Object.assign(new Error("exceeded limit"), { name: "PaperProcessingTimeout" });
  assert.deepEqual(classifyProcessingError(timeoutErr), {
    nonRetryable: true,
    code: "timeout",
    httpStatus: 504,
  });

  const transientNet = new Error("fetch failed: ECONNRESET");
  assert.deepEqual(classifyProcessingError(transientNet), {
    nonRetryable: false,
    code: "transient_error",
    httpStatus: 500,
  });

  // handle-paper-upload triggerParse retry decisions
  assert.equal(shouldRetryParseTriggerResponse(422, { success: false, retryable: false }), false);
  assert.equal(shouldRetryParseTriggerResponse(409, { success: false, skipped: true }), false);
  assert.equal(shouldRetryParseTriggerResponse(500, { success: false, error: "generic 500" }), false);
  assert.equal(shouldRetryParseTriggerResponse(500, { success: false, retryable: false }), false);
  assert.equal(shouldRetryParseTriggerResponse(500, { success: false, retryable: true }), true);
  assert.equal(shouldRetryParseTriggerResponse(503, { success: false, retryable: true }), true);
  assert.equal(shouldRetryParseTriggerResponse(504, { success: false, retryable: false }), false);
  assert.equal(shouldRetryParseTriggerResponse(502, null), true);
  assert.equal(shouldRetryParseTriggerResponse(429, null), true);
  assert.equal(shouldRetryParseTriggerResponse(200, { success: true }), false);
  assert.equal(normalizeMarks(6), 6);
  assert.equal(normalizeMarks(null), null);
  assert.equal(normalizeMarks(0), undefined);
});

test("Finding 7 & Finding 3 SQL migration: process_question_paper guards NULL topic_id, preserves SQLSTATE, and resolves failed extraction issues on completion", () => {
  const migrationPath = path.resolve("supabase/migrations/20261231000100_paper_processing_lifecycle_and_topic_guard.sql");
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /IF v_topic_id IS NULL THEN[\s\S]*missing_topic_for_question:%[\s\S]*USING ERRCODE = '22023'/);
  assert.match(sql, /UPDATE public\.paper_processing_issue\s+SET resolved_at = NOW\(\)\s+WHERE question_paper_id = p_paper_id\s+AND stage = 'extraction'\s+AND outcome = 'failed'\s+AND resolved_at IS NULL;/);
  assert.match(sql, /USING ERRCODE = SQLSTATE;/);
  assert.match(sql, /UPDATE public\.paper_processing_issue ppi\s+SET resolved_at = COALESCE\(qp\.updated_at, NOW\(\)\)/);
});

test("Marks conflict fallback: pickFallbackMark prefers majority mark, breaks ties by first-seen, and parse-question-paper never throws marks_conflict", () => {
  assert.equal(pickFallbackMark([{ marks: 6 }, { marks: 8 }, { marks: 8 }]), 8);
  assert.equal(pickFallbackMark([{ marks: 10 }, { marks: 8 }]), 10); // tie -> first-seen
  assert.equal(pickFallbackMark([{ marks: null }, { marks: 6 }, { marks: 8 }]), 6);
  assert.equal(pickFallbackMark([{ marks: null }, { marks: undefined }]), null);

  const parseSrc = fs.readFileSync(path.resolve("supabase/functions/parse-question-paper/index.ts"), "utf8");
  assert.doesNotMatch(parseSrc, /new NonRetryableProcessingError\(\s*"marks_conflict"/);
  assert.match(parseSrc, /createPdfPageExtractor\(/);
  assert.match(parseSrc, /pageExtractor\.dispose\(\)/);
});
