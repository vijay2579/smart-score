// ============================================================
// Supabase Edge Function: parse-question-paper
// Path: supabase/functions/parse-question-paper/index.ts
//
// CURRENT SCOPE: EXTRACTION + SEMANTIC DEDUP. No AI solution
// generation yet (deferred, same as before).
//
// Fixes/changes vs prior version:
//   1. Marks prompt lists REAL valid values matching the schema
//      CHECK constraint.
//   2. ai_processing_log writes filter on question_paper_id
//      (correct FK column).
//   3. Existing topics fetched and passed to Gemini as context
//      to keep topic names stable across papers.
//   4. topic_id never sent to the RPC — only topic_name, resolved
//      server-side.
//   5. Model updated to gemini-3.5-flash-lite with fallback to
//      gemini-3.5-flash on retirement/404.
//   6. Semantic duplicate detection: after extraction, each
//      question's text is embedded via gemini-embedding-001
//      (768-dim, cosine-similarity-ready). The embedding is sent
//      to the RPC alongside the question payload. The RPC compares
//      it against existing question embeddings scoped to the same
//      subject (joining question.topic_id -> topic.subject_id,
//      since `question` has no subject_id column directly) and
//      auto-links duplicates instead of inserting new rows — no
//      human review step. Matches are recorded on
//      question_appearance (this paper's exact wording +
//      similarity_score), not a separate table. See
//      process_question_paper RPC for the matching/threshold logic.
//   7. Embeddings are generated in a single batched call per
//      paper (all questions at once) rather than one call per
//      question, to keep this within the "1-2 calls per paper"
//      cost profile rather than reverting to N+1 calls.
//   8. Download uses storage_path (full bucket-relative path, e.g.
//      "VTU/BE/CSE/CN/cn-2022-aug.pdf") instead of file_name
//      (bare basename). handle-paper-upload moved to a nested
//      university/program/branch/subject folder structure, so
//      downloading by file_name alone started failing with
//      "Object not found" — it was looking in the bucket root for
//      files that now live in subfolders. Falls back to file_name
//      only for pre-migration rows that don't have storage_path
//      set, so old data doesn't break.
//   9. (NEW) Structured question content: compound questions
//      (shared schema/setup + several distinct numbered asks, e.g.
//      "Given schema X... i) ... ii) ... iii) ...") are now
//      extracted into { stem, context, instruction, sub_parts }
//      instead of one flat text blob, and stored in a new `content`
//      JSONB column on both `question` and `question_appearance`
//      (question_text stays populated as a flattened fallback for
//      FTS/display, unchanged). This fixes a real dedup bug: two
//      questions that reuse the same shared schema/setup but ask
//      completely different things (e.g. 3c vs 4c in a DBMS paper,
//      both built on the same emp/dept/project schema but with
//      unrelated relation-algebra asks) were being flagged as
//      duplicates, because the embedding was computed on the full
//      flattened text and the shared boilerplate schema dominated
//      the vector. The embedding is now computed from
//      instruction + sub_parts ONLY (context excluded) — see
//      embeddingTextFor().
// ============================================================

import { GoogleGenerativeAI } from "npm:@google/generative-ai";
import { createClient } from "npm:@supabase/supabase-js";

// ── model config ─────────────────────────────────────────────
// FIX: "gemini-3.5-flash-lite" does not exist — there is no
// 3.5-flash-lite model. The correct cheap/fast model name is
// "gemini-3.1-flash-lite". Using the wrong name meant every call
// was silently falling through to the FALLBACK_MODEL
// (gemini-3.5-flash, ~6x the price), which is almost certainly
// why per-paper cost was ~10x higher than expected.
const PRIMARY_MODEL    = "gemini-3.1-flash-lite";
const FALLBACK_MODEL   = "gemini-3.5-flash";
const EMBEDDING_MODEL   = "gemini-embedding-001";
const EMBEDDING_DIM     = 768; // must match the `vector(768)` column in the DB

// ── helpers ──────────────────────────────────────────────────

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

