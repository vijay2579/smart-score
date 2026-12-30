import test from "node:test";
import assert from "node:assert/strict";
import {
  clearGuestSelectedSubject,
  clearSelectedSubject,
  GUEST_SELECTION_STORAGE_KEY,
  loadGuestSelectedSubject,
  loadLatestSelectedSubject,
  loadSelectedSubject,
  saveGuestSelectedSubject,
  saveSelectedSubject,
} from "../src/utils/selectedSubjectStorage.js";

const values = new Map();
globalThis.localStorage = {
  getItem(key) {
    return values.has(key) ? values.get(key) : null;
  },
  setItem(key, value) {
    values.set(key, String(value));
  },
  removeItem(key) {
    values.delete(key);
  },
};

test.beforeEach(() => values.clear());

test("guest selection persists in its own local-only record", () => {
  saveGuestSelectedSubject({
    branchId: "branch-cse",
    programId: "program-vtu-be",
    universityId: "university-vtu",
    semester: 1,
    subject: { id: "subject-dbms", full_name: "Database Management Systems", semester: 1 },
  });

  assert.ok(values.has(GUEST_SELECTION_STORAGE_KEY));
  assert.deepEqual(loadGuestSelectedSubject(), {
    branchId: "branch-cse",
    programId: "program-vtu-be",
    universityId: "university-vtu",
    semester: 1,
    subject: {
      id: "subject-dbms",
      canonical_name: null,
      full_name: "Database Management Systems",
      branch_id: null,
      semester: 1,
    },
  });
});

test("guest and account records never hydrate each other", () => {
  saveGuestSelectedSubject({ branchId: "branch-cse", semester: 1, subject: { id: "guest-subject", semester: 1 } });
  saveSelectedSubject("account-a", "branch-cse", { branchId: "branch-cse", semester: 3, subject: { id: "account-subject", semester: 3 } });

  assert.equal(loadGuestSelectedSubject().subject.id, "guest-subject");
  assert.equal(loadSelectedSubject("account-a", "branch-cse").subject.id, "account-subject");
  assert.equal(loadLatestSelectedSubject("account-a").subject.id, "account-subject");
  assert.equal(loadSelectedSubject("account-b", "branch-cse"), null);
  assert.equal(loadLatestSelectedSubject("account-b"), null);
});

test("account reload restores the latest branch even when it differs from the profile branch", () => {
  saveSelectedSubject("account-a", "profile-branch", { branchId: "profile-branch", semester: 1 });
  saveSelectedSubject("account-a", "browsed-branch", {
    branchId: "browsed-branch",
    semester: 3,
    subject: { id: "browsed-subject", semester: 3 },
  });

  assert.equal(loadSelectedSubject("account-a", "profile-branch").semester, 1);
  assert.deepEqual(loadLatestSelectedSubject("account-a"), {
    branchId: "browsed-branch",
    programId: null,
    universityId: null,
    semester: 3,
    subject: {
      id: "browsed-subject",
      canonical_name: null,
      full_name: null,
      branch_id: null,
      semester: 3,
    },
  });
});

test("branch-only account selection is retained while subject is still empty", () => {
  saveSelectedSubject("account-a", "branch-civil", { branchId: "branch-civil" });

  assert.deepEqual(loadLatestSelectedSubject("account-a"), {
    branchId: "branch-civil",
    programId: null,
    universityId: null,
    semester: null,
    subject: null,
  });
});

test("clearing guest state does not remove authenticated branch state", () => {
  saveGuestSelectedSubject({ branchId: "branch-cse", semester: 1 });
  saveSelectedSubject("account-a", "branch-cse", { branchId: "branch-cse", semester: 3 });

  clearGuestSelectedSubject();

  assert.equal(loadGuestSelectedSubject(), null);
  assert.equal(loadSelectedSubject("account-a", "branch-cse").semester, 3);

  clearSelectedSubject("account-a", "branch-cse");
  assert.equal(loadSelectedSubject("account-a", "branch-cse"), null);
});
