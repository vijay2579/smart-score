import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  isValidReportId,
  isValidShareToken,
  sanitizeSharedReport,
} from "../src/utils/shareValidation.js";
import {
  buildShareAppUrl,
  isValidReportShareToken,
  normalizeShareAppBase,
} from "../supabase/functions/_shared/report-share.ts";
import { normalizeSearchInsightRow } from "../src/store/contentApi/normalizers.js";

const reportId = "01234567-89ab-4cde-8fab-0123456789ab";
const subjectId = "11234567-89ab-4cde-8fab-0123456789ab";
const questionId = "21234567-89ab-4cde-8fab-0123456789ab";
const token = "0123456789abcdef0123456789abcdef";

function validRow(overrides = {}) {
  const now = Date.now();
  return {
    report_id: reportId,
    subject_id: subjectId,
    subject_name: "Database Management Systems",
    headline: "Study shortlist",
    question_count: 2,
    created_at: new Date(now - 60_000).toISOString(),
    expires_at: new Date(now + 60 * 60_000).toISOString(),
    share_expires_at: null,
    locked: true,
    questions: [{
      id: questionId,
      question_text: "Explain normalization.",
      marks: 10,
      topic_name: "Database design",
      unit: 2,
      answer_text: "This field must not be shared.",
      solution_text: "This field must not be shared.",
      pdf_url: "https://example.test/paper.pdf",
      paper_url: "https://example.test/paper",
    }],
    ...overrides,
  };
}

test("share IDs and tokens use exact, bounded formats", () => {
  assert.equal(isValidReportId(reportId), true);
  assert.equal(isValidReportId("../../admin"), false);
  assert.equal(isValidShareToken(token), true);
  assert.equal(isValidReportShareToken(token), true);
  for (const badToken of ["short", `${token}/extra`, `${token}0`, "g".repeat(32), null, 123]) {
    assert.equal(isValidShareToken(badToken), false);
    assert.equal(isValidReportShareToken(badToken), false);
  }
});

test("share RPC data is strictly whitelisted and never forwards answer or file fields", () => {
  const shared = sanitizeSharedReport(validRow());
  assert.ok(shared);
  assert.deepEqual(Object.keys(shared.questions[0]).sort(), ["id", "marks", "question_text", "topic_name", "unit"]);
  assert.equal("answer_text" in shared.questions[0], false);
  assert.equal("solution_text" in shared.questions[0], false);
  assert.equal("pdf_url" in shared.questions[0], false);
  assert.equal("paper_url" in shared.questions[0], false);
  assert.equal(shared.questions.length, 1);
  assert.equal(shared.shareExpiresAt, null);
  assert.equal(sanitizeSharedReport(validRow({ subject_name: "Unsafe\nSubject" })).subjectName, "Unsafe Subject");
});

test("permanent share links remain valid beyond personal report retention", () => {
  const oldReport = sanitizeSharedReport(validRow({
    expires_at: new Date(Date.now() - 60_000).toISOString(),
    share_expires_at: null,
  }));
  assert.ok(oldReport);
  assert.equal(oldReport.shareExpiresAt, null);
  const rowMissingExpiry = validRow();
  delete rowMissingExpiry.share_expires_at;
  assert.equal(sanitizeSharedReport(rowMissingExpiry), null);
});

test("owner report state describes permanent sharing without forwarding a share token", () => {
  const report = normalizeSearchInsightRow({ ...validRow(), share_token: token });
  assert.equal(report.keptWhileShared, true);
  assert.equal("share_token" in report, false);
  assert.equal(normalizeSearchInsightRow(validRow()).keptWhileShared, false);
  assert.equal(normalizeSearchInsightRow({ ...validRow(), share_token: token, share_expires_at: "2020-01-01" }).keptWhileShared, false);
});

test("malformed, expired, oversized and over-count share data fails closed", () => {
  const malformed = [
    validRow({ report_id: "not-a-uuid" }),
    validRow({ subject_id: "not-a-uuid" }),
    validRow({ subject_name: "x".repeat(161) }),
    validRow({ question_count: 41 }),
    validRow({ question_count: 0 }),
    validRow({ locked: "false" }),
    validRow({ questions: [] }),
    validRow({ questions: Array.from({ length: 41 }, (_, i) => ({ id: questionId, question_text: `Q${i}`, unit: 1 })) }),
    validRow({ share_expires_at: new Date(Date.now() - 1000).toISOString() }),
    validRow({ share_expires_at: "not-a-date" }),
    validRow({ questions: [{ id: questionId, question_text: "x".repeat(4097), unit: 1 }] }),
  ];
  for (const row of malformed) assert.equal(sanitizeSharedReport(row), null);
});

test("social-preview redirects only to a safe app base and validated in-app token route", () => {
  const fallback = "https://smart-score.in";
  assert.equal(normalizeShareAppBase("https://preview.smart-score.in/", fallback), "https://preview.smart-score.in");
  assert.equal(normalizeShareAppBase("javascript:alert(1)", fallback), fallback);
  assert.equal(normalizeShareAppBase("https://preview.test/?next=https://evil.test", fallback), fallback);
  assert.equal(buildShareAppUrl(fallback, token), `https://smart-score.in/share/${token}`);
  assert.throws(() => buildShareAppUrl(fallback, "../../admin"), TypeError);
});

test("shared app route contains no PDF actions and share-copy avoids paper-download claims", async () => {
  const [page, dialog, preview, migration] = await Promise.all([
    readFile(new URL("../src/pages/SharedReportPage.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/report/ShareReportDialog.jsx", import.meta.url), "utf8"),
    readFile(new URL("../supabase/functions/share-preview/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/20261230133254_report_share_links_no_expiry.sql", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(page, /ReportPdfActions|downloadPredictedQuestionsPdf|Model Paper \(PDF\)/);
  assert.match(page, /open the full shared question set in the app/i);
  assert.match(dialog, /link only/i);
  assert.match(dialog, /no PDFs or question papers are\s+attached or downloaded/i);
  assert.match(dialog, /questions only, not model-answer text/i);
  assert.match(dialog, /no automatic expiry/i);
  assert.doesNotMatch(dialog, /24 hours/i);
  assert.match(dialog, /https:\/\/wa\.me\//);
  assert.match(preview, /searchParams\.getAll\("t"\)/);
  assert.match(migration, /share_expires_at = null/i);
  assert.match(migration, /and share_expires_at > now\(\)/i);
  assert.doesNotMatch(migration, /insert into public\.(paper|question|subject)|update public\.(paper|question)(_|\s)/i);
});