function log(msg: string) {
  console.log(`[parse-qp] ${new Date().toISOString()} — ${msg}`);
}

function isModelRetiredError(err: any): boolean {
  const msg = err?.message ?? "";
  return (
    msg.includes("404") ||
    msg.toLowerCase().includes("no longer available") ||
    msg.toLowerCase().includes("not found")
  );
}

// RECITATION doesn't throw — Gemini returns a normal-looking
// response, but the candidate's finishReason is "RECITATION" and
// result.response.text() will throw or return empty because no
// usable text was actually generated. This checks for that case
// so generateWithRetry can treat it as retryable, the same way it
// already treats 429s as retryable.
function isRecitationBlock(result: any): boolean {
  const candidate = result?.response?.candidates?.[0];
  return candidate?.finishReason === "RECITATION";
}

async function generateWithRetry(
  model: any,
  content: any[],
  maxRetries = 3,
  generationConfig: Record<string, any> = {}
): Promise<any> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const result = await model.generateContent({
        contents: [{ role: "user", parts: content }],
        generationConfig,
      });

      if (isRecitationBlock(result)) {
        if (i < maxRetries - 1) {
          // Google's own guidance: raise temperature and vary the
          // prompt slightly to get past RECITATION blocks. Each
          // retry nudges temperature up and appends a small unique
          // instruction so the request isn't byte-identical to the
          // one that got blocked.
          const bumpedTemp = 0.4 + i * 0.3; // 0.4, 0.7, 1.0
          log(`RECITATION block hit. Retrying with temperature=${bumpedTemp} (attempt ${i + 1}/${maxRetries})...`);
          generationConfig = { ...generationConfig, temperature: bumpedTemp };
          content = [
            ...content,
            { text: `\n(Note: paraphrase structure slightly, e.g. consistent spacing/punctuation normalization, while preserving exact technical meaning. Attempt ${i + 2}.)` },
          ];
          continue;
        }
        throw new Error(
          "RECITATION: Gemini repeatedly blocked output as resembling existing copyrighted material, even after retrying with adjusted temperature. This paper may need manual extraction."
        );
      }

      return result;
    } catch (err: any) {
      const isRateLimit = err.message?.includes("429") || err.message?.includes("quota");
      if (isRateLimit && i < maxRetries - 1) {
        const wait = Math.pow(2, i) * 15000; // 15s, 30s, 60s
        log(`Rate limit hit. Retrying in ${wait}ms (attempt ${i + 1}/${maxRetries})...`);
        await delay(wait);
        continue;
      }
      throw err;
    }
  }
}

async function generateWithModelFallback(
  genAI: GoogleGenerativeAI,
  content: any[]
): Promise<{ result: any; modelUsed: string }> {
  try {
    const model = genAI.getGenerativeModel({ model: PRIMARY_MODEL });
    const result = await generateWithRetry(model, content, 3, { temperature: 0.3 });
    return { result, modelUsed: PRIMARY_MODEL };
  } catch (err: any) {
    if (isModelRetiredError(err)) {
      log(`WARNING: primary model "${PRIMARY_MODEL}" unavailable (${err.message}). Falling back to "${FALLBACK_MODEL}" — this costs significantly more per call, check PRIMARY_MODEL is a real model name if you see this repeatedly.`);
      const fallbackModel = genAI.getGenerativeModel({ model: FALLBACK_MODEL });
      const result = await generateWithRetry(fallbackModel, content, 3, { temperature: 0.3 });
      return { result, modelUsed: FALLBACK_MODEL };
    }
    throw err;
  }
}

