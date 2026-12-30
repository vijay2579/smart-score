"""Student-page scroll/access regression; reuses strict read-only browser guards.

Run with the existing managed server or set DASHBOARD_TEST_ORIGIN for a served
build. No login, private records, processing, generation, or downloads are used.
The footer fixture is isolated DOM-only content, not an authenticated account.
"""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)


class StudentPageScrollTest(dashboard.PublicDashboardTest):
    def choose_bcs302(self, page):
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_selector(".qs-report__matched-item")

    def test_08_previous_paper_scroll_reaches_last_real_question_and_footer(self):
        for width, height, touch in [(1440, 900, False), (768, 1024, False), (390, 844, True), (320, 640, True), (844, 390, True)]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = self.new_page(width, height, touch)
                self.choose_bcs302(page)
                with page.expect_response(lambda r: r.url.endswith(dashboard.STUDENT_PATH) and r.request.method == "POST" and r.request.post_data_json.get("action") == "predictionStats") as response:
                    page.goto(f"{dashboard.ORIGIN}/questions/prediction-analysis", wait_until="domcontentloaded")
                data = response.value.json()["data"]
                questions = (data.get("ranked_prior_questions") or data.get("predicted_questions") or [])[:40]
                self.assertGreater(len(questions), 0)
                page.get_by_test_id("public-prediction-questions").wait_for()
                page.wait_for_selector(".qs-report__matched-item")
                scroller = page.get_by_role("region", name="Page content", exact=True)
                metrics = scroller.evaluate("e=>({overflow:getComputedStyle(e).overflowY,height:e.clientHeight,content:e.scrollHeight,width:e.clientWidth,contentWidth:e.scrollWidth})")
                self.assertEqual(metrics["overflow"], "auto")
                self.assertGreater(metrics["content"], metrics["height"] + 100)
                self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
                bounds = scroller.bounding_box()
                page.mouse.move(bounds["x"] + bounds["width"] * .7, bounds["y"] + bounds["height"] * .55)
                page.mouse.wheel(0, 650)
                page.wait_for_function("document.querySelector('.app-layout__scroll').scrollTop > 20")
                scroller.focus()
                page.keyboard.press("Home")
                page.wait_for_function("document.querySelector('.app-layout__scroll').scrollTop === 0")
                if touch:
                    session = context.new_cdp_session(page)
                    x = int(bounds["x"] + bounds["width"] * .6)
                    start_y = int(bounds["y"] + bounds["height"] * .82)
                    end_y = int(bounds["y"] + bounds["height"] * .2)
                    session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": start_y}]})
                    for step in range(1, 9):
                        y = start_y + (end_y - start_y) * step / 8
                        session.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
                        page.wait_for_timeout(35)
                    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                    page.wait_for_function("document.querySelector('.app-layout__scroll').scrollTop > 20")
                    session.detach()
                scroller.focus()
                page.keyboard.press("End")
                last = page.locator(f'#question-{questions[-1]["id"]}')
                last.wait_for(state="attached")
                # Virtualized estimates settle as the final real rows are measured.
                page.keyboard.press("End")
                page.wait_for_function("() => {const e=document.querySelector('.app-layout__scroll');return e.scrollTop+e.clientHeight>=e.scrollHeight-4}")
                footer = page.get_by_role("link", name="Sign in for account-based AI report tools", exact=True).bounding_box()
                self.assertIsNotNone(footer)
                self.assertGreaterEqual(footer["y"], bounds["y"] - 1)
                self.assertLessEqual(footer["y"] + footer["height"], bounds["y"] + bounds["height"] + 1)
                print(json.dumps({"previous_paper_viewport": f"{width}x{height}", "real_question_count": len(questions), "last_question_rendered": True, "footer_reachable": True, "touch": touch}), flush=True)
                context.close()

    def test_09_all_student_views_have_unclipped_scroll_regions_and_public_insights(self):
        routes = [
            "/dashboard", "/questions/most-appeared", "/questions/prediction-analysis",
            "/questions/most-asked-topics", "/questions/most-asked-keywords",
            "/questions/predicted", "/questions/browse-paper", "/bookmarks",
            "/search/syllabus", "/insights", "/insights/00000000-0000-4000-8000-000000000001",
            "/compare-question-paper?comparison=00000000-0000-4000-8000-000000000001",
            "/results", "/subscriptions", "/details",
        ]
        public_insights = {
            "/questions/predicted": "public-prediction-view",
            "/questions/prediction-analysis": "public-prediction-view",
            "/compare-question-paper?comparison=00000000-0000-4000-8000-000000000001": "public-comparison-page",
        }
        for width, height, touch in [(1440, 900, False), (390, 844, True), (844, 390, True)]:
            page, context, _ = self.new_page(width, height, touch)
            self.choose_bcs302(page)
            for path in routes:
                with self.subTest(viewport=f"{width}x{height}", route=path):
                    page.goto(f"{dashboard.ORIGIN}{path}", wait_until="domcontentloaded")
                    page.wait_for_load_state("networkidle")
                    region = page.get_by_role("region", name="Page content", exact=True)
                    region.wait_for()
                    self.assertNotIn("/signin", page.url)
                    self.assertEqual(page.get_by_role("heading", name="Sign in required", exact=True).count(), 0)
                    self.assertGreater(len(region.inner_text().strip()), 0)
                    if path in public_insights:
                        page.get_by_test_id(public_insights[path]).wait_for()
                        self.assertEqual(page.get_by_test_id("guest-account-state").count(), 0)
                    if path == "/insights" or path.startswith("/insights/"):
                        page.get_by_test_id("guest-account-state").wait_for()
                        self.assertEqual(page.get_by_test_id("guest-account-state").count(), 1)
                    if path == "/search/syllabus":
                        page.get_by_label("Syllabus content", exact=True).wait_for()
                        self.assertEqual(page.get_by_test_id("guest-account-state").count(), 0)
                    geometry = region.evaluate("""e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:e.clientHeight,width:e.clientWidth,contentWidth:e.scrollWidth,overflow:getComputedStyle(e).overflowY}}""")
                    self.assertGreater(geometry["height"], 30)
                    self.assertGreaterEqual(geometry["top"], 0)
                    self.assertLessEqual(geometry["bottom"], height + 1)
                    self.assertLessEqual(geometry["right"], width + 1)
                    self.assertLessEqual(geometry["contentWidth"], geometry["width"] + 1)
                    self.assertEqual(geometry["overflow"], "auto")
                    scrolls = region.evaluate("""e=>[e,...e.querySelectorAll('*')].filter(n=>/^(auto|scroll)$/.test(getComputedStyle(n).overflowY)&&n.clientHeight>24&&n.scrollHeight>n.clientHeight+8).map(n=>{n.scrollTop=n.scrollHeight;return {moved:n.scrollTop>0,end:n.scrollTop+n.clientHeight>=n.scrollHeight-4}})""")
                    self.assertTrue(all(item["moved"] and item["end"] for item in scrolls))
            print(json.dumps({"student_routes_checked": len(routes), "viewport": f"{width}x{height}", "public_insights": True, "unclipped_regions": True}), flush=True)
            context.close()

    def test_10_account_action_footer_layout_preserves_inner_scroll_and_fixed_actions(self):
        for width, height in [(1440, 900), (390, 844), (844, 390)]:
            page, context, _ = self.new_page(width, height)
            self.choose_bcs302(page)
            page.goto(f"{dashboard.ORIGIN}/questions/prediction-analysis", wait_until="domcontentloaded")
            page.get_by_test_id("public-prediction-questions").wait_for()
            page.wait_for_load_state("networkidle")
            # Isolated layout fixture: never create/impersonate an account or mount
            # private components just to verify the shared fixed-footer contract.
            page.locator(".app-layout__scroll").evaluate("""e=>{e.innerHTML='<div class="page-with-action-footer" style="height:100%"><div class="page-with-action-footer__scroll" tabindex="0"><div style="height:2200px;display:flex;align-items:flex-end"><span id="fixture-last-content">End of isolated account-layout content</span></div></div><div class="page-action-footer"><button id="fixture-action">Isolated account action</button></div></div>'}""")
            inner = page.locator(".page-with-action-footer__scroll")
            self.assertEqual(inner.evaluate("e=>getComputedStyle(e).overflowY"), "auto")
            self.assertGreater(inner.evaluate("e=>e.scrollHeight-e.clientHeight"), 100)
            action = page.locator("#fixture-action")
            action_box = action.bounding_box()
            self.assertGreaterEqual(action_box["y"], 0)
            self.assertLessEqual(action_box["y"] + action_box["height"], height)
            inner.focus()
            page.keyboard.press("End")
            page.wait_for_function("() => {const e=document.querySelector('.page-with-action-footer__scroll');return e.scrollTop+e.clientHeight>=e.scrollHeight-3}")
            last = page.locator("#fixture-last-content").bounding_box()
            self.assertGreater(last["y"], 0)
            self.assertLessEqual(last["y"] + last["height"], action_box["y"] + 1)
            self.assertEqual(action.bounding_box(), action_box)
            print(json.dumps({"account_layout_fixture": f"{width}x{height}", "inner_end_reachable": True, "footer_stays_visible": True}), flush=True)
            context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
