"""Shared mobile filter and quiet CGPA validation regressions.

Uses the existing read-only staging guard. No Auth, writes, processing, PDFs,
credits, saved reports or real-account fixtures are allowed.
"""
import importlib.util
import json
from pathlib import Path
import unittest
from playwright.sync_api import expect


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load("refinement_base", "cgpa-mobile.e2e.py")
dashboard = base.dashboard


class SharedFiltersRefinementTest(unittest.TestCase):
    setUpClass = classmethod(dashboard.PublicDashboardTest.setUpClass.__func__)
    tearDownClass = classmethod(dashboard.PublicDashboardTest.tearDownClass.__func__)
    new_page = dashboard.PublicDashboardTest.new_page
    open_catalog = dashboard.PublicDashboardTest.open_catalog
    choose_bcs302 = base.history.PreviousAppearancesTest.choose_bcs302
    assert_surface = base.CgpaMobileTest.assert_surface

    def navigate_sidebar(self, page, path):
        menu = page.get_by_role("button", name="Toggle sidebar", exact=True)
        if menu.is_visible():
            menu.click()
        page.locator(f'a[href="{path}"]:visible').click()
        expect(page.locator(".global-filter-bar")).to_have_attribute("data-selection-ready", "true")

    def test_01_shared_disclosure_on_every_existing_filter_route(self):
        routes = [
            "/questions/most-appeared", "/questions/most-asked-topics",
            "/questions/most-asked-keywords", "/bookmarks", "/search/syllabus",
            "/questions/predicted", "/questions/prediction-analysis",
        ]
        for width, height in [(390, 844), (1440, 900)]:
            page, context, _ = self.new_page(width, height, width < 768)
            self.choose_bcs302(page)
            for path in routes:
                page.goto(dashboard.ORIGIN + path + "/", wait_until="domcontentloaded")
                bar = page.locator(".global-filter-bar")
                expect(bar).to_have_attribute("data-selection-ready", "true")
                expect(page.locator(".responsive-filter-disclosure__title")).to_have_text("Digital Design & Computer Organization")
                toggle = page.get_by_test_id("mobile-filter-toggle")
                panel = page.get_by_test_id("mobile-filter-panel")
                self.assertEqual(page.locator(".responsive-filter-disclosure").count(), 1)
                if width < 768:
                    expect(toggle).to_have_attribute("aria-expanded", "false")
                    expect(panel).not_to_be_visible()
                    self.assertLess(bar.bounding_box()["height"], 160)
                    toggle.click()
                    expect(panel).to_be_visible()
                    expect(page.locator('select[aria-label="Branch"]')).to_be_visible()
                    back = panel.get_by_role("button", name="Back to", exact=False)
                    back.scroll_into_view_if_needed()
                    back.click()
                    expect(toggle).to_be_focused()
                    expect(panel).not_to_be_visible()
                else:
                    expect(toggle).not_to_be_visible()
                    expect(panel).to_be_visible()
                    expect(page.locator('select[aria-label="Branch"]')).to_be_visible()
                self.assert_surface(page, width, height)
                print(json.dumps({"path": path, "viewport": width, "shared_disclosure": True}), flush=True)
            context.close()

    def test_02_archive_required_session_summary_and_real_navigation(self):
        page, context, _ = self.new_page(390, 844, True)
        self.choose_bcs302(page)
        self.navigate_sidebar(page, "/questions/browse-paper")
        toggle = page.get_by_test_id("mobile-filter-toggle")
        panel = page.get_by_test_id("mobile-filter-panel")
        expect(toggle).to_have_attribute("aria-expanded", "true")
        session = page.locator(".global-filter-bar__paper-slot input")
        session.scroll_into_view_if_needed()
        expect(session).to_be_enabled()
        session.fill("2026")
        page.locator(".searchable-select__option:visible").first.click()
        expect(toggle).to_have_attribute("aria-expanded", "false")
        expect(page.locator(".responsive-filter-disclosure__detail")).to_contain_text("2026")
        expect(page.get_by_role("heading", name="Digital Design & Computer Organization", exact=True)).to_be_visible()
        detail = page.locator(".responsive-filter-disclosure__detail").inner_text()
        self.assertEqual(page.locator(".searchable-select__menu:visible").count(), 0)
        self.navigate_sidebar(page, "/questions/most-asked-topics")
        expect(toggle).to_have_attribute("aria-expanded", "false")
        self.navigate_sidebar(page, "/questions/browse-paper")
        expect(toggle).to_have_attribute("aria-expanded", "false")
        expect(page.locator(".responsive-filter-disclosure__detail")).to_have_text(detail)
        expect(panel).not_to_be_visible()
        page.set_viewport_size({"width": 1440, "height": 900})
        expect(panel).to_be_visible()
        expect(session).to_be_visible()
        page.set_viewport_size({"width": 390, "height": 844})
        expect(panel).not_to_be_visible()
        self.assert_surface(page, 390, 844)
        page.screenshot(path="/tmp/smartscore-shared-archive-390.png")
        print(json.dumps({"archive_missing_session_open": True, "selected_session_summary": detail,
                          "session_retained_across_navigation": True, "desktop_resize_exposes_controls": True}), flush=True)
        context.close()

    def test_03_screenshot_case_has_one_field_error_and_stable_remove_action(self):
        for width, height in [(320, 640), (390, 844), (1440, 900)]:
            page, context, _ = self.new_page(width, height, width < 768)
            page.goto(dashboard.ORIGIN + "/cgpa-calculator/", wait_until="domcontentloaded")
            rows = page.get_by_test_id("cgpa-semester-row")
            expect(rows).to_have_count(2)
            for row, sgpa, credits in [(rows.nth(0), "8.2", "24"), (rows.nth(1), "7.6", "22")]:
                inputs = row.locator("input")
                inputs.nth(0).fill(sgpa)
                inputs.nth(1).fill(credits)
            page.get_by_role("button", name="Add semester", exact=False).click()
            third = rows.nth(2)
            third.locator("input").nth(1).fill("26")
            expect(page.get_by_test_id("cgpa-result")).to_have_text("—")
            expect(third.locator(".cgpa-page__field-error")).to_have_count(0)
            remove = third.get_by_role("button", name="Remove semester 3", exact=True)
            relative_y = remove.evaluate("e=>e.getBoundingClientRect().top-e.closest('[data-cgpa-row]').getBoundingClientRect().top")
            page.get_by_role("button", name="Try example", exact=True).focus()
            error = third.locator(".cgpa-page__field-error")
            expect(error).to_have_count(1)
            expect(error).to_have_text("Enter SGPA.")
            sgpa = third.locator("input").nth(0)
            self.assertIn(error.get_attribute("id"), sgpa.get_attribute("aria-describedby"))
            self.assertEqual(page.locator(".cgpa-page__row-error, .cgpa-page__semester-row--invalid").count(), 0)
            self.assertEqual(page.locator('[role="alert"]').count(), 0)
            self.assertEqual(page.get_by_test_id("cgpa-empty-state").count(), 1)
            self.assertAlmostEqual(relative_y, remove.evaluate("e=>e.getBoundingClientRect().top-e.closest('[data-cgpa-row]').getBoundingClientRect().top"), delta=1)
            third.scroll_into_view_if_needed()
            self.assert_surface(page, width, height)
            page.screenshot(path=f"/tmp/smartscore-cgpa-clean-error-{width}.png")
            sgpa.fill("8.8")
            expect(error).to_have_count(0)
            self.assertNotEqual(page.get_by_test_id("cgpa-result").inner_text(), "—")
            sgpa.fill("11")
            expect(sgpa).to_have_attribute("aria-invalid", "true")
            expect(error).to_have_count(1)
            expect(page.get_by_test_id("cgpa-result")).to_have_text("—")
            remove.click()
            expect(rows).to_have_count(2)
            expect(page.locator(".cgpa-page__field-error")).to_have_count(0)
            page.get_by_role("button", name="Reset", exact=True).click()
            expect(rows).to_have_count(2)
            expect(page.locator('[aria-invalid="true"]')).to_have_count(0)
            print(json.dumps({"viewport": width, "one_concise_field_error": True,
                              "no_typing_scold": True, "remove_position_stable": True,
                              "correction_remove_reset_clear_errors": True}), flush=True)
            context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
