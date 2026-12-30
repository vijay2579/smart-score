// Reuse the model and dimensionality of existing question embeddings.
// Do not change these independently of question ingestion.
export const SYLLABUS_EMBEDDING_MODEL = "gemini-embedding-001";
export const SYLLABUS_EMBEDDING_DIM = 768;
export const SEMANTIC_MIN_SIMILARITY = 0.70;
export const SEMANTIC_CANDIDATE_LIMIT = 200;
export const MAX_QUERY_EMBEDDINGS = 5;

export type SemanticQuestion = {
  id: string;
  question_text?: string | null;
  content?: unknown;
  marks?: number | null;
  question_type?: string | null;
  difficulty?: string | null;
  concept?: string | null;
  keywords?: string[] | null;
  occurrence_count?: number | null;
  ai_importance_score?: number | null;
  topic_id?: string;
  topic_name?: string;
  semantic_similarity?: number;
  retrieval_source?: "lexical" | "semantic" | "hybrid";
};

export type RetrievalInfo = {
  mode: "hybrid" | "lexical-fallback";
  embeddingModel: string;
  embeddingDimensions: number;
  minimumSimilarity: number;
  queryCount: number;
  semanticCandidateCount: number;
  fallbackReason?: "embedding-unavailable" | "semantic-rpc-unavailable";
};

/** DLL also means dynamic-link library; only expand it in a networking subject. */
export function expandSyllabusEquivalents(text: string, subjectName: string): string {
  if (!/network|communication|internet/i.test(subjectName)) return text;
  return text.replace(/\bData\s+Link\s+Layer\b(?:\s*\(\s*DLL\s*\))?|\bDLL\b/gi, "Data Link Layer (DLL)");
}

export function buildSyllabusEmbeddingQueries(text: string, subjectName: string): string[] {
  const expanded = expandSyllabusEquivalents(text.trim(), subjectName);
  if (!expanded) return [];
  // One vector per module avoids averaging five unrelated modules into one vector.
  const modules = expanded.split(/(?=\b(?:module|unit)\s*[-:]?\s*\d+\b)/i);
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const part of modules) {
    const cleaned = part.replace(/\s+/g, " ").trim();
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    queries.push(cleaned.slice(0, 8000));
  }
  // When there are module headings, skip a non-module introductory preamble.
  const moduleQueries = queries.filter((query) => /^(?:module|unit)\s*[-:]?\s*\d+\b/i.test(query));
  return (moduleQueries.length ? moduleQueries : queries).slice(0, MAX_QUERY_EMBEDDINGS);
}

export function validateQueryEmbedding(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== SYLLABUS_EMBEDDING_DIM ||
      !value.every((number) => typeof number === "number" && Number.isFinite(number))) {
    throw new Error("Invalid 768-dimensional syllabus embedding");
  }
  const norm = Math.hypot(...value);
  if (!Number.isFinite(norm) || norm === 0) throw new Error("Zero syllabus embedding");
  return value.map((number) => number / norm);
}

export async function embedSyllabusQueries(
  apiKey: string,
  queries: string[],
  fetcher: typeof fetch = fetch,
): Promise<number[][]> {
  if (!queries.length || queries.length > MAX_QUERY_EMBEDDINGS) {
    throw new Error("Syllabus embedding query count is out of bounds");
  }
  // Batch API and task settings mirror ingestion; no new question embeddings are created.
  const response = await fetcher(
    `https://generativelanguage.googleapis.com/v1beta/models/${SYLLABUS_EMBEDDING_MODEL}:batchEmbedContents`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        requests: queries.map((text) => ({
          model: `models/${SYLLABUS_EMBEDDING_MODEL}`,
          content: { role: "user", parts: [{ text }] },
          outputDimensionality: SYLLABUS_EMBEDDING_DIM,
        })),
      }),
      signal: AbortSignal.timeout(25_000),
    },
  );
  // Never expose provider response bodies, keys, or syllabus text in error messages.
  if (!response.ok) throw new Error(`Syllabus embedding request failed (${response.status})`);
  const payload = await response.json();
  if (!Array.isArray(payload?.embeddings) || payload.embeddings.length !== queries.length) {
    throw new Error("Syllabus embedding response count mismatch");
  }
  return payload.embeddings.map((embedding: { values?: unknown }) => validateQueryEmbedding(embedding.values));
}

