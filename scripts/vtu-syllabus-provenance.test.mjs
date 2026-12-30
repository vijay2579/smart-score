import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getVtuSyllabusProvenance } from "../src/utils/vtuSyllabusProvenance.js";

const courses = ["2022-BCS302", "2022-BCS403", "2025-1BCS303", "2025-1BCS402"];
const fixtures = courses.map((course) => JSON.parse(readFileSync(new URL(`./fixtures/vtu-syllabus/${course}-stored.json`, import.meta.url), "utf8")));

for (const fixture of fixtures) {
  const { row, detail } = fixture;
  test(`official source attribution requires exact audited ${row.scheme} ${row.code} content`, async () => {
    const result = await getVtuSyllabusProvenance({ ...row, content: detail.content });
    assert.equal(result.contentVerified, true);
    assert.equal(result.verifiedAt, "2026-12-30");
    const url = new URL(result.officialUrl);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "vtu.ac.in");
    assert.match(url.pathname, /\.pdf$/);
  });
}

test("altered stored text loses its verification without losing the official reference", async () => {
  const { row, detail } = fixtures[0];
  const changed = await getVtuSyllabusProvenance({ ...row, content: `${detail.content}\nAltered topic` });
  assert.equal(changed.contentVerified, false);
  assert.equal(changed.verifiedAt, null);
  assert.equal(changed.officialUrl, "https://vtu.ac.in/pdf/2022_3to8/2csessyll.pdf");
});

test("never equates old and new course identities or verifies another course's body", async () => {
  const { detail } = fixtures[0];
  for (const identity of [
    { scheme: 2025, code: "BCS302" },
    { scheme: 2025, code: "1BCS302" },
    { scheme: 2025, code: "1BCS303" },
    { scheme: 2022, code: "BCS403" },
  ]) {
    const result = await getVtuSyllabusProvenance({ ...identity, content: detail.content });
    assert.equal(result.contentVerified, false, JSON.stringify(identity));
    assert.equal(result.verifiedAt, null);
  }
});

test("unknown, empty and oversized content is explicitly unverified", async () => {
  for (const input of [undefined, {}, { scheme: 2022, code: "BCS999", content: "Module 1" },
    { scheme: 2022, code: "BCS302", content: "" },
    { scheme: 2022, code: "BCS302", content: "x".repeat(500001) }]) {
    const result = await getVtuSyllabusProvenance(input);
    assert.equal(result.contentVerified, false);
    assert.equal(result.verifiedAt, null);
    assert.ok(result.officialUrl.startsWith("https://vtu.ac.in/"));
  }
});
