import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const subjectPicker = fs.readFileSync(new URL("../src/components/core/SubjectPicker.jsx", import.meta.url), "utf8");
const subjectStyles = fs.readFileSync(new URL("../src/styles/core/SubjectPicker.scss", import.meta.url), "utf8");
const filterStyles = fs.readFileSync(new URL("../src/styles/core/GlobalFilterBar.scss", import.meta.url), "utf8");

test("shared and compact pickers keep Branch accessible when its visible label is removed", () => {
  assert.match(subjectPicker, /aria-label="Branch"/);
  assert.match(subjectPicker, /renderBranchField\(\{ hideLabel: true, inputClassName: "global-filter-bar__subject-input" \}\)/);
  assert.match(subjectPicker, /renderBranchField\(\{ hideLabel: true \}\)/);
  assert.match(subjectPicker, /renderBranchField\(\)\}/);
  assert.match(subjectPicker, /subject-picker__sr-only.*?>Branch<\/span>/s);
});

test("shared bar uses one minmax-safe row with the subject as the widest control", () => {
  assert.match(
    filterStyles,
    /&__subject-cascade\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 0\.95fr\)\s+minmax\(0, 0\.65fr\)\s+minmax\(0, 1\.8fr\)/,
  );
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?> \.subject-picker__branch-field[\s\S]*?grid-column:\s*1/);
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?> \.global-filter-bar__semester-field[\s\S]*?grid-column:\s*2/);
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?> \.searchable-select[\s\S]*?grid-column:\s*3/);
  assert.match(filterStyles, /\.searchable-select--committed &__subject-input[\s\S]*?text-overflow:\s*ellipsis/);
  assert.match(
    filterStyles,
    /&__subject-cascade[\s\S]*?@media \(max-width: \(\$filter-bar-breakpoint - 1px\)\)[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/,
  );
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?@media[\s\S]*?> \.subject-picker__branch-field[\s\S]*?grid-row:\s*1/);
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?@media[\s\S]*?> \.global-filter-bar__semester-field[\s\S]*?grid-row:\s*2/);
  assert.match(filterStyles, /&__subject-cascade[\s\S]*?@media[\s\S]*?> \.searchable-select[\s\S]*?grid-row:\s*3/);
  assert.match(filterStyles, /\.searchable-select__field--clearable \.searchable-select__input[\s\S]*?padding-right:\s*2\.75rem/);
  assert.match(filterStyles, /\.searchable-select__clear[\s\S]*?min-height:\s*2rem[\s\S]*?min-width:\s*2rem/);
});

test("compact picker keeps the wider row and stacks full-width controls on phones", () => {
  assert.match(subjectStyles, /\.subject-picker__compact\s*\{[\s\S]*?display:\s*grid/);
  assert.match(subjectStyles, /\.subject-picker__compact\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 0\.95fr\)\s+minmax\(0, 0\.65fr\)\s+minmax\(0, 1\.8fr\)/);
  assert.match(subjectStyles, /\.subject-picker__compact > \.subject-picker__branch-field[\s\S]*?grid-column:\s*1[\s\S]*?grid-row:\s*1/);
  assert.match(subjectStyles, /\.subject-picker__compact > \.global-filter-bar__semester-field[\s\S]*?grid-column:\s*2[\s\S]*?grid-row:\s*1/);
  assert.match(subjectStyles, /\.subject-picker__compact > \.subject-picker__subject-field[\s\S]*?grid-column:\s*3[\s\S]*?grid-row:\s*1/);
  assert.match(subjectStyles, /\.subject-picker__compact > \.subject-picker__compact-schemes[\s\S]*?grid-column:\s*1 \/ -1[\s\S]*?grid-row:\s*2/);
  assert.match(subjectStyles, /@media \(max-width: 767px\)[\s\S]*?\.subject-picker__compact\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(subjectStyles, /@media \(max-width: 767px\)[\s\S]*?\.subject-picker__compact > \.subject-picker__branch-field[\s\S]*?grid-row:\s*1[\s\S]*?width:\s*100%/);
  assert.match(subjectStyles, /@media \(max-width: 767px\)[\s\S]*?\.subject-picker__compact > \.global-filter-bar__semester-field[\s\S]*?grid-row:\s*2[\s\S]*?width:\s*100%/);
  assert.match(subjectStyles, /@media \(max-width: 767px\)[\s\S]*?\.subject-picker__compact > \.subject-picker__subject-field[\s\S]*?grid-row:\s*3[\s\S]*?width:\s*100%/);
  assert.match(subjectStyles, /\.searchable-select--committed \.searchable-select__input[\s\S]*?text-overflow:\s*ellipsis/);
  assert.match(subjectStyles, /\.searchable-select__clear[\s\S]*?min-height:\s*2rem[\s\S]*?min-width:\s*2rem/);
});

test("branch and shared inputs retain usable touch sizing and preserve full menu ownership", () => {
  assert.match(subjectStyles, /\.subject-picker__branch-field[\s\S]*?min-height:\s*2\.75rem/);
  assert.match(subjectStyles, /\.subject-picker__branch-field[\s\S]*?\bselect\s*\{[\s\S]*?text-overflow:\s*ellipsis/);
  assert.match(filterStyles, /&__subject-input[\s\S]*?min-height:\s*2\.75rem/);
  assert.doesNotMatch(filterStyles, /&__subject-cascade\s*\{[^}]*overflow:\s*hidden/);
});

test("secondary mobile filters also occupy one full-width column", () => {
  assert.match(filterStyles, /&__filters\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(filterStyles, /&__filter-item\s*\{[\s\S]*?width:\s*100%/);
  assert.match(filterStyles, /&__filters\s*\{[\s\S]*?@media \(min-width: \$filter-bar-breakpoint\)[\s\S]*?display:\s*flex/);
});
