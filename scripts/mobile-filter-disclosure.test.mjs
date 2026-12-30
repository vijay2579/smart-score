import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const component = fs.readFileSync(
  new URL("../src/components/core/GlobalFilterBar.jsx", import.meta.url),
  "utf8",
);
const styles = fs.readFileSync(
  new URL("../src/styles/core/GlobalFilterBar.scss", import.meta.url),
  "utf8",
);

test("Top Questions exposes a stable, accessible mobile filter disclosure", () => {
  assert.match(component, /const isTopQuestionsPage = pathname === ROUTES\.mostAppeared/);
  assert.match(component, /data-testid="mobile-filter-toggle"/);
  assert.match(component, /data-testid=\{isTopQuestionsPage \? "mobile-filter-panel" : undefined\}/);
  assert.match(component, /aria-expanded=\{compactMobileFiltersOpen\}/);
  assert.match(component, /aria-controls=\{mobileFilterPanelId\}/);
  assert.match(component, /const activeFilterCount = allChips\.length/);
  assert.match(component, /const subjectSummary = subjectName/);
  assert.match(component, /const compactMobileFiltersOpen = mobileFiltersOpen \?\? !subject/);
  assert.match(component, /Back to questions/);
});

test("the disclosure does not alter filter state or query scope", () => {
  assert.match(component, /const showFilters =\s+selectionReady && Boolean\(subject\)/);
  assert.match(component, /<SubjectPicker bar className="w-full" \/>/);
  assert.match(component, /<MultiSelectFilter\s+label="Marks"/);
  assert.match(component, /onClick=\{clearAll\}/);
  assert.match(component, /isTopQuestionsPage \? " global-filter-bar--mobile-disclosure"/);
  assert.doesNotMatch(component, /setSelectedMarks\(\[\]\)/);
});

test("mobile disclosure is phone-only at the existing 768px breakpoint and bounded for short screens", () => {
  assert.match(styles, /\$filter-bar-breakpoint:\s*768px/);
  assert.match(styles, /&__mobile-summary\s*\{\s*display:\s*none;/);
  assert.match(
    styles,
    /@media \(max-width: \(\$filter-bar-breakpoint - 1px\)\)[\s\S]*?\.global-filter-bar--mobile-disclosure[\s\S]*?\.global-filter-bar__mobile-summary[\s\S]*?display:\s*flex;/,
  );
  assert.match(
    styles,
    /\.global-filter-bar--mobile-disclosure[\s\S]*?\.global-filter-bar__disclosure\s*\{[\s\S]*?max-height:\s*min\(52vh, 30rem\);[\s\S]*?overflow-y:\s*auto;/,
  );
  assert.match(
    styles,
    /&\.global-filter-bar--filters-collapsed \.global-filter-bar__disclosure\s*\{\s*display:\s*none;/,
  );
  assert.match(styles, /\.global-filter-bar__collapse-action[\s\S]*?min-height:\s*2\.75rem/);
  assert.match(styles, /max-height:\s*min\(52dvh, 30rem, max\(6rem, calc\(100dvh - 16rem\)\)\)/);
});