export type SemanticRpcClient = {
  rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{
    data: SemanticQuestion[] | null;
    error: unknown;
  }>;
};

export async function retrieveSemanticSyllabusQuestions(
  db: SemanticRpcClient,
  apiKey: string,
  subjectId: string,
  universityId: string,
  text: string,
  subjectName: string,
  embedder: typeof embedSyllabusQueries = embedSyllabusQueries,
): Promise<{ questions: SemanticQuestion[]; info: RetrievalInfo }> {
  const queries = buildSyllabusEmbeddingQueries(text, subjectName);
  const info: RetrievalInfo = {
    mode: "hybrid",
    embeddingModel: SYLLABUS_EMBEDDING_MODEL,
    embeddingDimensions: SYLLABUS_EMBEDDING_DIM,
    minimumSimilarity: SEMANTIC_MIN_SIMILARITY,
    queryCount: queries.length,
    semanticCandidateCount: 0,
  };
  if (!subjectId || !universityId) throw new Error("Semantic retrieval scope is required");
  let embeddings: number[][];
  try {
    embeddings = (await embedder(apiKey, queries)).map(validateQueryEmbedding);
  } catch {
    return { questions: [], info: { ...info, mode: "lexical-fallback", fallbackReason: "embedding-unavailable" } };
  }
  const byId = new Map<string, SemanticQuestion>();
  try {
    // Bounded sequential RPCs, maximum five. Each is scoped before cosine ranking.
    for (const embedding of embeddings) {
      const { data, error } = await db.rpc("match_syllabus_questions", {
        p_subject_id: subjectId,
        p_university_id: universityId,
        p_query_embedding: JSON.stringify(embedding),
        p_min_similarity: SEMANTIC_MIN_SIMILARITY,
        p_limit: SEMANTIC_CANDIDATE_LIMIT,
      });
      if (error || !Array.isArray(data)) throw new Error("Semantic RPC unavailable");
      for (const question of data) {
        const similarity = Number(question.semantic_similarity);
        if (!question.id || !Number.isFinite(similarity) || similarity < SEMANTIC_MIN_SIMILARITY) continue;
        const existing = byId.get(question.id);
        if (!existing || similarity > Number(existing.semantic_similarity)) {
          byId.set(question.id, { ...question, semantic_similarity: similarity, retrieval_source: "semantic" });
        }
      }
    }
  } catch {
    return { questions: [], info: { ...info, mode: "lexical-fallback", fallbackReason: "semantic-rpc-unavailable" } };
  }
  const questions = [...byId.values()].sort((a, b) =>
    Number(b.semantic_similarity) - Number(a.semantic_similarity) || a.id.localeCompare(b.id),
  ).slice(0, SEMANTIC_CANDIDATE_LIMIT);
  return { questions, info: { ...info, semanticCandidateCount: questions.length } };
}

export function mergeSyllabusCandidates<T extends SemanticQuestion>(lexical: T[], semantic: SemanticQuestion[]): T[] {
  const byId = new Map<string, T>();
  for (const question of lexical) byId.set(question.id, { ...question, retrieval_source: "lexical" });
  for (const question of semantic) {
    const existing = byId.get(question.id);
    byId.set(question.id, {
      ...question,
      ...existing,
      semantic_similarity: question.semantic_similarity,
      retrieval_source: existing ? "hybrid" : "semantic",
    } as T);
  }
  return [...byId.values()];
}

/** Keep existing lexical score, add up to 2 points of bounded semantic evidence. */
export function hybridSyllabusRelevance(lexicalScore: number, similarity?: number): number {
  const semantic = Number(similarity);
  return lexicalScore + (Number.isFinite(semantic) && semantic >= SEMANTIC_MIN_SIMILARITY
    ? 2 * Math.max(0, Math.min(1, (semantic - SEMANTIC_MIN_SIMILARITY) / (1 - SEMANTIC_MIN_SIMILARITY)))
    : 0);
}
