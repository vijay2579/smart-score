"""Focused CGPA and compact-filter UI regressions, with staging reads only.

Run against managed Preview, or set DASHBOARD_TEST_ORIGIN to the actual site.
The inherited strict guard blocks accounts, uploads, Auth, processing and writes.
"""
import importlib.util
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import expect


def load_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


dashboard = load_module("cgpa_dashboard", "public-dashboard.e2e.py")
history = load_module("cgpa_history", "previous-appearances.e2e.py")


class CgpaMobileTest(unittest.TestCase):
    setUpClass = classmethod(dashboard.PublicDashboardTest.setUpClass.__func__)
    tearDownClass = classmethod(dashboard.PublicDashboardTest.tearDownClass.__func__)
    new_page = dashboard.PublicDashboardTest.new_page
    open_catalog = dashboard.PublicDashboardTest.open_catalog
    choose_bcs302 = history.PreviousAppearancesTest.choose_bcs302

    def assert_surface(self, page, width, height):
        region = page.get_by_role("region", name="Page content", exact=True)
        region.wait_for()
        metrics = region.evaluate("""e=>{const r=e.getBoundingClientRect();return {
            width:e.clientWidth,contentWidth:e.scrollWidth,height:e.clientHeight,
            right:r.right,bottom:r.bottom,overflow:getComputedStyle(e).overflowY}}""")
        self.assertGreater(metrics["height"], 35)
        self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
        self.assertLessEqual(metrics["right"], width + 1)
        self.assertLessEqual(metrics["bottom"], height + 1)
        self.assertEqual(metrics["overflow"], "auto")
        self.assertLessEqual(page.locator("body").evaluate("e=>e.scrollWidth"), width + 1)
        return region

    def test_01_compact_filters_preserve_selection_and_full_width_expansion(self):
        for width, height in [(320, 640), (390, 844), (640, 360), (768, 1024), (1440, 900), (844, 390)]:
            page, context, _ = self.new_page(width, height, width < 900)
            self.choose_bcs302(page)
            region = self.assert_surface(page, width, height)
            toggle = page.get_by_test_id("mobile-filter-toggle")
            bar = page.locator(".global-filter-bar")
            mobile_disclosure = toggle.is_visible()
            if mobile_disclosure:
                expect(toggle).to_have_attribute("aria-expanded", "false")
                self.assertLess(bar.bounding_box()["height"], 150)
                expect(page.locator('select[aria-label="Branch"]')).not_to_be_visible()
                self.assertGreater(region.bounding_box()["height"], height * 0.45)
                page.screenshot(path=f"/tmp/smartscore-compact-filters-{width}.png")
                toggle.focus()
                page.keyboard.press("Enter")
                expect(toggle).to_have_attribute("aria-expanded", "true")
                self.assert_surface(page, width, height)
                panel = page.get_by_test_id("mobile-filter-panel")
                back = panel.get_by_role("button", name="Back to questions", exact=True)
                back.scroll_into_view_if_needed()
                expect(back).to_be_visible()
                self.assertLessEqual(back.bounding_box()["y"] + back.bounding_box()["height"], height + 1)
                back.click()
                expect(toggle).to_be_focused()
                toggle.click()
            expect(page.locator('select[aria-label="Branch"]')).to_be_visible()
            subject = page.locator(".global-filter-bar__subject-cascade > .searchable-select:last-child input")
            before = subject.input_value()
            self.assertTrue(before.strip())
            cascade = page.locator(".global-filter-bar__subject-cascade")
            geometry = cascade.evaluate("""e=>({width:e.clientWidth,fields:[...e.children].slice(0,3).map(n=>{
                const r=n.getBoundingClientRect();return {width:r.width,top:r.top};})})""")
            if width < 768:
                self.assertEqual(len({round(field["top"]) for field in geometry["fields"]}), 3)
                self.assertTrue(all(field["width"] >= geometry["width"] - 2 for field in geometry["fields"]))
            if mobile_disclosure:
                toggle.click()
                expect(toggle).to_have_attribute("aria-expanded", "false")
                toggle.click()
                self.assertEqual(subject.input_value(), before)
                toggle.click()
            else:
                expect(page.locator(".global-filter-bar__filters")).to_be_visible()
            self.assert_surface(page, width, height)
            print(json.dumps({"viewport": f"{width}x{height}", "compact": mobile_disclosure,
                              "subject_retained": before, "expanded_fields_fit": True}), flush=True)
            context.close()

    def test_02_calculator_live_weighting_validation_rows_and_reset(self):
        page, context, _ = self.new_page(390, 844, True)
        page.goto(f"{dashboard.ORIGIN}/cgpa-calculator/", wait_until="domcontentloaded")
        heading = page.get_by_role("heading", level=1)
        heading.wait_for()
        self.assertIn("cgpa", heading.inner_text().lower())
        self.assertEqual(urlsplit(page.url).path.rstrip("/"), "/cgpa-calculator")
        self.assertEqual(page.locator(".global-filter-bar").count(), 0)
        rows = page.get_by_test_id("cgpa-semester-row")
        result = page.get_by_test_id("cgpa-result")
        expect(rows).to_have_count(2)
        self.assertNotRegex(result.inner_text(), r"\d+\.\d{2}")
        first = rows.nth(0).locator("input")
        second = rows.nth(1).locator("input")
        first.nth(0).fill("8")
        first.nth(1).fill("20")
        second.nth(0).fill("9")
        self.assertNotIn("8.00", result.inner_text(), "partial rows must block a misleading result")
        second.nth(1).fill("24")
        expect(result).to_have_text("8.55")
        second.nth(0).fill("11")
        self.assertNotIn("8.55", result.inner_text())
        self.assertGreater(page.locator('[aria-invalid="true"]').count(), 0)
        second.nth(0).fill("0")
        expect(result).to_have_text("3.64")
        second.nth(0).fill("9")
        page.get_by_role("button", name="Add semester", exact=False).click()
        expect(rows).to_have_count(3)
        expect(result).to_have_text("8.55")
        rows.nth(2).get_by_role("button", name="Remove", exact=False).click()
        expect(rows).to_have_count(2)
        expect(result).to_have_text("8.55")
        self.assert_surface(page, 390, 844)
        result.scroll_into_view_if_needed()
        page.screenshot(path="/tmp/smartscore-cgpa-result-390.png")
        add = page.get_by_role("button", name="Add semester", exact=False)
        for _ in range(6):
            add.click()
        expect(rows).to_have_count(8)
        expect(add).to_be_disabled()
        expect(result).to_have_text("8.55")
        page.get_by_role("button", name="Reset", exact=False).click()
        expect(rows).to_have_count(2)
        self.assertTrue(all(not value for value in rows.locator("input").evaluate_all("nodes=>nodes.map(e=>e.value)")))
        self.assertNotRegex(result.inner_text(), r"\d+\.\d{2}")
        print(json.dumps({"weighted_cgpa": "8.55", "zero_sgpa_valid": "3.64", "partial_invalid_blocked": True,
                          "add_remove_reset": True, "local_guest_calculator": True}), flush=True)
        context.close()

    def test_03_calculator_responsive_navigation_and_reachable_full_form(self):
        for width, height in [(320, 640), (390, 844), (768, 1024), (1440, 900), (844, 390)]:
            page, context, _ = self.new_page(width, height, width < 900)
            page.goto(f"{dashboard.ORIGIN}/cgpa-calculator", wait_until="domcontentloaded")
            page.get_by_test_id("cgpa-semester-row").first.wait_for()
            self.assert_surface(page, width, height)
            for control in page.get_by_test_id("cgpa-semester-row").locator("input").all():
                box = control.bounding_box()
                self.assertGreaterEqual(box["height"], 43)
                self.assertGreaterEqual(box["x"], -1)
                self.assertLessEqual(box["x"] + box["width"], width + 1)
            page.screenshot(path=f"/tmp/smartscore-cgpa-{width}.png")
            if width in (390, 1440):
                menu = page.get_by_role("button", name="Toggle sidebar", exact=True)
                if menu.is_visible():
                    menu.click()
                link = page.locator('a[href="/cgpa-calculator"]:visible')
                expect(link).to_be_visible()
                expect(link).to_have_attribute("aria-current", "page")
                link.click()
                page.get_by_test_id("cgpa-semester-row").first.wait_for()
            source = page.locator('a[href*="vtu.ac.in"]')
            self.assertIn("vtu.ac.in", source.get_attribute("href"))
            source.scroll_into_view_if_needed()
            expect(source).to_be_visible()
            self.assertLessEqual(source.bounding_box()["y"] + source.bounding_box()["height"], height + 1)
            print(json.dumps({"viewport": f"{width}x{height}", "calculator_unclipped": True,
                              "source_reachable": True, "sidebar_checked": width in (390, 1440)}), flush=True)
            context.close()

    def test_04_active_facet_count_survives_collapse_and_clear_keeps_subject(self):
        page, context, _ = self.new_page(390, 844, True)
        self.choose_bcs302(page)
        toggle = page.get_by_test_id("mobile-filter-toggle")
        toggle.click()
        subject = page.locator(".global-filter-bar__subject-cascade > .searchable-select:last-child input")
        before = subject.input_value()
        marks = page.get_by_role("button", name="Marks", exact=True)
        expect(marks).to_be_enabled()
        marks.click()
        option = page.locator(".filter-dropdown__option").first
        option.click()
        expect(page.locator(".global-filter-bar__mobile-summary-count")).to_have_text("1 active filter")
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded", "false")
        expect(page.locator(".global-filter-bar__mobile-summary-count")).to_have_text("1 active filter")
        self.assertEqual(page.locator(".filter-dropdown").count(), 0)
        toggle.click()
        self.assertEqual(subject.input_value(), before)
        page.get_by_role("button", name="Clear all", exact=True).click()
        expect(page.locator(".global-filter-bar__mobile-summary-count")).to_have_text("No facet filters")
        self.assertEqual(subject.input_value(), before)
        page.get_by_role("button", name="Back to questions", exact=True).click()
        expect(toggle).to_be_focused()
        print(json.dumps({"active_filter_count": True, "collapsed_selection_preserved": True,
                          "clear_keeps_subject": True, "collapse_returns_focus": True}), flush=True)
        context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
