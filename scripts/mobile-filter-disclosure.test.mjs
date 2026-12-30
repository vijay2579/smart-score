import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const bar = read("../src/components/core/GlobalFilterBar.jsx");
const component = read("../src/components/core/ResponsiveFilterDisclosure.jsx");
const styles = read("../src/styles/core/ResponsiveFilterDisclosure.scss");
const barStyles = read("../src/styles/core/GlobalFilterBar.scss");

test("all shared-bar views reuse one accessible disclosure rather than a Top Questions-only copy", () => {
  assert.match(bar, /import ResponsiveFilterDisclosure/);
  assert.equal((bar.match(/<ResponsiveFilterDisclosure\b/g) ?? []).length, 1);
  assert.doesNotMatch(bar, /isTopQuestionsPage|mobileFiltersOpen|mobileFilterPanelId/);
  assert.match(component, /data-testid="mobile-filter-toggle"/);
  assert.match(component, /data-testid="mobile-filter-panel"/);
  assert.match(component, /aria-expanded=\{panelVisible\}/);
  assert.match(component, /aria-controls=\{panelId\}/);
  assert.match(component, /hidden=\{!panelVisible\}/);
  assert.match(component, /inert=\{!panelVisible \? true : undefined\}/);
});

test("missing archive sessions stay discoverable and hidden pickers cannot request automatic focus", () => {
  assert.match(bar, /requiredSelectionComplete = Boolean\(subject\) && \(!isPaperArchivePage \|\| Boolean\(paper\) \|\| isLocked\)/);
  assert.match(bar, /focusRequest=\{panelVisible \? sessionFocusRequest : 0\}/);
  assert.match(bar, /formatPaperLabel\(paper\)/);
  assert.match(bar, /Choose an exam session/);
  assert.match(bar, /Back to paper/);
  assert.match(bar, /showFilterCount=\{showFilters && !isPredictionCompactBar\}/);
});

test("presentation defaults are scoped to route and required selection without mutating academic state", () => {
  assert.match(bar, /disclosureSelectionKey = `\$\{pathname\}:\$\{subject\?\.id/);
  assert.match(component, /disclosure\.key === selectionKey/);
  assert.match(component, /expanded = override \?\? !selectionComplete/);
  assert.match(component, /panelVisible = !isMobile \|\| expanded/);
  assert.doesNotMatch(component, /clearAll|setPaper|setSelected|localStorage/);
  assert.match(bar, /const showFilters =\s+selectionReady && Boolean\(subject\)/);
  assert.match(bar, /<SubjectPicker bar className="w-full" \/>/);
  assert.match(bar, /onClick=\{clearAll\}/);
});

test("toggle preserves mounted controls and closing restores keyboard focus", () => {
  assert.match(component, /typeof children === "function" \? children\(\{ panelVisible, expanded, isMobile \}\) : children/);
  assert.match(component, /toggleRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(component, /setExpanded\(false\)/);
  assert.match(component, /subscribeToViewport/);
  assert.match(component, /removeEventListener\("change", callback\)/);
});

test("only phones collapse; short screens retain the proven bounded control scroller", () => {
  assert.match(component, /max-width: 767px/);
  assert.match(styles, /&__summary,\s+&__return\s*\{\s*display: none/);
  assert.match(styles, /@media \(max-width: 767px\)/);
  assert.match(styles, /max-height: min\(52dvh, 30rem, max\(6rem, calc\(100dvh - 16rem\)\)\)/);
  assert.match(styles, /overflow-y: auto/);
  assert.match(styles, /min-height: 2\.75rem/);
  assert.doesNotMatch(barStyles, /Top Questions is the only|global-filter-bar--mobile-disclosure/);
});
