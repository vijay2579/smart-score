import test from "node:test";
import assert from "node:assert/strict";
import {
  expandSyllabusEquivalents, buildSyllabusEmbeddingQueries, validateQueryEmbedding,
  embedSyllabusQueries, retrieveSemanticSyllabusQuestions, mergeSyllabusCandidates,
  hybridSyllabusRelevance, SYLLABUS_EMBEDDING_DIM,
} from "../supabase/functions/_shared/semantic-syllabus.ts";
import { normalizeSearchInsightRow, normalizeSyllabusQuestion } from "../src/store/contentApi/normalizers.js";

const vector = () => [1, ...Array(SYLLABUS_EMBEDDING_DIM - 1).fill(0)];

test("DLL and Data Link Layer produce the same networking query, idempotently", () => {
  const expanded = expandSyllabusEquivalents("DLL", "Computer Networks");
  assert.equal(expanded, expandSyllabusEquivalents("Data Link Layer", "Computer Networks"));
  assert.equal(expanded, expandSyllabusEquivalents(expanded, "Computer Networks"));
  assert.equal(expandSyllabusEquivalents("DLL loading", "Operating Systems"), "DLL loading");
  assert.equal(expandSyllabusEquivalents("ADLLB", "Computer Networks"), "ADLLB");
});

test("embedding queries split by module, skip preamble, deduplicate and stay bounded", () => {
  const queries = buildSyllabusEmbeddingQueries("Course introduction\nModule-1 Logic\nModule-2 Memory", "Digital Design");
  assert.deepEqual(queries, ["Module-1 Logic", "Module-2 Memory"]);
  assert.equal(buildSyllabusEmbeddingQueries("", "Digital Design").length, 0);
  assert.ok(buildSyllabusEmbeddingQueries(Array.from({ length: 8 }, (_, n) => `Module-${n + 1} Logic`).join("\n"), "Digital Design").length <= 5);
});

test("invalid dimensions, NaN and zero vectors are rejected; valid vectors normalized", () => {
  assert.throws(() => validateQueryEmbedding([1, 2]));
  assert.throws(() => validateQueryEmbedding(Array(768).fill(0)));
  assert.throws(() => validateQueryEmbedding([NaN, ...Array(767).fill(1)]));
  assert.throws(() => validateQueryEmbedding([Infinity, ...Array(767).fill(1)]));
  assert.equal(validateQueryEmbedding([2, ...Array(767).fill(0)])[0], 1);
});

test("embedding request uses the existing model and dimension and validates every response", async () => {
  let request;
  const values = await embedSyllabusQueries("test-only", ["Memory systems"], async (url, options) => {
    request = { url, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ embeddings: [{ values: vector() }] }));
  });
  assert.match(request.url, /gemini-embedding-001:batchEmbedContents$/);
  assert.equal(request.body.requests[0].outputDimensionality, 768);
  assert.equal(values[0].length, 768);
  await assert.rejects(embedSyllabusQueries("test-only", ["Memory systems"], async () => new Response(JSON.stringify({ embeddings: [] }))));
});

test("semantic retrieval scopes each RPC, admits semantic-only matches and deduplicates IDs", async () => {
  const calls = [];
  const db = { rpc: async (name, params) => {
    calls.push({ name, params });
    return { data: [
      { id: "semantic-only", semantic_similarity: 0.84 },
      { id: "semantic-only", semantic_similarity: 0.91 },
      { id: "low", semantic_similarity: 0.2 },
    ], error: null };
  } };
  const result = await retrieveSemanticSyllabusQuestions(db, "test-only", "subject", "university", "Module-1 Memory", "Digital Design", async () => [vector()]);
  assert.equal(calls[0].name, "match_syllabus_questions");
  assert.equal(calls[0].params.p_subject_id, "subject");
  assert.equal(calls[0].params.p_university_id, "university");
  assert.equal(JSON.parse(calls[0].params.p_query_embedding).length, 768);
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].semantic_similarity, 0.91);
  assert.equal(result.info.mode, "hybrid");
});

test("embedding and RPC failure return explicit lexical fallback, never fake semantic success", async () => {
  const failedEmbed = await retrieveSemanticSyllabusQuestions({ rpc: () => { throw new Error("Must not be called"); } }, "test-only", "subject", "university", "Memory", "Digital Design", async () => { throw new Error("offline"); });
  assert.equal(failedEmbed.info.fallbackReason, "embedding-unavailable");
  const failedRpc = await retrieveSemanticSyllabusQuestions({ rpc: async () => ({ data: null, error: { code: "PGRST202" } }) }, "test-only", "subject", "university", "Memory", "Digital Design", async () => [vector()]);
  assert.equal(failedRpc.info.mode, "lexical-fallback");
  assert.equal(failedRpc.info.fallbackReason, "semantic-rpc-unavailable");
  assert.deepEqual(failedRpc.questions, []);
});

test("hybrid union retains lexical data, semantic-only rows and bounded ranking evidence", () => {
  const merged = mergeSyllabusCandidates([{ id: "both", marks: 10, question_text: "Original" }], [{ id: "both", semantic_similarity: 0.88 }, { id: "only-vector", semantic_similarity: 0.83 }]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].marks, 10);
  assert.equal(merged[0].retrieval_source, "hybrid");
  assert.equal(merged[1].retrieval_source, "semantic");
  assert.ok(hybridSyllabusRelevance(0, 0.83) > 0);
  assert.equal(hybridSyllabusRelevance(3, undefined), 3);
  assert.equal(hybridSyllabusRelevance(3, NaN), 3);
  assert.equal(hybridSyllabusRelevance(3, 0.69), 3);
  assert.equal(hybridSyllabusRelevance(3, 10), 5);
});

test("retrieval provenance survives frontend question and saved-report normalization", () => {
  assert.equal(normalizeSyllabusQuestion({ id: "q", marks: "10", retrieval_source: "semantic" }).retrieval_source, "semantic");
  const row = normalizeSearchInsightRow({ id: "report", questions: [], ai_report: { retrieval: { mode: "lexical-fallback" } } });
  assert.equal(row.retrieval.mode, "lexical-fallback");
});
