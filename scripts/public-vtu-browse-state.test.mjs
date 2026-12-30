import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_SCHEMES,
  filterPublicSubjects,
  getDefaultBranchId,
  getDefaultSemester,
  getSchemeOptions,
  resetBrowseFilters,
} from "../src/utils/publicVtuBrowse.js";

const branches = [
  { id: "first", name: "Electronics and Communication Engineering", code: "ECE" },
  { id: "cse", name: "Computer Science and Engineering", code: "CSE" },
];

const subjects = [
  {
    id: "dbms",
    canonical_name: "21CS53",
    full_name: "Database Management Systems",
    scheme_names: ["2022 Scheme", "2025 Scheme"],
  },
  {
    id: "os",
    canonical_name: "21CS54",
    full_name: "Operating Systems",
    scheme_names: ["2022 Scheme"],
  },
  {
    id: "math",
    canonical_name: "21MAT41",
    full_name: "Mathematics for Computer Science",
    scheme_names: ["2025 Scheme"],
  },
];

test("prefers an available CSE branch without inventing an ID", () => {
  assert.equal(getDefaultBranchId(branches), "cse");
  assert.equal(getDefaultBranchId([{ id: "only", name: "Civil Engineering", code: "CV" }]), "only");
  assert.equal(getDefaultBranchId([]), "");
});

test("selects the first valid semester returned by the catalog", () => {
  assert.equal(getDefaultSemester([3, 5, 8]), "3");
  assert.equal(getDefaultSemester(["bad", 9, 2]), "2");
  assert.equal(getDefaultSemester([]), "");
});

test("filters only loaded subject metadata by name, code, and scheme", () => {
  assert.deepEqual(filterPublicSubjects(subjects, { search: "21CS5" }).map((subject) => subject.id), ["dbms", "os"]);
  assert.deepEqual(filterPublicSubjects(subjects, { search: "mathematics", scheme: "2025 Scheme" }).map((subject) => subject.id), ["math"]);
  assert.deepEqual(filterPublicSubjects(subjects, { scheme: "missing scheme" }), []);
  assert.equal(filterPublicSubjects(subjects).length, 3);
});

test("derives scheme chips from returned subject metadata", () => {
  assert.deepEqual(getSchemeOptions(subjects), ["2022 Scheme", "2025 Scheme"]);
  assert.equal(ALL_SCHEMES, "");
});

test("server searches do not silently drop the selected scheme", () => {
  assert.deepEqual(getSchemeOptions([], "2025 Scheme"), ["2025 Scheme"]);
  assert.deepEqual(getSchemeOptions([subjects[1]], "2025 Scheme"), ["2022 Scheme", "2025 Scheme"]);
  assert.deepEqual(getSchemeOptions(subjects, "2022 Scheme"), ["2022 Scheme", "2025 Scheme"]);
  assert.deepEqual(filterPublicSubjects([subjects[1]], { scheme: "2025 Scheme" }), []);
});

test("clear filters resets only local search and scheme state", () => {
  assert.deepEqual(resetBrowseFilters(), { search: "", scheme: ALL_SCHEMES });
});