// Embeds every question's text in a single batched request.
// Returns embeddings in the same order as the input array.
// If embedding fails entirely, returns an array of nulls so the
// pipeline can still proceed (RPC treats null embedding as
// "skip dedup check, always insert as new").
async function embedQuestionTexts(
  genAI: GoogleGenerativeAI,
  questionTexts: string[]
): Promise<(number[] | null)[]> {
  if (questionTexts.length === 0) return [];

  try {
    const embeddingModel = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });

    // Batch all questions into one request using Content objects
    // so the API returns one embedding per input rather than a
    // single aggregated vector.
    const contents = questionTexts.map((text) => ({
      role: "user",
      parts: [{ text }],
    }));

    const result = await embeddingModel.batchEmbedContents({
      requests: contents.map((content) => ({
        content,
        outputDimensionality: EMBEDDING_DIM,
      })),
    });

    const embeddings = result.embeddings ?? [];
    if (embeddings.length !== questionTexts.length) {
      log(`WARNING: embedding count mismatch (got ${embeddings.length}, expected ${questionTexts.length}). Dedup will be skipped for unmatched questions.`);
    }

    return questionTexts.map((_, i) => embeddings[i]?.values ?? null);
  } catch (err: any) {
    log(`WARNING: embedding generation failed entirely (${err.message}). Proceeding without dedup for this paper — all questions will be inserted as new.`);
    return questionTexts.map(() => null);
  }
}

// Sanity check, not a hard failure: VTU-style papers present
// questions in pairs (1 OR 2, 3 OR 4, 5 OR 6, ...) where each pair
// covers the same module, and BOTH sides conventionally have the
// same sub-part letters (a, b, c, ...). If Gemini extracts, say,
// {3a, 3b, 3c} but only {4a, 4b} for its OR-alternate, that's a
// strong signal it silently dropped 4c thinking it was "the same"
// as 3c — the exact failure mode that lost a real 4c in production
// (see prompt's "CRITICAL — OR alternative questions" section).
// This compares sub-part LETTER SETS between pair partners, not
// just whether the top-level number exists at all — checking mere
// existence would miss this case entirely, since 4a/4b being
// present makes "4" look extracted even though 4c is missing.
// Not a hard failure (not every paper follows this exact pairing
// convention, and legitimately uneven sub-part counts do happen),
// but logging it loudly means a likely-missed question shows up in
// function logs instead of silently vanishing into the database.
function logMissingOrAlternates(questions: any[]): void {
  const lettersByNumber = new Map<number, Set<string>>();
  for (const q of questions) {
    const match = String(q.question_number ?? "").match(/^(\d+)([a-zA-Z]*)$/);
    if (!match) continue;
    const n = parseInt(match[1], 10);
    const letter = match[2]?.toLowerCase() ?? "";
    if (!lettersByNumber.has(n)) lettersByNumber.set(n, new Set());
    if (letter) lettersByNumber.get(n)!.add(letter);
  }
  if (lettersByNumber.size === 0) return;

  const maxN = Math.max(...lettersByNumber.keys());
  const warnings: string[] = [];

  for (let n = 1; n <= maxN; n += 2) {
    const oddLetters = lettersByNumber.get(n);
    const evenLetters = lettersByNumber.get(n + 1);
    if (!oddLetters || !evenLetters) continue; // one side entirely absent — separate, expected case (paper may just not have that many modules)

    const missingFromEven = [...oddLetters].filter((l) => !evenLetters.has(l));
    const missingFromOdd = [...evenLetters].filter((l) => !oddLetters.has(l));

    if (missingFromEven.length > 0) {
      warnings.push(`question ${n + 1}${missingFromEven.join(",")} present in ${n} but missing from its OR-alternate ${n + 1} (${n} has [${[...oddLetters].sort().join(",")}], ${n + 1} has [${[...evenLetters].sort().join(",")}])`);
    }
    if (missingFromOdd.length > 0) {
      warnings.push(`question ${n}${missingFromOdd.join(",")} present in ${n + 1} but missing from its OR-alternate ${n} (${n} has [${[...oddLetters].sort().join(",")}], ${n + 1} has [${[...evenLetters].sort().join(",")}])`);
    }
  }

  if (warnings.length > 0) {
    log(
      `WARNING: possible missing OR-alternate sub-question(s) — Gemini may have ` +
      `silently dropped one side of a pair as a duplicate of the other. Details: ` +
      warnings.join(" | ") +
      `. Worth a manual check against the source PDF.`
    );
  }
}

