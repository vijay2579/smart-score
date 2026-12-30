import test from "node:test";
import assert from "node:assert/strict";
import {
  cutAtBoundary,
  getSubjectCourseCode,
  matchVtuSyllabusCourse,
  normalizeVtuCourseCode,
  parseSyllabusModules,
  syllabusFullText,
  syllabusRowMatchesSelection,
} from "../src/utils/vtuSyllabusText.js";

const rows = [
  { id: "old-ddco", scheme: 2022, code: "BCS302", title: "Digital Design and Computer Organization", semester: 3 },
  { id: "new-ddco", scheme: 2025, code: "1BCS303", title: "Digital Design and Computer Organization", semester: 3 },
  { id: "new-dbms", scheme: 2025, code: "1BCS402", title: "Database Management Systems", semester: 4 },
];

test("extracts a subject code from the canonical academic identity", () => {
  assert.equal(getSubjectCourseCode({ canonical_name: "BE-CSE-SEM3-BCS302" }), "BCS302");
  assert.equal(getSubjectCourseCode({ canonical_name: "BE-CSE-SEM3-1BCS303" }), "1BCS303");
  assert.equal(getSubjectCourseCode({ full_name: "1BCS402 Database Management Systems" }), "1BCS402");
});

test("normalizes spacing and punctuation but never strips scheme-specific prefixes", () => {
  assert.equal(normalizeVtuCourseCode("BCS 302"), "BCS302");
  assert.equal(normalizeVtuCourseCode("1-bcs-303"), "1BCS303");
  assert.notEqual(normalizeVtuCourseCode("1BCS303"), normalizeVtuCourseCode("BCS303"));
});

test("matches the exact course code only inside the explicitly selected scheme", () => {
  const subject = { canonical_name: "BE-CSE-SEM3-BCS302", full_name: "Digital Design and Computer Organization" };
  assert.equal(matchVtuSyllabusCourse(rows, subject, 2022)?.id, "old-ddco");
  assert.equal(matchVtuSyllabusCourse(rows, subject, 2025), null);
  assert.equal(matchVtuSyllabusCourse(rows, { canonical_name: "BE-CSE-SEM3-1BCS303" }, 2025)?.id, "new-ddco");
});

test("does not title-match or cross-map 2022 and 2025 courses", () => {
  const subject = { canonical_name: "BE-CSE-SEM3-BCS302", full_name: "Digital Design and Computer Organization" };
  assert.equal(matchVtuSyllabusCourse([{ ...rows[1], code: "BCS303" }], subject, 2022), null);
  assert.equal(matchVtuSyllabusCourse([{ ...rows[1], scheme: 2022 }], subject, 2022), null);
  assert.equal(matchVtuSyllabusCourse([{ ...rows[2], title: "Database Management Systems" }], { canonical_name: "BE-CSE-SEM4-BCS403" }, 2025), null);
});

test("rejects stale content when the detail id or code no longer matches the selected row", () => {
  const selected = rows[0];
  assert.equal(syllabusRowMatchesSelection({ id: "old-ddco", code: "BCS302" }, selected), true);
  assert.equal(syllabusRowMatchesSelection({ id: "new-ddco", code: "1BCS303" }, selected), false);
  assert.equal(syllabusRowMatchesSelection({ id: "old-ddco", code: "1BCS303" }, selected), false);
});

test("preserves same-line module heading content", () => {
  const parsed = parseSyllabusModules("MODULE-1: Framing and error control\nStop-and-wait ARQ\nMODULE-2: LAN protocols\nEthernet");
  assert.deepEqual(parsed.modules.map(({ n, title, text }) => ({ n, title, text })), [
    { n: 1, title: "Framing and error control", text: "Module-1: Framing and error control\nStop-and-wait ARQ" },
    { n: 2, title: "LAN protocols", text: "Module-2: LAN protocols\nEthernet" },
  ]);
});

test("short display titles never truncate the copied same-line module topics", () => {
  const topics = `${"A full syllabus topic; ".repeat(8)}Last required topic`;
  const parsed = parseSyllabusModules(`MODULE-1: ${topics}\nAdditional explanation`);
  assert.ok(parsed.modules[0].title.length <= 90);
  assert.ok(parsed.modules[0].text.includes(topics));
  assert.match(syllabusFullText(`MODULE-1: ${topics}\nAdditional explanation`), /Last required topic/);
});

test("2025 suggested learning resources stop the module body", () => {
  const parsed = parseSyllabusModules("MODULE-5\nPipelining and cache\nSuggested Learning Resources: (Text Book/ Reference Book/ Manuals):\nUnrelated back matter");
  assert.match(parsed.modules[0].text, /Pipelining and cache/);
  assert.doesNotMatch(parsed.modules[0].text, /Suggested Learning|Unrelated back matter/);
});

test("does not fabricate Module 1 for unsectioned content", () => {
  const content = "Course outcomes\nUnderstand routing and switching.";
  const parsed = parseSyllabusModules(content);
  assert.deepEqual(parsed.modules, []);
  assert.equal(parsed.other, content);
  assert.equal(syllabusFullText(content), content);
});

test("stops module parsing at the back matter without discarding earlier modules", () => {
  const parsed = parseSyllabusModules("MODULE 1: Signals\nFourier series\nCourse Outcomes\nOutcome text\nReference Books\nBook");
  assert.equal(parsed.modules.length, 1);
  assert.match(parsed.modules[0].text, /Fourier series/);
  assert.doesNotMatch(parsed.modules[0].text, /Reference Books/);
});

test("cuts long text at a readable line or word boundary", () => {
  assert.equal(cutAtBoundary("one\ntwo\nthree", 7), "one\ntwo");
  assert.equal(cutAtBoundary("alpha beta gamma", 10), "alpha beta");
  assert.equal(cutAtBoundary("short", 10), "short");
});
