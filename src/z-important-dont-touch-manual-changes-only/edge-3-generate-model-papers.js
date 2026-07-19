// Generates 3 VTU-format "model question papers" for a subject by
// analysing its historical question bank with Gemini, rendering each
// paper as a PDF, and caching the result in `model_question_paper` /
// the `model-papers` storage bucket — so Gemini is only ever called
// once per subject; every student after the first gets the cached
// PDFs straight back with no AI call at all.
//
// Deploy: supabase functions deploy generate-model-papers
// Secrets:  supabase secrets set GEMINI_API_KEY=your-key-here
//           (optionally) GEMINI_MODEL=gemini-2.5-flash
import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
const STORAGE_BUCKET = "model-papers";
const PAPER_NUMBERS = [1, 2, 3];
const GENERATING_STALE_MS = 3 * 60 * 1000; // a stuck "generating" row older than this is retried
const MAX_QUESTIONS_PER_MODULE = 8;
const MAX_MODULES = 5;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function slugify(value) {
  return (
    (value || "unknown")
      .toString()
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toUpperCase() || "UNKNOWN"
  );
}

function isStale(generatedAt) {
  if (!generatedAt) return true;
  return Date.now() - new Date(generatedAt).getTime() > GENERATING_STALE_MS;
}

// ── Supabase data loading ──────────────────────────────────────────────
async function fetchCachedPapers(db, subjectId) {
  const { data, error } = await db
    .from("model_question_paper")
    .select("id, paper_number, title, pdf_url, status, generated_at")
    .eq("subject_id", subjectId);
  if (error) throw httpError(500, `Failed to read cache: ${error.message}`);

  const rows = data ?? [];
  return PAPER_NUMBERS.map(
    (n) => rows.find((r) => r.paper_number === n) ?? null,
  );
}

async function claimGenerationSlot(db, subjectId) {
  const placeholders = PAPER_NUMBERS.map((n) => ({
    subject_id: subjectId,
    paper_number: n,
    title: `Model Paper ${n}`,
    storage_path: "",
    pdf_url: "",
    status: "generating",
    generated_at: new Date().toISOString(),
  }));
  const { error } = await db
    .from("model_question_paper")
    .upsert(placeholders, { onConflict: "subject_id,paper_number" });
  if (error)
    throw httpError(500, `Failed to claim generation slot: ${error.message}`);
}

async function markFailed(db, subjectId) {
  await db
    .from("model_question_paper")
    .update({ status: "failed", generated_at: new Date().toISOString() })
    .eq("subject_id", subjectId)
    .eq("status", "generating");
}

async function loadSubjectContext(db, subjectId) {
  const { data: subject, error: subjectError } = await db
    .from("subject")
    .select("id, canonical_name, full_name, branch_id")
    .eq("id", subjectId)
    .single();
  if (subjectError || !subject) throw httpError(404, "Subject not found");

  const { data: branch } = subject.branch_id
    ? await db
        .from("branch")
        .select("id, name, code, program_id")
        .eq("id", subject.branch_id)
        .maybeSingle()
    : { data: null };
  const { data: program } = branch?.program_id
    ? await db
        .from("program")
        .select("id, name, code, university_id")
        .eq("id", branch.program_id)
        .maybeSingle()
    : { data: null };
  const { data: university } = program?.university_id
    ? await db
        .from("university")
        .select("id, name, short_name")
        .eq("id", program.university_id)
        .maybeSingle()
    : { data: null };

  const { data: topics, error: topicError } = await db
    .from("topic")
    .select("id, name, unit_number")
    .eq("subject_id", subjectId)
    .eq("is_active", true);
  if (topicError)
    throw httpError(500, `Failed to load topics: ${topicError.message}`);

  const sortedTopics = (topics ?? [])
    .slice()
    .sort((a, b) => (a.unit_number ?? 999) - (b.unit_number ?? 999));
  const topicIds = sortedTopics.map((t) => t.id);

  const questionsByTopic = new Map();
  let totalQuestionCount = 0;

  if (topicIds.length > 0) {
    const { data: questions, error: questionError } = await db
      .from("question")
      .select(
        "id, question_text, marks, occurrence_count, ai_importance_score, topic_id",
      )
      .in("topic_id", topicIds)
      .eq("is_active", true)
      .order("occurrence_count", { ascending: false });
    if (questionError)
      throw httpError(
        500,
        `Failed to load questions: ${questionError.message}`,
      );

    for (const q of questions ?? []) {
      totalQuestionCount += 1;
      const list = questionsByTopic.get(q.topic_id) ?? [];
      if (list.length < MAX_QUESTIONS_PER_MODULE) list.push(q);
      questionsByTopic.set(q.topic_id, list);
    }
  }

  const modules = sortedTopics
    .map((topic, index) => ({
      moduleNumber: index + 1,
      topicName: topic.name,
      questions: questionsByTopic.get(topic.id) ?? [],
    }))
    .filter((m) => m.questions.length > 0)
    .slice(0, MAX_MODULES)
    .map((m, index) => ({ ...m, moduleNumber: index + 1 }));

  return { subject, branch, program, university, modules, totalQuestionCount };
}