// Normalizes the structured extraction shape into a plain object,
// defensively handling any missing fields Gemini might omit
// despite the prompt's instructions.
//
// IMPORTANT fallback: if Gemini returns NONE of stem/context/
// instruction/sub_parts (e.g. it reverted to the old flat
// "question_text" shape for some questions despite the prompt),
// this used to silently produce { stem: null, context: null,
// instruction: null, sub_parts: [] } — which made
// embeddingTextFor() return an EMPTY STRING for that question.
// Every question that degenerated this way embedded near-
// identically (an empty/near-empty input), so unrelated compound
// questions started looking like duplicates of EACH OTHER, not of
// their actual near-duplicates. This is almost certainly what
// caused 4c/5c (relation algebra vs. SQL, completely different
// domains) to match — there's no legitimate content overlap
// between them, so a shared-boilerplate explanation doesn't fit;
// a shared-blank-embedding explanation does.
function normalizeContent(q: any): {
  stem: string | null;
  context: string | null;
  instruction: string | null;
  sub_parts: { label: string; text: string; marks: number | null }[];
} {
  const hasStructuredFields = q.stem != null || q.context != null || q.instruction != null ||
    (Array.isArray(q.sub_parts) && q.sub_parts.length > 0);

  if (!hasStructuredFields && typeof q.question_text === "string" && q.question_text.trim()) {
    // Legacy/degenerate shape — treat the whole thing as a simple
    // stem rather than silently losing all content. Logged so this
    // is visible in production, since it means Gemini didn't follow
    // the structured-extraction instructions for this question.
    log(`WARNING: question_number=${q.question_number ?? "?"} had no stem/context/instruction/sub_parts — falling back to legacy question_text as stem. Extraction prompt may not have been followed for this question.`);
    return { stem: q.question_text, context: null, instruction: null, sub_parts: [] };
  }

  return {
    stem: q.stem ?? null,
    context: q.context ?? null,
    instruction: q.instruction ?? null,
    sub_parts: Array.isArray(q.sub_parts)
      ? q.sub_parts.map((sp: any) => ({
          label: sp.label ?? "",
          text: sp.text ?? "",
          marks: typeof sp.marks === "number" ? sp.marks : null,
        }))
      : [],
  };
}

// Flattened plain-text version of the structured content, for
// question_text / question_appearance.question_text — keeps
// full-text search and anything reading the flat column working
// unchanged. Includes EVERYTHING (context included), since this
// is for search/display fallback, not for dedup comparison.
function flattenContent(content: ReturnType<typeof normalizeContent>): string {
  const parts: string[] = [];
  if (content.stem) parts.push(content.stem);
  if (content.context) parts.push(content.context);
  if (content.instruction) parts.push(content.instruction);
  if (content.sub_parts.length > 0) {
    parts.push(content.sub_parts.map((sp) => `${sp.label}) ${sp.text}`).join("\n"));
  }
  return parts.join("\n");
}

// Text actually used for the dedup embedding. DELIBERATELY
// EXCLUDES `context` — shared schema/setup text is often reused
// verbatim across genuinely different questions (e.g. the same
// Sailors/Boats/Reserves schema backing four different sets of
// SQL asks). Embedding the full flattened text let that shared
// boilerplate dominate the vector and caused unrelated questions
// to be flagged as duplicates. Only the parts that actually
// distinguish one question from another go into the embedding.
function embeddingTextFor(content: ReturnType<typeof normalizeContent>): string {
  if (content.sub_parts.length > 0) {
    const subpartsText = content.sub_parts.map((sp) => `${sp.label}) ${sp.text}`).join(" ");
    return [content.instruction, subpartsText].filter(Boolean).join(" ");
  }
  return content.stem ?? "";
}

// ── main handler ─────────────────────────────────────────────

