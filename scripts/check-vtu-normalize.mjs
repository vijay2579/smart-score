// Verifies the canonical normalizer and that handle-paper-upload carries an
// identical embedded copy. Run: node scripts/check-vtu-normalize.mjs
import fs from "node:fs";
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url).pathname;
const src = root + "supabase/functions/_shared/vtu-normalize.ts";
execSync(`npx --yes esbuild ${src} --outfile=/tmp/vtu-normalize.mjs --format=esm`, { stdio: "inherit" });
const m = await import(pathToFileURL("/tmp/vtu-normalize.mjs").href + `?t=${Date.now()}`);
const { parseSemester, parseSemesterNumber, normalizeSubjectCode, codeVariants, codeFamily, inferSchemeYearFromSubjectCode, normalizeTitle, trimmedCodeCandidates } = m;

let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
};

// ── Semester: every spelling of 1..8 ──
const semForms = [
  (n) => String(n), (n) => `0${n}`, (n) => `${n}${["st","nd","rd","th"][Math.min(n,4)-1]}`,
  (n) => ["I","II","III","IV","V","VI","VII","VIII"][n-1],
  (n) => ["I","II","III","IV","V","VI","VII","VIII"][n-1].toLowerCase(),
  (n) => ["First","Second","Third","Fourth","Fifth","Sixth","Seventh","Eighth"][n-1],
  (n) => ["First","Second","Third","Fourth","Fifth","Sixth","Seventh","Eighth"][n-1].toLowerCase(),
];
const wraps = [
  (s) => s, (s) => `${s} semester`, (s) => `${s} sem`, (s) => `${s} sem.`, (s) => `semester ${s}`,
  (s) => `semester: ${s}`, (s) => `sem ${s}`, (s) => `sem-${s}`, (s) => `${s} SEMESTER`, (s) => `${s.toUpperCase()} sem`,
  (s) => `${s}th`, (s) => `${s}th sem`, (s) => `  ${s}   `, (s) => `${s}.`,
];
for (let n = 1; n <= 8; n++) for (const f of semForms) for (const w of wraps) {
  const base = f(n);
  // The `${s}th` wraps only make sense for bare numerals/romans, not for
  // forms that already carry a suffix or are spelled as words.
  if ((w === wraps[10] || w === wraps[11]) && !/^(\d|I{1,3}|IV|V|VI{0,3}|VIII)$/.test(base)) continue;
  const t = w(base);
  eq(`sem ${JSON.stringify(t)}`, parseSemester(t), n);
}
eq("number 5", parseSemester(5), 5);
eq("out of range 9", parseSemester("9"), null);
eq("zero", parseSemester("0"), null);
eq("empty", parseSemester(""), null);
eq("null", parseSemester(null), null);
// typos
for (const [t, n] of [["Thrid Semester",3],["Fivth sem",5],["forth semester",4],["secound sem",2],["eigth sem",8],["Frist",1]]) eq(`typo ${t}`, parseSemester(t), n);
// combined
for (const t of ["First/Second", "1/2", "1st/2nd", "I/II", "I & II", "1 & 2", "1 and 2", "3-4", "III-IV", "VII and VIII", "VII/VIII Semester", "5 & 6 semester", "First/Second Semester", "3rd & 4th sem"]) {
  eq(`combined ${t}`, parseSemester(t), "combined");
}
eq("combined number first", parseSemesterNumber("First/Second Semester"), 1);
eq("combined number 3-4", parseSemesterNumber("3-4"), 3);
eq("combined number VII and VIII", parseSemesterNumber("VII and VIII"), 7);
eq("plain number still number", parseSemesterNumber("5th Sem"), 5);

// ── Codes ──
for (const [i, o] of [
  ["BCS402","BCS402"],["bcs402","BCS402"],["Bcs 402","BCS402"],["BCS 402","BCS402"],["BCS-402","BCS402"],["BCS_402","BCS402"],
  ["BCS\t402","BCS402"],["1BCS302","1BCS302"],["1bcs 302","1BCS302"],["IBCS302","1BCS302"],["lBCS302","1BCS302"],["IBMATCS101","1BMATCS101"],
  ["BCS306A","BCS306A"],["BCS306a","BCS306A"],["BCS306 A","BCS306A"],["BCS306x","BCS306X"],["BME504L","BME504L"],["18CS42","18CS42"],["21CS42","21CS42"],
  ["1BMATDIP310","1BMATDIP310"],["BEE 302 (CSE)","BEE302"],["",null],[null,null],["12",null],["BCS40212345678901",null],
]) eq(`code ${JSON.stringify(i)}`, normalizeSubjectCode(i), o);
eq("variants BCS306X", codeVariants("BCS306x"), ["BCS306X","BCS306"]);
eq("variants BME504L", codeVariants("BME504L"), ["BME504L","BME504"]);
eq("variants plain", codeVariants("bcs 402"), ["BCS402"]);
eq("family BCS306A", codeFamily("BCS306A"), "BCS306");
eq("family BCSL305", codeFamily("BCSL305"), "BCSL305");
eq("family 1BCSL307A", codeFamily("1BCSL307A"), "1BCSL307");
eq("family BME504L", codeFamily("BME504L"), "BME504");
// ── Scheme ──
for (const [i, o] of [["BCS402",2022],["BESCK104B",2022],["1BCS302",2025],["1BCP308",2025],["18CS42",2018],["17CS42",2017],["21CS42",2021],["CS402",null],[null,null]]) eq(`scheme ${i}`, inferSchemeYearFromSubjectCode(i), o);
// ── Titles ──
eq("title &/and", normalizeTitle("Software Engineering & Project Management"), normalizeTitle("software engineering and project management"));
eq("title punct", normalizeTitle("  DBMS: Database Mgmt.  Systems! "), normalizeTitle("DBMS Database Mgmt Systems"));

// ── Year-suffixed folder codes ──
eq("trim BCHES102202", trimmedCodeCandidates("BCHES102202"), ["BCHES102"]);
eq("trim BPHYC102202", trimmedCodeCandidates("BPHYC102202"), ["BPHYC102"]);
eq("trim 1BAIA103203", trimmedCodeCandidates("1BAIA103203"), ["1BAIA103"]);
eq("trim BIDTK158258", trimmedCodeCandidates("BIDTK158258"), ["BIDTK158"]);
eq("trim clean BCHES102", trimmedCodeCandidates("BCHES102"), []);
eq("trim BCS402", trimmedCodeCandidates("BCS402"), []);

// ── Embedded copy identical ──
const upload = fs.readFileSync(root + "supabase/functions/handle-paper-upload/index.ts", "utf8");
const a = upload.indexOf("// >>> vtu-normalize (generated, do not edit) >>>");
const b = upload.indexOf("// <<< vtu-normalize <<<");
if (a < 0 || b < 0) { fail++; console.log("FAIL embedded vtu-normalize markers missing in handle-paper-upload"); }
else {
  const embedded = upload.slice(a + "// >>> vtu-normalize (generated, do not edit) >>>".length, b).trim();
  const canonical = fs.readFileSync(src, "utf8")
    .replace(/^export /gm, "").trim();
  if (embedded !== canonical) { fail++; console.log("FAIL embedded vtu-normalize block differs from _shared/vtu-normalize.ts"); }
}
console.log(fail ? `\n${fail} FAILURES` : "ALL CHECKS PASSED");
process.exit(fail ? 1 : 0);