function buildStoragePath(context, paperNumber) {
  const segments = [
    context.university?.short_name || context.university?.name,
    context.program?.code || context.program?.name,
    context.branch?.code || context.branch?.name,
    context.subject.canonical_name || context.subject.full_name,
  ].map(slugify);
  return `${segments.join("/")}/model-paper-${paperNumber}.pdf`;
}

// ── Gemini ───────────────────────────────────────────────────────────
const PAPERS_SCHEMA = {
  type: "OBJECT",
  properties: {
    papers: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          paperNumber: { type: "INTEGER" },
          modules: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                moduleNumber: { type: "INTEGER" },
                questionChoices: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      subQuestions: {
                        type: "ARRAY",
                        items: {
                          type: "OBJECT",
                          properties: {
                            label: { type: "STRING" },
                            text: { type: "STRING" },
                            marks: { type: "INTEGER" },
                          },
                          required: ["label", "text", "marks"],
                        },
                      },
                    },
                    required: ["subQuestions"],
                  },
                },
              },
              required: ["moduleNumber", "questionChoices"],
            },
          },
        },
        required: ["paperNumber", "modules"],
      },
    },
  },
  required: ["papers"],
};

function buildPrompt(context) {
  const subjectName =
    context.subject.full_name || context.subject.canonical_name;
  const moduleBlocks = context.modules
    .map((m) => {
      const lines = m.questions
        .map(
          (q) =>
            `- (${q.marks ?? "?"} marks, seen in ${q.occurrence_count ?? 1} past paper(s)) ${q.question_text}`,
        )
        .join("\n");
      return `Module ${m.moduleNumber} — ${m.topicName}:\n${lines}`;
    })
    .join("\n\n");

  return `You are an expert VTU (Visvesvaraya Technological University) exam paper setter for the subject "${subjectName}".

Here is real historical exam question data for this subject, grouped by module, with the marks each question was originally worth and how many past papers a similar question has appeared in:

${moduleBlocks}

Using ONLY this data, construct 3 DIFFERENT full VTU-format model question papers that reflect realistic exam patterns for this subject. Follow these rules strictly:
1. Each paper must contain exactly ${context.modules.length} modules, numbered 1 to ${context.modules.length}, matching the modules above in the same order.
2. Each module has exactly 2 alternative full questions (a student answers only ONE of the two — standard VTU "answer one full question from each module" pattern).
3. Each full question is split into 2 or 3 sub-questions (label them "a", "b", and optionally "c") whose marks add up to exactly 20.
4. Prioritize the most frequently-asked and highest-importance questions from the data above, but reword/rephrase them naturally so the 3 papers read differently from each other and from the source wording.
5. Do not invent content unrelated to a module's listed questions/topic — stay grounded in the provided data.
6. Keep each sub-question's "text" concise and exam-style.
7. Respond ONLY with JSON matching the required schema — no extra commentary.`;
}