Deno.serve(async (req) => {
  let paper_id: string | null = null;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const genAI = new GoogleGenerativeAI(Deno.env.get("GEMINI_API_KEY")!);

  try {
    const body = await req.json();
    paper_id = body.paper_id;
    if (!paper_id) throw new Error("paper_id is required");

    log(`Starting for paper_id=${paper_id}`);

    // ── STEP 1: Claim this paper for processing ────────────────
    // Calls the same atomic claim_question_paper_for_processing()
    // SQL function used by the DB trigger/cron path (see
    // auto_process_question_paper.sql). This makes the function
    // safe to invoke from ANYWHERE — the automatic trigger, the
    // cron safety net, or a manual call from your upload UI/CLI
    // for testing — since the claim is what actually prevents two
    // concurrent invocations from both processing the same paper,
    // not just a status check.
    //
    // If the paper is already 'processing' or 'completed' (i.e.
    // someone else got there first, or it was already done), the
    // claim returns false and we bail out cleanly instead of
    // burning a Gemini call on duplicate work.
    const { data: claimed, error: claimErr } = await supabase.rpc(
      "claim_question_paper_for_processing",
      { p_paper_id: paper_id }
    );

    if (claimErr) {
      throw new Error(`Failed to claim paper_id=${paper_id}: ${claimErr.message}`);
    }

    if (!claimed) {
      const msg = `paper_id=${paper_id} could not be claimed — it's likely already processing or completed. Skipping to avoid duplicate processing.`;
      log(`SKIPPED: ${msg}`);
      return new Response(
        JSON.stringify({ success: false, skipped: true, error: msg }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      );
    }

    await supabase.from("ai_processing_log").insert({
      question_paper_id: paper_id,
      status: "processing",
      error_message: "Started",
    });

    // ── STEP 2: Fetch full paper chain, INCLUDING topics ──────
    // storage_path added alongside file_name/pdf_url — see fix #8
    // in the header notes above.
    const { data: paper, error: pErr } = await supabase
      .from("question_paper")
      .select(`
        id, year, session, file_name, pdf_url, storage_path,
        subject_alias (
          id, semester, full_name,
          subject (
            id, canonical_name, full_name, university_id,
            university ( id, short_name, name ),
            topic ( id, name, unit_number, is_active )
          )
        )
      `)
      .eq("id", paper_id)
      .single();

    if (pErr || !paper) throw new Error(`Paper not found: ${pErr?.message}`);

    const alias   = paper.subject_alias as any;
    const subject = alias.subject as any;
    const univ    = subject.university as any;
    const topics  = (subject.topic ?? []) as any[];

    log(`Resolved: ${univ.short_name} | ${subject.canonical_name} | ${paper.year} ${paper.session}`);

    // ── STEP 3: Download PDF from Storage ─────────────────────
    // storage_path is the full bucket-relative path (e.g.
    // "VTU/BE/CSE/CN/cn-2022-aug.pdf"), set by handle-paper-upload
    // under the folder-based upload convention. file_name alone is
    // just the basename and only resolves correctly for
    // pre-migration rows uploaded flat into the bucket root —
    // kept here ONLY as a fallback so old rows don't break, not as
    // the primary path.
    const downloadPath = (paper as any).storage_path ?? paper.file_name;
    if (!downloadPath) {
      throw new Error("Neither storage_path nor file_name is set on paper row");
    }

    const { data: fileData, error: dlErr } = await supabase.storage
      .from("question-papers")
      .download(downloadPath);

    if (dlErr || !fileData) throw new Error(`Download failed: ${dlErr?.message}`);

    const arrayBuffer = await fileData.arrayBuffer();
    const uint8Array   = new Uint8Array(arrayBuffer);
    let binaryString   = "";
    for (let i = 0; i < uint8Array.length; i++) {
      binaryString += String.fromCharCode(uint8Array[i]);
    }
    const pdfB64 = btoa(binaryString);

    log(`PDF downloaded — ${arrayBuffer.byteLength} bytes`);

    // ── STEP 3b: Compute file hash, check for duplicate paper ──
    // Catches the case where the exact same physical PDF has been
    // uploaded under a different question_paper row (retry, typo
    // in session/year, accidental re-upload) — which the
    // (subject_alias_id, year, session) unique constraint alone
    // wouldn't catch. Checked BEFORE the Gemini call so a known
    // duplicate doesn't cost anything to re-process.
    const hashBuffer = await crypto.subtle.digest("SHA-256", arrayBuffer);
    const fileHash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    log(`File hash: ${fileHash}`);

    const { data: existingPaper } = await supabase
      .from("question_paper")
      .select("id, year, session")
      .eq("file_hash", fileHash)
      .neq("id", paper_id)
      .maybeSingle();

    if (existingPaper) {
      const msg = `Duplicate PDF detected — identical content already processed as question_paper id=${existingPaper.id} (${existingPaper.year} ${existingPaper.session}). Skipping re-processing to avoid duplicate question_appearance rows.`;
      log(msg);

      await supabase
        .from("question_paper")
        .update({ processing_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", paper_id);

      await supabase.from("ai_processing_log").insert({
        question_paper_id: paper_id,
        status: "failed",
        error_message: msg,
      });

      return new Response(
        JSON.stringify({ success: false, error: msg, duplicate_of: existingPaper.id }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      );
    }

    // Store the hash now so this paper itself becomes the
    // reference point for any future duplicate check.
    await supabase
      .from("question_paper")
      .update({ file_hash: fileHash })
      .eq("id", paper_id);

    // ── STEP 4: Build prompt WITH existing topic context ──────
    const topicContext = topics.length > 0
      ? topics
          .map((t) => `  - "${t.name}" (unit: ${t.unit_number ?? "?"}, active: ${t.is_active})`)
          .join("\n")
      : "  (No topics defined yet — infer topics from paper content)";

    const prompt = `You are an expert at extracting structured data from university exam papers.

University: ${univ.name} (${univ.short_name})
Subject: ${subject.full_name} (${subject.canonical_name})
Exam Year: ${paper.year} | Session: ${paper.session} | Semester: ${alias.semester}

Known topics for this subject (reuse these names exactly if a question matches one):
${topicContext}

Extract ALL questions from this exam paper and return ONLY a valid JSON object.
No explanation. No markdown. No backticks. Pure JSON only.

Many questions in this paper share a setup — a table/relation schema, a
diagram description, a scenario — followed by SEVERAL DISTINCT numbered
asks (i, ii, iii...) that use that same setup. You MUST split these into
separate fields instead of writing one flat paragraph, so that:
  (a) the shared setup can be displayed once instead of repeated per-ask, and
  (b) each ask can be compared/deduplicated independently, since two
      questions can share the exact same schema/setup while asking
      completely different things — treating those as "the same question"
      because the setup text matches would be WRONG.

{
  "questions": [
    {
      "question_number": "3c",
      "stem": null,
      "context": "emp (fname, Lname, SSN, Bdate, address, gender, salary, superSSN, Dno)\\ndept (Dname, Dnumber, MgrSSN, mgrstartdate)\\n... (the shared schema/setup text, verbatim, or null if this question has no shared setup)",
      "instruction": "Give the relation algebra expression for the following: (or null if there's no separate instruction line)",
      "sub_parts": [
        { "label": "i", "text": "Retrieve the name of the manager of each department.", "marks": null },
        { "label": "ii", "text": "For each project retrieve the project number, project name and number of employee who worked on that project.", "marks": null }
      ],
      "marks": 10,
      "question_type": "theory",
      "topic_name": "matched existing topic name, or new topic name if none match",
      "topic_unit_number": 3,
      "is_new_topic": false,
      "concept": "Core concept in 5 words max",
      "keywords": ["keyword1", "keyword2", "keyword3"],
      "difficulty": "Medium"
    }
  ]
}

Field rules for stem/context/instruction/sub_parts:
- If a question is a SIMPLE single-part question with no shared setup and no
  numbered sub-asks (e.g. "Explain ACID properties of a transaction."):
  set "stem" to the full question text, and set "context", "instruction" to
  null and "sub_parts" to an empty array [].
- If a question has a shared setup (schema/scenario/diagram description)
  followed by numbered sub-asks (i, ii, iii, ...):
  set "stem" to null, put the shared setup verbatim in "context", put any
  line like "Write queries in SQL" / "Give the relation algebra expression
  for the following" in "instruction", and put each numbered ask as its own
  entry in "sub_parts" with its roman/alpha label and text. If a mark value
  is printed per sub-part, put it in that sub-part's "marks"; otherwise
  leave sub-part "marks" null and rely on the question-level "marks" field.
- Never merge the shared setup text into "stem" — "stem" is ONLY for
  questions with no shared setup at all.
- Two questions that happen to reuse the same or a very similar "context"
  (e.g. the same table schema reused in a different question) are NOT the
  same question if their "instruction"/"sub_parts" differ — extract them
  as fully separate entries with their own question_number.

CRITICAL — "OR" alternative questions:
This paper follows the standard pattern "Answer any FIVE full questions,
choosing ONE full question from each module," where each module presents
TWO alternative full questions separated by the word "OR" (e.g. Question 3
and Question 4 are alternatives — a student answers ONE of them, not both).

These OR-alternative questions are ALWAYS two FULLY SEPARATE questions that
must BOTH be extracted as their own complete entries, even when:
  - they reuse the same or a near-identical table/relation schema in
    "context", AND
  - they use the identical "instruction" line (e.g. both say "Give the
    relation algebra expression for the following"), AND
  - they have the same number of sub_parts.
The fact that a student only answers one of them does NOT mean they are
"the same question" — they are two different questions with different
sub_part asks, and BOTH must appear in your output with their own
question_number. Do not skip, merge, summarize, or treat either one as
redundant of the other because they look structurally similar. Judge them
SOLELY by comparing their actual sub_parts text, which will differ even
when everything else about them looks alike.

Rules:
- question_type: must be one of: theory, numerical, diagram, definition, essay
- marks: must be one of: 2, 3, 4, 5, 6, 7, 8, 10, 15, 20  (these are the ONLY valid values — do not return any other number)
- difficulty: must be one of: Easy, Medium, Hard
- topic_name: reuse an exact name from the known topics list above whenever the question matches; only invent a new name if truly no match exists
- is_new_topic: true only if topic_name does not closely match any name in the known topics list above
- Extract sub-questions as separate entries (e.g. 1a and 1b as two rows)
- Do not skip any question, including 2-mark questions
- Before finalizing your answer, COUNT the distinct top-level question numbers you see printed in the paper (1, 2, 3, ... up to however many exist, including BOTH sides of every "OR"). Your output MUST contain sub-question entries for every one of them — if you extracted questions for number 3 but not its OR-alternate number 4 (or vice versa), go back and extract the missing one before returning your answer.`;

    // ── STEP 5: Call Gemini for extraction ────────────────────
    log(`Calling Gemini API for extraction (model: ${PRIMARY_MODEL})...`);

    const { result, modelUsed } = await generateWithModelFallback(genAI, [
      { inlineData: { data: pdfB64, mimeType: "application/pdf" } },
      { text: prompt },
    ]);

    log(`Extraction served by model: ${modelUsed}`);

    const rawText = result.response.text().replace(/```json|```/g, "").trim();
    log(`Gemini responded — ${rawText.length} chars`);

    let parsed: { questions: any[] };
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      throw new Error(
        `Gemini returned invalid JSON: ${(e as Error).message}\nRaw: ${rawText.slice(0, 300)}`
      );
    }

    const questions = parsed.questions ?? [];
    log(`Parsed ${questions.length} questions`);
    logMissingOrAlternates(questions);

    // Normalize + flatten each question's structured content up
    // front, since both the embedding step and the RPC payload
    // step need it.
    const normalizedContents = questions.map((q: any) => normalizeContent(q));
    const flattenedTexts = normalizedContents.map((c) => flattenContent(c));

    // ── STEP 6: Generate embeddings for semantic dedup ────────
    // Uses embeddingTextFor (context EXCLUDED) rather than the
    // flattened text (context INCLUDED) — see embeddingTextFor's
    // comment. This is the fix for compound questions that share
    // a schema/setup but ask completely different things (e.g.
    // two questions both reusing an emp/dept/project schema but
    // with different relation-algebra asks) being wrongly flagged
    // as duplicates.
    //
    // GUARD: never send a blank/whitespace-only string to the
    // embedding API. A blank input embeds to (near-)the same
    // vector every time, which makes EVERY question that
    // degenerates to blank text look like a duplicate of every
    // OTHER such question — regardless of their actual content.
    // This was the likely cause of unrelated questions (e.g. a
    // relation-algebra question and an unrelated SQL question)
    // being flagged as duplicates of each other: both had empty
    // embedding text, not similar embedding text.
    const rawEmbeddingTexts = normalizedContents.map((c) => embeddingTextFor(c));

    const blankIndices = new Set<number>();
    rawEmbeddingTexts.forEach((text, i) => {
      if (!text || !text.trim()) {
        blankIndices.add(i);
        log(`WARNING: question_number=${questions[i]?.question_number ?? "?"} produced blank embedding text — skipping dedup for this question (will insert as new rather than risk a false match).`);
      }
    });

    const textsToEmbed = rawEmbeddingTexts.filter((_, i) => !blankIndices.has(i));
    log(`Generating embeddings for ${textsToEmbed.length}/${questions.length} questions (model: ${EMBEDDING_MODEL}; ${blankIndices.size} skipped as blank)...`);

    const embeddedSubset = await embedQuestionTexts(genAI, textsToEmbed);

    // Reconstruct full-length embeddings array, re-inserting null
    // at every blank-text position skipped above.
    const embeddings: (number[] | null)[] = [];
    let subsetCursor = 0;
    for (let i = 0; i < questions.length; i++) {
      embeddings.push(blankIndices.has(i) ? null : embeddedSubset[subsetCursor++]);
    }

    const embeddedCount = embeddings.filter((e) => e !== null).length;
    log(`Embeddings generated for ${embeddedCount}/${questions.length} questions`);

    // ── STEP 7: Build payload for RPC ─────────────────────────
    const enrichedQuestions = questions.map((q: any, i: number) => ({
      question_text:       flattenedTexts[i], // flattened, for FTS/display fallback — unchanged shape from before
      content:              normalizedContents[i], // NEW: structured {stem, context, instruction, sub_parts} for UI rendering
      marks:                q.marks,
      question_type:        q.question_type ?? null,
      topic_id:              null, // never trust an AI-echoed UUID, always resolve by name in the RPC
      topic_name:           q.topic_name ?? null,
      topic_unit_number:    q.topic_unit_number ?? null,
      concept:               q.concept ?? null,
      keywords:              q.keywords ?? [],
      difficulty:            q.difficulty ?? null,
      question_number:       q.question_number ?? null,
      solution_text:         null,
      embedding:              embeddings[i], // null if embedding failed -> RPC will skip dedup for this row
    }));

    log(`Prepared ${enrichedQuestions.length} questions for insert (dedup-aware, structured content)`);

    // ── STEP 8: Single atomic RPC call ────────────────────────
    log("Calling process_question_paper RPC...");

    const { data: rpcResult, error: rpcErr } = await supabase.rpc(
      "process_question_paper",
      {
        p_paper_id:       paper_id,
        p_university_id:  univ.id,
        p_subject_id:     subject.id,
        p_questions:      enrichedQuestions,
      }
    );

    if (rpcErr) {
      throw new Error(`RPC failed (fully rolled back, no partial data written): ${rpcErr.message}`);
    }

    log(`Done — ${JSON.stringify(rpcResult)}`);

    return new Response(
      JSON.stringify({
        success: true,
        paper_id,
        summary: rpcResult,
      }),
      { headers: { "Content-Type": "application/json" } }
    );

  } catch (err) {
    // ── FATAL error handler ───────────────────────────────────
    const msg = (err as Error).message;
    log(`FATAL: ${msg}`);

    if (paper_id) {
      await supabase
        .from("question_paper")
        .update({ processing_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", paper_id);

      await supabase.from("ai_processing_log").insert({
        question_paper_id: paper_id,
        status:            "failed",
        error_message:     msg,
      });
    }

    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});