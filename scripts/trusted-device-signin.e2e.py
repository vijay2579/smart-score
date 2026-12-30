"""Read-only real-route sign-in checks. Never clicks a sign-in button or logs in.
Only existing allowlisted public staging reads may reach Supabase.
"""
import importlib.util
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("dashboard_guard", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)


class TrustedDeviceSignInTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def test_admin_option_is_unchecked_readable_and_keyboard_operable(self):
        for width, height in [(320, 640), (390, 844), (1440, 900), (844, 390)]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = dashboard.PublicDashboardTest.new_page(self, width, height)
                page.goto(dashboard.ORIGIN + "/admin/signin/", wait_until="domcontentloaded")
                checkbox = page.get_by_role("checkbox", name="Stay signed in on this device for 30 days")
                checkbox.wait_for()
                self.assertFalse(checkbox.is_checked())
                self.assertEqual(checkbox.get_attribute("aria-describedby"), "trusted-device-hint")
                self.assertIn("Sign-out and security revocation still apply", page.locator("#trusted-device-hint").inner_text())
                panel = page.locator(".login-form__trusted-device")
                panel.scroll_into_view_if_needed()
                geometry = panel.evaluate("""e=>({width:e.clientWidth,content:e.scrollWidth,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,labelHeight:e.querySelector('label').getBoundingClientRect().height})""")
                self.assertLessEqual(geometry["content"], geometry["width"] + 1)
                self.assertGreaterEqual(geometry["left"], 0)
                self.assertLessEqual(geometry["right"], width + 1)
                self.assertGreaterEqual(geometry["labelHeight"], 44)
                checkbox.focus()
                page.keyboard.press("Space")
                self.assertTrue(checkbox.is_checked())
                page.keyboard.press("Space")
                self.assertFalse(checkbox.is_checked())
                self.assertEqual(page.evaluate("sessionStorage.getItem('smart-score:trusted-device-intent-v1')"), None)
                self.assertEqual(page.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('smart-score:trusted-device:')).length"), 0)
                if width in (390, 1440):
                    page.screenshot(path=f"/tmp/smartscore-trusted-signin-{width}.png", full_page=True)
                context.close()

    def test_student_signin_has_no_admin_trust_and_public_overview_stays_public(self):
        page, _, _ = dashboard.PublicDashboardTest.new_page(self, 390, 844)
        page.goto(dashboard.ORIGIN + "/account/signin/", wait_until="domcontentloaded")
        page.get_by_role("button", name="Continue with Google").wait_for()
        self.assertEqual(page.get_by_role("checkbox").count(), 0)
        page.goto(dashboard.ORIGIN + "/", wait_until="domcontentloaded")
        page.locator(dashboard.CARDS).first.wait_for()
        self.assertEqual(page.get_by_role("checkbox", name="Stay signed in on this device for 30 days").count(), 0)
        self.assertGreater(page.locator(dashboard.CARDS).count(), 0)
        self.assertNotIn("/signin", page.url)


if __name__ == "__main__":
    unittest.main(verbosity=2)
