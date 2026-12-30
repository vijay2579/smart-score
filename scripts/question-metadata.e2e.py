"""Responsive question metadata overlap regression.

The report-card path uses the real read-only staging BCS302 question list and
opens the real PreviousAppearances portal. The question-bank shape is covered
by an isolated DOM-only QuestionCard fixture because the current paper archive
intentionally renders QuestionCard in ``paperStyle`` mode, which does not show
history metadata. No login, report generation, writes, storage downloads, or
private requests are performed.

Run with the managed Vite server already listening on port 3000, or set
DASHBOARD_TEST_ORIGIN to a served Preview origin.
"""
import importlib.util
import json
from pathlib import Path
import unittest

from playwright.sync_api import expect



def load_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


dashboard = load_module("public_dashboard_e2e", "public-dashboard.e2e.py")
appearances = load_module("previous_appearances_e2e", "previous-appearances.e2e.py")


class QuestionMetadataTest(dashboard.PublicDashboardTest):
    def choose_bcs302(self, page):
        appearances.PreviousAppearancesTest.choose_bcs302(self, page)

    def assert_no_metadata_overlap(self, page, trigger):
        metrics = trigger.evaluate(
            """e => {
                const root = e.closest('.question-card, .qs-report__matched-item');
                const parent = e.closest('.question-card__meta, .qs-report__matched-meta');
                const rect = node => {
                    const r = node.getBoundingClientRect();
                    return {left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height};
                };
                const intersects = (a, b) =>
                    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
                const triggerRect = rect(e);
                const label = e.querySelector('.previous-appearances__history-label');
                const labelRect = label ? rect(label) : null;
                const protectedSelector = [
                    '.question-card__rank',
                    '.question-card__chip:not(.question-card__chip--history)',
                    '.qs-report__matched-rank',
                    '.qs-report__meta-tile:not(.qs-report__meta-tile--history)',
                    '.question-card__bookmark',
                    '.qs-report__save-star'
                ].join(',');
                const protectedBoxes = root ? [...root.querySelectorAll(protectedSelector)]
                    .filter(node => node !== e && !e.contains(node))
                    .map(node => ({className: node.className, rect: rect(node)}))
                    .filter(item => item.rect.width > 0 && item.rect.height > 0) : [];
                return {
                    trigger: triggerRect,
                    label: labelRect,
                    parent: parent ? rect(parent) : null,
                    protected: protectedBoxes,
                    overlaps: protectedBoxes.filter(item => intersects(triggerRect, item.rect))
                        .map(item => item.className),
                    labelOverlaps: labelRect ? protectedBoxes.filter(item => intersects(labelRect, item.rect))
                        .map(item => item.className) : ['missing-label'],
                };
            }"""
        )
        self.assertIsNotNone(metrics["label"], "History label must remain a measurable text box")
        self.assertGreater(metrics["trigger"]["width"], 0)
        self.assertGreater(metrics["trigger"]["height"], 0)
        self.assertGreater(metrics["label"]["width"], 0)
        self.assertGreater(metrics["label"]["height"], 0)
        self.assertGreaterEqual(metrics["label"]["left"], metrics["trigger"]["left"] - 1)
        self.assertLessEqual(metrics["label"]["right"], metrics["trigger"]["right"] + 1)
        self.assertGreaterEqual(metrics["label"]["top"], metrics["trigger"]["top"] - 1)
        self.assertLessEqual(metrics["label"]["bottom"], metrics["trigger"]["bottom"] + 1)
        self.assertEqual(metrics["overlaps"], [], f"History trigger overlaps metadata: {metrics}")
        self.assertEqual(metrics["labelOverlaps"], [], f"History label overlaps metadata: {metrics}")
        if metrics["parent"]:
            self.assertGreaterEqual(metrics["trigger"]["left"], metrics["parent"]["left"] - 1)
            self.assertLessEqual(metrics["trigger"]["right"], metrics["parent"]["right"] + 1)

    def assert_body_fits(self, page, width):
        body_width = page.locator("body").evaluate("e => e.scrollWidth")
        self.assertLessEqual(body_width, width + 1, f"Horizontal overflow at {width}px: {body_width}")

    def assert_real_report_card(self, page, width, height):
        trigger = page.get_by_role("button", name="Show previous appearances", exact=True).first
        self.assertGreater(trigger.count(), 0, "Expected a real report-card history trigger")
        self.assert_no_metadata_overlap(page, trigger)
        self.assert_body_fits(page, width)

        controls = page.locator(".previous-appearances__chips--history").first
        controls_box = controls.bounding_box()
        self.assertIsNotNone(controls_box)
        self.assertLessEqual(controls_box["x"] + controls_box["width"], width + 1)

        trigger.click()
        dialog = page.get_by_role("dialog", name="Previous appearances", exact=True)
        dialog.wait_for()
        geometry = dialog.evaluate(
            """e => { const r=e.getBoundingClientRect(); return {
                left:r.left, right:r.right, top:r.top, bottom:r.bottom,
                width:r.width, height:r.height, clientWidth:e.clientWidth,
                scrollWidth:e.scrollWidth, clientHeight:e.clientHeight,
                bodyWidth: document.body.scrollWidth
            }}"""
        )
        self.assertGreaterEqual(geometry["left"], -1)
        self.assertLessEqual(geometry["right"], width + 1)
        self.assertGreaterEqual(geometry["top"], -1)
        self.assertLessEqual(geometry["bottom"], height + 1)
        self.assertLessEqual(geometry["scrollWidth"], geometry["clientWidth"] + 1)
        self.assertLessEqual(geometry["bodyWidth"], width + 1)
        if width <= 500:
            self.assertGreaterEqual(geometry["width"], width - 24)

        page.get_by_role("button", name="Close previous appearances", exact=True).click()
        page.wait_for_function("document.querySelector('[role=dialog]') === null")
        expect(trigger).to_have_attribute("aria-expanded", "false")

    def mount_question_card_fixture(self, page):
        page.evaluate(
            """() => {
                document.querySelector('[data-testid="question-metadata-fixture"]')?.remove();
                const fixture = document.createElement('article');
                fixture.dataset.testid = 'question-metadata-fixture';
                fixture.className = 'question-card';
                fixture.innerHTML = `
                  <div class="question-card__row">
                    <span class="question-card__rank">12</span>
                    <div class="question-card__main">
                      <p class="question-card__text">A long question-bank fixture used to verify responsive metadata wrapping.</p>
                      <div class="question-card__meta">
                        <span class="question-card__chip">10 Marks</span>
                        <span class="question-card__chip">Appeared 12×</span>
                        <span class="previous-appearances__chips previous-appearances__chips--history">
                          <button type="button" class="question-card__chip question-card__chip--interactive question-card__chip--history previous-appearances__trigger" aria-label="Show previous appearances">
                            <span class="previous-appearances__history-icon" aria-hidden="true">↻</span>
                            <span class="previous-appearances__history-label">Previous appearances</span>
                            <span aria-hidden="true">⌄</span>
                          </button>
                        </span>
                      </div>
                    </div>
                    <button type="button" class="question-card__bookmark" aria-label="Bookmark fixture question">☆</button>
                  </div>`;
                document.body.appendChild(fixture);
            }"""
        )
        return page.locator('[data-testid="question-metadata-fixture"] .previous-appearances__trigger')

    def open_real_question_bank(self, page):
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_selector(".qs-report__matched-item")

    def test_question_bank_and_report_card_metadata_geometry(self):
        viewports = [
            (320, 640, True, 1.0),
            (390, 844, True, 1.25),
            (412, 844, True, 1.0),
            (768, 1024, False, 1.0),
            (1440, 900, False, 1.0),
            (844, 390, True, 1.0),
        ]
        for width, height, touch, scale in viewports:
            with self.subTest(viewport=f"{width}x{height}@{scale:g}"):
                page, context, _ = self.new_page(width, height, touch)

                # Real question-bank route/card context.
                self.open_real_question_bank(page)
                if scale != 1:
                    page.evaluate("scale => { document.documentElement.style.fontSize = `${scale * 100}%`; }", scale)
                real_trigger = page.get_by_role("button", name="Show previous appearances", exact=True).first
                self.assertGreater(real_trigger.count(), 0, "Question-bank route should expose history metadata")
                self.assert_no_metadata_overlap(page, real_trigger)
                self.assert_body_fits(page, width)

                # The visible report-card list is the shared production history surface.
                self.assert_real_report_card(page, width, height)

                # QuestionCard's normal metadata shape is not mounted by the current
                # paper archive (it intentionally uses paperStyle), so validate the
                # shipped QuestionCard classes in an isolated DOM-only fixture.
                fixture_trigger = self.mount_question_card_fixture(page)
                self.assert_no_metadata_overlap(page, fixture_trigger)
                self.assert_body_fits(page, width)
                print(json.dumps({
                    "viewport": f"{width}x{height}",
                    "font_scale": scale,
                    "question_bank": True,
                    "report_card": True,
                    "question_card_fixture": True,
                    "history_label_box_checked": True,
                    "protected_metadata_non_overlapping": True,
                    "portal_in_viewport": True,
                }), flush=True)
                context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