async function callGemini(apiKey, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.6,
        responseMimeType: "application/json",
        responseSchema: PAPERS_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw httpError(
      502,
      `Gemini request failed (${res.status}): ${errText.slice(0, 500)}`,
    );
  }

  const payload = await res.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw httpError(502, "Gemini returned no content");

  try {
    return JSON.parse(text);
  } catch {
    throw httpError(502, "Gemini returned malformed JSON");
  }
}

// ── PDF rendering (VTU layout) ──────────────────────────────────────
const PAGE_WIDTH = 595.28; // A4 pt
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

// Standard-14 PDF fonts (Times Roman etc.) only support WinAnsiEncoding
// (~Latin-1 + the CP1252 extras) — Gemini-generated question text can
// easily contain math/logic/set-theory symbols (⋈, ∈, ≤, →, Greek
// letters, …) well outside that range, which otherwise throws mid-
// render and takes down the whole PDF. Known symbols are swapped for a
// readable ASCII equivalent first; anything still unencodable after
// that is dropped rather than crashing the render.
const PDF_SYMBOL_REPLACEMENTS = {
  "⋈": "JOIN",
  "×": "x",
  "÷": "/",
  "≤": "<=",
  "≥": ">=",
  "≠": "!=",
  "≈": "~=",
  "→": "->",
  "←": "<-",
  "↔": "<->",
  "⇒": "=>",
  "⇔": "<=>",
  "∈": " in ",
  "∉": " not in ",
  "⊆": " subset-of ",
  "⊂": " proper-subset-of ",
  "∪": " union ",
  "∩": " intersect ",
  "∅": "empty set",
  "∀": "for all ",
  "∃": "there exists ",
  "¬": "NOT ",
  "∧": " AND ",
  "∨": " OR ",
  "⊕": " XOR ",
  "√": "sqrt",
  "∞": "infinity",
  "∑": "sum",
  "∏": "product",
  π: "pi",
  σ: "sigma",
  τ: "tau",
  ρ: "rho",
  Δ: "delta",
  α: "alpha",
  β: "beta",
  γ: "gamma",
  λ: "lambda",
  μ: "mu",
  ω: "omega",
  Ω: "Omega",
  θ: "theta",
  Θ: "Theta",
  φ: "phi",
  Φ: "Phi",
  ψ: "psi",
  Ψ: "Psi",
  ε: "epsilon",
  η: "eta",
  ν: "nu",
  ξ: "xi",
  ζ: "zeta",
  κ: "kappa",
  δ: "delta",
  "∫": "integral",
  "∂": "partial",
  "±": "+/-",
  "·": "*",
  "′": "'",
  "″": "''",
  "°": " deg",
  "²": "^2",
  "³": "^3",
  "½": "1/2",
  "¼": "1/4",
  "¾": "3/4",
  "•": "-",
  "…": "...",
};

