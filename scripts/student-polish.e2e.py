"""Focused student-design and appearance-match UI regressions.

Only allowlisted staging reads reach the network. Appearance fixtures replace an
external read response; they do not create questions, papers, reports or accounts.
Set DASHBOARD_TEST_ORIGIN to verify the automatic AWS frontend rollout.
"""
import importlib.util
import json
from pathlib import Path
import unittest
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect


def load_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


dashboard = load_module("polish_dashboard", "public-dashboard.e2e.py")
history = load_module("polish_history", "previous-appearances.e2e.py")


class StudentPolishTest(unittest.TestCase):
    setUpClass = classmethod(dashboard.PublicDashboardTest.setUpClass.__func__)
    tearDownClass = classmethod(dashboard.PublicDashboardTest.tearDownClass.__func__)
    new_page = dashboard.PublicDashboardTest.new_page
    open_catalog = dashboard.PublicDashboardTest.open_catalog
    choose_bcs302 = history.PreviousAppearancesTest.choose_bcs302
    first_history_trigger = history.PreviousAppearancesTest.first_history_trigger
    assert_dialog_geometry = history.PreviousAppearancesTest.assert_dialog_geometry

    def assert_surface_fits(self, page, width, height):
        region = page.get_by_role("region", name="Page content", exact=True)
        region.wait_for()
        metrics = region.evaluate("""e=>{const r=e.getBoundingClientRect();return {
            left:r.left,right:r.right,bottom:r.bottom,height:e.clientHeight,
            width:e.clientWidth,contentWidth:e.scrollWidth,
            overflow:getComputedStyle(e).overflowY}}""")
        self.assertGreater(metrics["height"], 25)
        self.assertGreaterEqual(metrics["left"], -1)
        self.assertLessEqual(metrics["right"], width + 1)
        self.assertLessEqual(metrics["bottom"], height + 1)
        self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
        self.assertEqual(metrics["overflow"], "auto")
        self.assertLessEqual(page.locator("body").evaluate("e=>e.scrollWidth"), width + 1)
        return region

    def test_01_report_visitors_reuse_subscription_card_with_short_copy_and_exact_return(self):
        detail = "/insights/00000000-0000-4000-8000-000000000001?from=saved#report"
        routes = [
            ("/subscriptions", None),
            ("/insights", "Sign in to view your reports"),
            (detail, "Sign in to view this report"),
        ]
        for width, height in [(390, 844), (1440, 900), (844, 390)]:
            page, context, _ = self.new_page(width, height, width < 900)
            signatures = []
            for path, title in routes:
                page.goto(f"{dashboard.ORIGIN}{path}", wait_until="domcontentloaded")
                state = page.get_by_test_id("guest-account-state")
                state.wait_for()
                if title:
                    expect(state.get_by_role("heading", name=title, exact=True)).to_be_visible()
                self.assertEqual(state.locator("p").count(), 1)
                self.assertLessEqual(len(state.locator("p").inner_text()), 110)
                self.assertLessEqual(len(state.inner_text().split()), 45)
                card = state.locator(":scope > div")
                signatures.append(card.evaluate("e=>{const s=getComputedStyle(e);return [s.borderRadius,s.padding,s.boxShadow,s.backgroundColor]}"))
                self.assert_surface_fits(page, width, height)
                button = state.get_by_role("button", name="Sign in", exact=True)
                button.scroll_into_view_if_needed()
                expect(button).to_be_visible()
                self.assertGreaterEqual(button.bounding_box()["height"], 40)
                self.assertEqual(page.locator('a[href="/compare-question-paper"]').count(), 0)
                if path == "/insights":
                    page.screenshot(path=f"/tmp/smartscore-polish-reports-{width}.png")
            self.assertTrue(all(s == signatures[0] for s in signatures), signatures)
            current = urlsplit(page.url)
            expected_next = current.path + (f"?{current.query}" if current.query else "") + (f"#{current.fragment}" if current.fragment else "")
            # Viewing the actual sign-in form does not submit credentials or
            # begin OAuth; the strict shared network guard remains active.
            page.get_by_test_id("guest-account-state").get_by_role("button", name="Sign in", exact=True).click()
            page.wait_for_url("**/account/signin?next=*")
            self.assertEqual(parse_qs(urlsplit(page.url).query)["next"], [expected_next])
            print(json.dumps({"viewport": f"{width}x{height}", "shared_subscription_card": True, "concise_copy": True, "signin_return": expected_next}), flush=True)
            context.close()

    def test_02_rendered_history_exact_zero_and_null_show_100_approximate_and_unknown_stay_honest(self):
        for width, height in [(390, 844), (1440, 900)]:
            page, context, _ = self.new_page(width, height, width < 768)
            with page.expect_response(lambda response: response.url.endswith(dashboard.STUDENT_PATH) and response.request.method == "POST" and response.request.post_data_json.get("action") == "questions") as bank_response:
                self.choose_bcs302(page)
            bank = {row["id"]: row for row in bank_response.value.json()["data"]}
            fixtures = {"count": 0}

            def appearance_fixture(route):
                request = route.request
                if request.method != "POST" or request.post_data_json.get("action") != "appearances":
                    route.fallback()
                    return
                question = bank[request.post_data_json["questionId"]]
                canonical = question["question_text"]
                variants = [(canonical, 0), (canonical, None), ("An isolated different question.", 0.93), ("Another different question.", 0), (None, None)]
                rows = [{
                    "id": f"00000000-0000-4000-8000-{index + 100:012d}",
                    "question_number": f"{index + 1}a", "question_text": text,
                    "content": None, "similarity_score": score, "scheme_year": 2022,
                    "question_paper": {"id": "00000000-0000-4000-8000-000000000099", "year": 2024, "session": "DEC", "exam_variant": "REGULAR", "processing_status": "completed"},
                } for index, (text, score) in enumerate(variants)]
                fixtures["count"] += 1
                route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}, body=json.dumps({"data": rows}))

            context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", appearance_fixture)
            self.first_history_trigger(page).click()
            self.assert_dialog_geometry(page, width, height)
            rows = page.locator(".question-card__history-item")
            expect(rows).to_have_count(5)
            labels = rows.evaluate_all("""items=>items.map(item=>[...item.querySelectorAll('dt')].find(dt=>dt.textContent==='Match')?.nextElementSibling?.textContent??null)""")
            self.assertEqual(labels, ["100%", "100%", "93%", "0%", None])
            self.assertEqual(fixtures["count"], 1)
            page.screenshot(path=f"/tmp/smartscore-polish-match-{width}.png")
            page.get_by_role("button", name="Close previous appearances", exact=True).click()
            print(json.dumps({"viewport": f"{width}x{height}", "rendered_match_labels": labels, "isolated_external_response": True}), flush=True)
            context.close()

    def test_03_student_design_surfaces_retain_mobile_filters_scroll_and_hidden_navigation(self):
        for width, height in [(320, 640), (390, 844), (768, 1024), (1440, 900), (844, 390)]:
            page, context, _ = self.new_page(width, height, width < 900)
            self.open_catalog(page)
            self.assert_surface_fits(page, width, height)
            page.screenshot(path=f"/tmp/smartscore-polish-overview-{width}.png")
            self.choose_bcs302(page)
            self.assert_surface_fits(page, width, height)
            toggle = page.get_by_test_id("mobile-filter-toggle")
            if toggle.is_visible() and toggle.get_attribute("aria-expanded") == "false":
                self.assertLess(page.locator(".global-filter-bar").bounding_box()["height"], 150)
                toggle.click()
            cascade = page.locator(".global-filter-bar__subject-cascade")
            controls = cascade.evaluate("e=>({width:e.clientWidth,children:[...e.children].slice(0,3).map(n=>{const r=n.getBoundingClientRect();return {width:r.width,top:r.top,bottom:r.bottom}})})")
            if width < 768:
                self.assertTrue(all(child["width"] >= controls["width"] - 2 for child in controls["children"]))
                self.assertEqual(len({round(child["top"]) for child in controls["children"]}), 3)
            for path in ["/questions/predicted", "/questions/prediction-analysis", "/compare-question-paper"]:
                self.assertEqual(page.locator(f'a[href="{path}"]').count(), 0)
            if width in (390, 1440):
                page.screenshot(path=f"/tmp/smartscore-polish-questions-{width}.png")
            page.goto(f"{dashboard.ORIGIN}/search/syllabus", wait_until="domcontentloaded")
            page.get_by_label("Syllabus content", exact=True).wait_for()
            self.assert_surface_fits(page, width, height)
            print(json.dumps({"viewport": f"{width}x{height}", "student_surfaces_unclipped": True, "full_width_phone_filters": width < 768, "hidden_navigation": True}), flush=True)
            context.close()

if __name__ == "__main__":
    unittest.main(verbosity=2)
