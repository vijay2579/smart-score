"""Overview native overflow regressions.

Real public catalog tests permit only the existing staging read allowlist.
The legacy spotlight fixture is Vite-only, uses explicitly synthetic records,
and blocks ALL Supabase traffic. No Auth, writes, PDFs or processing occur.
"""
import importlib.util
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit
from playwright.sync_api import expect

spec = importlib.util.spec_from_file_location("overview_guard", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)

FIXTURE = """<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<div id="fixture"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
import '/src/styles/tailwind.css';import '/src/styles/component/DashboardOverview.scss';
const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js?v=fd4abad3')).default;
const {BrowserRouter}=await import('/node_modules/.vite/deps/react-router-dom.js?v=fd4abad3');
const {default:Spotlight}=await import('/src/components/dashboard/DashboardSubjectSpotlight.jsx');
createRoot(document.getElementById('fixture')).render(React.createElement(BrowserRouter,null,React.createElement(Spotlight,{subject:{id:'synthetic-subject',full_name:'Synthetic paper-list fixture',semester:3}})));
</script><style>html,body{height:100%;overflow:hidden}#fixture{height:100dvh;overflow-y:auto;padding:12px}</style></body></html>"""


class OverviewOverflowTest(unittest.TestCase):
    setUpClass = classmethod(dashboard.PublicDashboardTest.setUpClass.__func__)
    tearDownClass = classmethod(dashboard.PublicDashboardTest.tearDownClass.__func__)
    new_page = dashboard.PublicDashboardTest.new_page
    open_catalog = dashboard.PublicDashboardTest.open_catalog

    def assert_native_scroll(self, page, locator, width):
        metrics = locator.evaluate("e=>({height:e.clientHeight,content:e.scrollHeight,width:e.clientWidth,contentWidth:e.scrollWidth,overflow:getComputedStyle(e).overflowY})")
        self.assertEqual(metrics["overflow"], "auto")
        self.assertGreater(metrics["content"], metrics["height"] + 2)
        self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
        locator.scroll_into_view_if_needed()
        box = locator.bounding_box()
        page.mouse.move(box["x"] + min(box["width"] / 2, width / 2), box["y"] + min(box["height"] / 2, 100))
        page.mouse.wheel(0, 400)
        page.wait_for_function("selector=>document.querySelector(selector).scrollTop>0", arg=".public-overview__subject-list" if locator.get_attribute("aria-label") == "Available subjects" else ".dashboard-spotlight__papers")
        locator.focus()
        page.keyboard.press("End")
        page.wait_for_function("selector=>{const e=document.querySelector(selector);return e.scrollTop+e.clientHeight>=e.scrollHeight-3}", arg=".public-overview__subject-list" if locator.get_attribute("aria-label") == "Available subjects" else ".dashboard-spotlight__papers")
        return metrics

    def test_01_real_overview_list_scrolls_and_last_subject_is_reachable(self):
        for width, height in [(320, 640), (390, 844), (768, 1024), (1440, 900), (844, 390)]:
            page, context, _ = self.new_page(width, height, width < 768)
            self.open_catalog(page)
            listing = page.get_by_role("list", name="Available subjects", exact=True)
            metrics = self.assert_native_scroll(page, listing, width)
            self.assertLessEqual(metrics["height"], min(576, height * .68) + 2)
            last = listing.locator("li").last
            last.scroll_into_view_if_needed()
            box, bounds = last.bounding_box(), listing.bounding_box()
            self.assertGreaterEqual(box["y"], bounds["y"] - 1)
            self.assertLessEqual(box["y"] + box["height"], bounds["y"] + bounds["height"] + 1)
            if width == 390:
                listing.evaluate("e=>e.scrollTop=0")
                bounds = listing.bounding_box()
                session = context.new_cdp_session(page)
                x = int(bounds["x"] + bounds["width"] / 2)
                start = int(bounds["y"] + bounds["height"] * .8)
                end = int(bounds["y"] + bounds["height"] * .2)
                session.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":x,"y":start}]})
                for step in range(1, 9):
                    session.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":x,"y":start+(end-start)*step/8}]})
                    page.wait_for_timeout(40)
                session.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
                page.wait_for_function("document.querySelector('.public-overview__subject-list').scrollTop>30")
                session.detach()
                page.screenshot(path="/tmp/smartscore-overview-overflow-390.png")
            page.get_by_role("region", name="Public VTU catalog").focus()
            page.keyboard.press("End")
            page.wait_for_function("()=>{const e=document.querySelector('.public-overview');return e.scrollTop+e.clientHeight>=e.scrollHeight-3}")
            expect(page.get_by_role("link", name="Privacy", exact=True)).to_be_in_viewport()
            print(json.dumps({"viewport":f"{width}x{height}","catalog_scroll":True,"last_subject_reachable":True,"outer_footer_reachable":True,"touch":width==390}), flush=True)
            context.close()

    def fixture(self, count, locked, width=390, height=844):
        if urlsplit(dashboard.ORIGIN).hostname in {"smart-score.in", "www.smart-score.in"}:
            self.skipTest("Legacy component fixture is Vite-only and is never installed on production")
        context = self.browser.new_context(viewport={"width":width,"height":height}, service_workers="block")
        self.addCleanup(context.close)
        page = context.new_page()
        errors, blocked = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        self.addCleanup(lambda: self.assertEqual(errors, []))
        self.addCleanup(lambda: self.assertEqual(blocked, []))
        def network(route):
            if (urlsplit(route.request.url).hostname or "").endswith(".supabase.co"):
                blocked.append(route.request.url.split("?")[0]); route.abort()
            else:
                route.continue_()
        context.route("**/*", network)
        papers = [{"id":f"synthetic-paper-{i}","session":"JUN","year":2015+i,"exam_variant":"REGULAR","total_questions":30} for i in range(count)]
        context.add_init_script("window.fixturePapers="+json.dumps(papers)+";window.fixtureLocked="+json.dumps(locked)+";")
        modules = {
            "src/context/SelectedSubjectContext.jsx":"export function useSelectedSubject(){return {setSubject:s=>window.fixtureSubject=s,setSemester:n=>window.fixtureSemester=n}}",
            "src/context/PaperArchiveContext.jsx":"export function usePaperArchive(){return {setPaper:p=>window.fixturePaper=p}}",
            "src/context/PaywallSettingsContext.jsx":"export function usePaywallSettings(){return {freePapersCount:3,freeTopicsCount:2}}",
            "src/hooks/useSubjectAccess.js":"export function useSubjectAccess(){return {hasAccess:!window.fixtureLocked,isPaidSubject:true}}",
            "src/store/contentApi/index.js":"export function useGetPapersForSubjectQuery(){return {data:window.fixturePapers,isFetching:false}} export function useGetMostAskedTopicsQuery(){return {data:[],isFetching:false}}",
        }
        def js_module(path, source):
            page.route(f"**/{path}*", lambda route: route.fulfill(status=200,content_type="text/javascript",body=source))
        for path, source in modules.items():
            js_module(path, source)
        url = dashboard.ORIGIN + "/__isolated-fixture__/overview-papers"
        page.route(url, lambda route: route.fulfill(status=200,content_type="text/html",body=FIXTURE))
        page.goto(url, wait_until="domcontentloaded")
        page.locator(".dashboard-spotlight").wait_for()
        return page, context

    def test_02_legacy_paper_list_scrolls_without_more_and_retains_navigation(self):
        for width, height in [(390,844),(1440,900),(844,390)]:
            page, context = self.fixture(10, False, width, height)
            listing = page.get_by_role("list", name="Available past paper sessions")
            expect(listing.locator("li")).to_have_count(10)
            self.assertEqual(page.locator(".dashboard-spotlight__more-link").count(), 0)
            self.assert_native_scroll(page, listing, width)
            listing.get_by_role("link").last.click()
            self.assertEqual(urlsplit(page.url).path, "/questions/browse-paper")
            self.assertEqual(page.evaluate("window.fixturePaper.id"), "synthetic-paper-9")
            self.assertEqual(page.evaluate("window.fixtureSubject.id"), "synthetic-subject")
            self.assertEqual(page.evaluate("window.fixtureSemester"), 3)
            print(json.dumps({"viewport":f"{width}x{height}","all_authorized_sessions_visible":True,"native_scroll":True,"last_paper_navigation":True}), flush=True)
            context.close()

    def test_03_small_and_locked_paper_lists_preserve_limits(self):
        page, context = self.fixture(1, False)
        listing = page.get_by_role("list", name="Available past paper sessions")
        self.assertEqual(listing.locator("li").count(), 1)
        self.assertTrue(listing.evaluate("e=>e.scrollHeight<=e.clientHeight+1"))
        context.close()
        page, context = self.fixture(10, True)
        listing = page.get_by_role("list", name="Available past paper sessions")
        expect(listing.locator("li")).to_have_count(3)
        expect(page.locator(".dashboard-spotlight__lock-note")).to_contain_text("7 more sessions")
        self.assertEqual(listing.get_by_role("link", name="2024", exact=False).count(), 0)
        context.close()
        print(json.dumps({"small_list_no_scroll_trap":True,"locked_preview_kept_at":3,"no_unlock_or_network_calls":True}), flush=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