function sanitizeForPdf(_font, value) {
  if (!value) return "";
  let text = String(value);
  for (const [symbol, replacement] of Object.entries(PDF_SYMBOL_REPLACEMENTS)) {
    if (text.includes(symbol)) text = text.split(symbol).join(replacement);
  }

  // Standard-14 fonts only support WinAnsi — keep printable ASCII after replacements.
  return text
    .replace(/[^\x20-\x7E\n\r\t]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function safeWidthOfTextAtSize(font, text, size) {
  const safe = sanitizeForPdf(font, text);
  return font.widthOfTextAtSize(safe, size);
}

function wrapText(text, font, size, maxWidth) {
  const safeText = sanitizeForPdf(font, text);
  const words = safeText.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const attempt = current ? `${current} ${word}` : word;
    if (current && safeWidthOfTextAtSize(font, attempt, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = attempt;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

async function buildPaperPdf({
  university,
  program,
  branch,
  subject,
  paperNumber,
  modules,
}) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const boldFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  function ensureSpace(height) {
    if (y - height < MARGIN) {
      page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
  }

  function drawCentered(text, useFont, size, gapAfter = 4) {
    const safeText = sanitizeForPdf(font, text);
    ensureSpace(size + gapAfter);
    const width = safeWidthOfTextAtSize(useFont, safeText, size);
    page.drawText(safeText, {
      x: (PAGE_WIDTH - width) / 2,
      y,
      size,
      font: useFont,
    });
    y -= size + gapAfter;
  }

  function drawLine() {
    ensureSpace(10);
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.75,
      color: rgb(0.15, 0.15, 0.15),
    });
    y -= 10;
  }

  function drawWrapped(text, useFont, size, lineGap = 3) {
    for (const line of wrapText(text, useFont, size, CONTENT_WIDTH)) {
      ensureSpace(size + lineGap);
      page.drawText(line, { x: MARGIN, y, size, font: useFont });
      y -= size + lineGap;
    }
  }
  ensureSpace(28);
  page.drawText("USN", { x: MARGIN, y: y - 4, size: 10, font: boldFont });
  for (let i = 0; i < 10; i += 1) {
    page.drawRectangle({
      x: MARGIN + 32 + i * 15,
      y: y - 8,
      width: 14,
      height: 16,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.75,
    });
  }
  y -= 26;

  drawCentered(
    sanitizeForPdf(
      font,
      (
        university?.short_name ||
        university?.name ||
        "UNIVERSITY"
      ).toUpperCase(),
    ),
    boldFont,
    13,
    4,
  );
  drawCentered("MODEL QUESTION PAPER", boldFont, 12, 4);
  drawCentered(`(AI-generated - Model Paper ${paperNumber})`, font, 8.5, 6);
  if (program?.name || branch?.name) {
    drawCentered(
      sanitizeForPdf(
        font,
        [program?.name, branch?.name].filter(Boolean).join(" - "),
      ),
      font,
      10,
      4,
    );
  }
  drawCentered(
    sanitizeForPdf(font, subject.full_name || subject.canonical_name),
    boldFont,
    11,
    10,
  );

  ensureSpace(16);
  page.drawText("Time: 3 Hrs", { x: MARGIN, y, size: 10, font });
  const maxMarksText = "Max. Marks: 100";
  page.drawText(maxMarksText, {
    x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(maxMarksText, 10),
    y,
    size: 10,
    font,
  });
  y -= 18;

  drawWrapped(
    "Note: Answer any FIVE full questions, choosing ONE full question from each module.",
    font,
    9.5,
  );
  y -= 6;
  drawLine();
  y -= 8;

  for (const mod of modules) {
    ensureSpace(20);
    drawCentered(`Module ${mod.moduleNumber}`, boldFont, 11, 8);

    mod.questionChoices.forEach((choice, choiceIndex) => {
      const questionNumber = (mod.moduleNumber - 1) * 2 + choiceIndex + 1;

      choice.subQuestions.forEach((sub) => {
        const subLabel = sub.label ? sanitizeForPdf(font, sub.label) : "";
        const subText = sanitizeForPdf(font, sub.text);
        const marksText = `[${sub.marks} Marks]`;
        const marksWidth = font.widthOfTextAtSize(marksText, 9.5);
        const labelWidth = 30;
        const maxTextWidth = CONTENT_WIDTH - labelWidth - marksWidth - 10;
        const lines = wrapText(subText, font, 10.5, maxTextWidth);

        lines.forEach((line, lineIndex) => {
          ensureSpace(15);
          if (lineIndex === 0) {
            const label = subLabel
              ? `${questionNumber}. ${subLabel})`
              : `${questionNumber}.`;
            page.drawText(label, { x: MARGIN, y, size: 10.5, font: boldFont });
          }
          page.drawText(line, { x: MARGIN + labelWidth, y, size: 10.5, font });
          if (lineIndex === lines.length - 1) {
            page.drawText(marksText, {
              x: PAGE_WIDTH - MARGIN - marksWidth,
              y,
              size: 9.5,
              font,
            });
          }
          y -= 14;
        });
      });

      y -= 4;
      if (choiceIndex === 0) {
        ensureSpace(16);
        drawCentered("OR", boldFont, 10, 8);
      }
    });

    y -= 8;
  }

  return pdfDoc.save();
}

// ── Handler ──────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: CORS_HEADERS });

  try {
    if (req.method !== "POST") throw httpError(405, "Method not allowed");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw httpError(
        500,
        "Server misconfigured: missing Supabase environment variables",
      );
    }
    if (!geminiKey)
      throw httpError(
        500,
        "Server misconfigured: missing GEMINI_API_KEY secret",
      );

    // Requires a signed-in student — supabase-js's functions.invoke()
    // automatically forwards the caller's session as this header.
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } =
      await userClient.auth.getUser();
    if (userError || !userData?.user) throw httpError(401, "Sign in required");

    let subjectId;
    let forceRegenerate = false;
    try {
      ({ subjectId, forceRegenerate = false } = await req.json());
    } catch {
      throw httpError(400, "Invalid request body");
    }
    if (!subjectId) throw httpError(400, "subjectId is required");

    const db = createClient(supabaseUrl, serviceRoleKey);

    const existing = await fetchCachedPapers(db, subjectId);
    if (!forceRegenerate && existing.every((row) => row?.status === "ready")) {
      return jsonResponse({ papers: existing });
    }
    if (
      !forceRegenerate &&
      existing.some(
        (row) => row?.status === "generating" && !isStale(row.generated_at),
      )
    ) {
      return jsonResponse({ status: "generating", papers: existing });
    }

    await claimGenerationSlot(db, subjectId);

    try {
      const context = await loadSubjectContext(db, subjectId);
      if (!context.modules.length) {
        throw httpError(
          422,
          "Not enough question data yet to generate model papers for this subject.",
        );
      }

      const aiResult = await callGemini(geminiKey, buildPrompt(context));
      if (!Array.isArray(aiResult?.papers) || aiResult.papers.length === 0) {
        throw httpError(502, "Gemini did not return any papers");
      }

      const finalRows = [];
      for (const paper of aiResult.papers.slice(0, 3)) {
        const paperNumber = PAPER_NUMBERS.includes(paper.paperNumber)
          ? paper.paperNumber
          : finalRows.length + 1;
        const bytes = await buildPaperPdf({
          ...context,
          paperNumber,
          modules: paper.modules ?? [],
        });
        const path = buildStoragePath(context, paperNumber);

        const { error: uploadError } = await db.storage
          .from(STORAGE_BUCKET)
          .upload(path, bytes, {
            contentType: "application/pdf",
            upsert: true,
          });
        if (uploadError)
          throw httpError(500, `Upload failed: ${uploadError.message}`);

        const { data: pub } = db.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(path);

        finalRows.push({
          subject_id: subjectId,
          paper_number: paperNumber,
          title: `Model Paper ${paperNumber}`,
          storage_path: path,
          pdf_url: pub.publicUrl,
          status: "ready",
          source_question_count: context.totalQuestionCount,
          model_used: GEMINI_MODEL,
          generated_at: new Date().toISOString(),
        });
      }

      const { error: upsertError } = await db
        .from("model_question_paper")
        .upsert(finalRows, { onConflict: "subject_id,paper_number" });
      if (upsertError)
        throw httpError(
          500,
          `Failed to save generated papers: ${upsertError.message}`,
        );

      return jsonResponse({ papers: finalRows });
    } catch (genErr) {
      await markFailed(db, subjectId);
      throw genErr;
    }
  } catch (err) {
    console.error("generate-model-papers failed", err);
    return jsonResponse(
      { error: err?.message ?? "Unexpected error" },
      err?.status ?? 500,
    );
  }
});
