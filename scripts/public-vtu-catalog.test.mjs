import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePublicCatalogRequest,
  sanitizePublicBranches,
  sanitizePublicSemesters,
  sanitizePublicSubjects,
  serializePublicCatalogResponse,
  MAX_PUBLIC_CATALOG_RESPONSE_BYTES,
} from "../supabase/functions/_shared/public-vtu-catalog.ts";

const branchId = "e193557b-5fcb-420a-84c0-62f16da4b7a9";

function parsed(body) {
  const result = parsePublicCatalogRequest(body);
  assert.equal(result.ok, true, result.ok ? undefined : result.error);
  return result.request;
}

test("public browse accepts only the three read-only catalog actions", () => {
  assert.deepEqual(parsed({ action: "branches" }), { action: "branches" });
  assert.deepEqual(parsed({ action: "semesters", branchId }), { action: "semesters", branchId });
  assert.deepEqual(parsed({ action: "subjects", branchId, semester: "5", search: "  DBMS " }), {
    action: "subjects",
    branchId,
    semester: 5,
    search: "DBMS",
  });
  assert.equal(parsePublicCatalogRequest({ action: "questions", branchId }).ok, false);
  assert.equal(parsePublicCatalogRequest({ action: "papers", branchId }).ok, false);
});

test("requests reject malformed branch IDs and semesters outside VTU's 1–8 range", () => {
  assert.equal(parsePublicCatalogRequest({ action: "semesters", branchId: "not-a-uuid" }).ok, false);
  for (const semester of [0, 9, 1.5, "", "nine"]) {
    assert.equal(parsePublicCatalogRequest({ action: "subjects", branchId, semester }).ok, false);
  }
});

test("subject search is trimmed and bounded before it reaches the database RPC", () => {
  const search = "x".repeat(200);
  const request = parsed({ action: "subjects", branchId, semester: 2, search });
  assert.equal(request.search.length, 80);
  assert.equal(request.search, "x".repeat(80));
  assert.equal(parsePublicCatalogRequest({ action: "subjects", branchId, semester: 2, search: [] }).ok, false);
});

test("catalog sanitizers return only small, public labels and valid semester values", () => {
  assert.deepEqual(
    sanitizePublicBranches([{ id: branchId, name: "Artificial Intelligence & Data Science", code: "AI & DS", is_admin: true }]),
    [{ id: branchId, name: "Artificial Intelligence & Data Science", code: "AI & DS" }],
  );
  assert.deepEqual(sanitizePublicSemesters([{ semester: 2 }, { semester: 1 }, { semester: 2 }, { semester: 9 }]), [1, 2]);

  const rows = sanitizePublicSubjects([{
    id: "subject-1",
    canonical_name: "DBMS",
    full_name: "Database Management Systems",
    semester: 5,
    scheme_names: ["2022 Scheme", "2025 Scheme", 4],
    paper_count: 7,
    exact_semester: true,
    question: "must not leave the server",
    pdf_url: "must not leave the server",
    price: 100,
    user_id: "private",
  }]);
  assert.deepEqual(rows, [{
    id: "subject-1",
    canonical_name: "DBMS",
    full_name: "Database Management Systems",
    semester: 5,
    scheme_names: ["2022 Scheme", "2025 Scheme"],
    paper_count: 7,
    exact_semester: true,
  }]);
  assert.equal("question" in rows[0], false);
  assert.equal("pdf_url" in rows[0], false);
  assert.equal("price" in rows[0], false);
  assert.equal("user_id" in rows[0], false);
});

test("catalog results cap rows, identifiers, labels and scheme arrays", () => {
  const longLabel = "x".repeat(2000);
  const branches = sanitizePublicBranches(Array.from({ length: 40 }, () => ({ id: longLabel, name: longLabel, code: longLabel })));
  assert.equal(branches.length, 32);
  assert.equal(branches[0].id.length, 64);
  assert.equal(branches[0].name.length, 160);
  assert.equal(branches[0].code.length, 64);
  const subjects = sanitizePublicSubjects(Array.from({ length: 70 }, () => ({
    id: longLabel,
    canonical_name: longLabel,
    full_name: longLabel,
    semester: 5,
    scheme_names: Array.from({ length: 12 }, (_, index) => `${index}${longLabel}`),
  })));
  assert.equal(subjects.length, 60);
  assert.equal(subjects[0].id.length, 64);
  assert.equal(subjects[0].canonical_name.length, 160);
  assert.equal(subjects[0].full_name.length, 240);
  assert.equal(subjects[0].scheme_names.length, 8);
  assert.ok(subjects[0].scheme_names.every((name) => name.length <= 80));
  const serialized = serializePublicCatalogResponse({ data: subjects });
  assert.ok(new TextEncoder().encode(serialized).byteLength <= MAX_PUBLIC_CATALOG_RESPONSE_BYTES);
});

test("catalog response limit is checked in UTF-8 bytes, not character count", () => {
  assert.equal(serializePublicCatalogResponse({ data: [] }), '{"data":[]}');
  const multibyteLabel = "界".repeat(Math.floor(MAX_PUBLIC_CATALOG_RESPONSE_BYTES / 2));
  assert.ok(multibyteLabel.length < MAX_PUBLIC_CATALOG_RESPONSE_BYTES);
  assert.throws(() => serializePublicCatalogResponse({ data: multibyteLabel }), RangeError);
});
