"""Cross-device check of the profile (My details) page.

Runs the temporary harness (vite -c vite.harness.config.mjs, port 5199)
in WebKit (Safari engine) for iPhone/iPad and Chromium for Android.
The on-screen keyboard is simulated by shrinking window.visualViewport
the way iOS does (window.innerHeight stays unchanged).
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:5199/harness.html"
OUT = "/tmp/ios-shots"
KB = 300  # simulated keyboard height

SHIM = """
(() => {
  const real = window.visualViewport;
  if (!real) return;
  window.__kb = 0;
  window.__vvReal = real;
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: {
      get height() { return real.height - window.__kb; },
      get width() { return real.width; },
      get offsetTop() { return real.offsetTop; },
      get offsetLeft() { return real.offsetLeft; },
      addEventListener: (...a) => real.addEventListener(...a),
      removeEventListener: (...a) => real.removeEventListener(...a),
    },
  });
})();
"""

SET_KB = """
(h) => {
  window.__kb = h;
  window.dispatchEvent(new Event('resize'));
  window.__vvReal && window.__vvReal.dispatchEvent(new Event('resize'));
}
"""

DEVICES = [
    ("iphone-se", "iPhone SE", "webkit"),
    ("iphone-13", "iPhone 13", "webkit"),
    ("iphone-15-pro-max", "iPhone 15 Pro Max", "webkit"),
    ("ipad-mini", "iPad Mini", "webkit"),
    ("pixel-7", "Pixel 7", "chromium"),
]

results = {}


def run(pw, name, devname, engine):
    dev = pw.devices[devname]
    browser = getattr(pw, engine).launch()
    ctx = browser.new_context(**dev)
    ctx.add_init_script(SHIM)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    r = {"engine": engine, "viewport": dev["viewport"], "checks": {}, "problems": []}

    def check(key, ok, detail=""):
        r["checks"][key] = bool(ok)
        if not ok:
            r["problems"].append(f"{key}: {detail}")

    page.goto(URL)
    page.wait_for_selector("text=My details")
    page.wait_for_timeout(600)

    vw, vh = page.evaluate("[innerWidth, innerHeight]")
    # WebKit's headless build computes svh/dvh differently from iOS Safari;
    # use the app shell's own height as the real screen height for layout
    # checks, and innerHeight for viewport-based ones.
    shell_h = page.evaluate("document.querySelector('.app-layout').getBoundingClientRect().height")
    # 1. No horizontal overflow anywhere.
    sw = page.evaluate("document.documentElement.scrollWidth")
    check("no_horizontal_overflow", sw <= vw + 1, f"scrollWidth {sw} > {vw}")

    # 2. Every text input >= 16px (iOS zooms the page below that).
    small = page.evaluate(
        """[...document.querySelectorAll('input')].filter(i => i.type !== 'hidden')
           .map(i => [i.id || i.name, parseFloat(getComputedStyle(i).fontSize)])"""
    )
    bad = [x for x in small if x[1] < 16]
    check("inputs_16px", not bad, str(bad))

    # 3. Inputs have ~44px touch height.
    short = page.evaluate(
        """[...document.querySelectorAll('.searchable-select__input')].map(i => i.getBoundingClientRect().height).filter(h => h < 42)"""
    )
    check("input_touch_height", not short, str(short))

    # 3b. Profile simplification: one Name field, no University/Program.
    name_inputs = page.locator("input[autocomplete=name]").count()
    check("single_name_field", name_inputs == 1, f"{name_inputs} name inputs")
    check("no_first_last_fields", page.locator("text=First name").count() == 0)
    check("no_university_field", page.locator("#university-input").count() == 0)
    check("no_program_field", page.locator("#program-input").count() == 0)
    check("name_prefilled", page.locator("input[autocomplete=name]").input_value() == "Ashwini D N")

    # 4. Update button fully visible inside the viewport.
    btn = page.locator(".details-form__footer button")
    bb = btn.bounding_box()
    check("update_button_visible", bb and bb["y"] + bb["height"] <= shell_h + 1, f"{bb} shell {shell_h}")

    # 5. Commit pick works with tap only (no keyboard): college field.
    col = page.locator("#college-input")
    col.tap()
    page.wait_for_timeout(400)
    menu = page.locator(".searchable-select__menu")
    check("menu_opens_on_tap", menu.count() == 1)
    check("committed_field_editable", col.evaluate("i => !i.readOnly && !i.disabled"), "readOnly blocks iOS keyboard")

    # 6. Keyboard open -> menu must stay above the keyboard area.
    page.evaluate(SET_KB, KB)
    page.wait_for_timeout(500)
    vis_bottom = vh - KB
    mb = menu.bounding_box()
    check("menu_above_keyboard", mb and mb["y"] + mb["height"] <= vis_bottom + 2, f"menu bottom {mb and mb['y'] + mb['height']} vs {vis_bottom}")
    check("menu_min_rows", mb and mb["height"] >= 44, f"height {mb and mb['height']}")
    inside = page.evaluate(f"(vb) => {{ const r = document.querySelector('.searchable-select__menu').getBoundingClientRect(); return r.top >= 0 && r.bottom <= vb; }}", vis_bottom)
    check("menu_inside_viewport", inside)

    # 7. Type to search, tap option.
    col.type("daya", delay=60)
    page.wait_for_timeout(700)
    opts = page.locator(".searchable-select__option")
    n = opts.count()
    check("search_results", n >= 1, f"{n} options")
    oh = opts.first.evaluate("o => o.getBoundingClientRect().height") if n else 0
    check("option_touch_height", oh >= 42, f"{oh}")
    if n:
        opts.first.tap()
    page.wait_for_timeout(500)
    val = col.input_value()
    check("selection_committed", val.startswith("Dayananda"), val)
    check("menu_closed_after_pick", menu.count() == 0)

    # 8. Keyboard open on a lower field: semester picker near the bottom.
    page.evaluate(SET_KB, KB)
    sem = page.locator("#semester-input")
    sem.tap()
    page.wait_for_timeout(700)
    menu = page.locator(".searchable-select__menu")
    mb = menu.bounding_box()
    check("semester_menu_above_keyboard", mb and mb["y"] + mb["height"] <= vis_bottom + 2, f"menu bottom {mb and mb['y'] + mb['height']} vs {vis_bottom}")
    field_vis = sem.evaluate(f"(i, vb) => {{ const r = i.getBoundingClientRect(); return r.top >= 0 && r.bottom <= vb; }}", vis_bottom)
    check("focused_field_visible_above_keyboard", field_vis)
    if page.locator(".searchable-select__option").count():
        page.locator(".searchable-select__option").nth(5).tap()
        page.wait_for_timeout(400)
    check("semester_committed", sem.input_value() == "Semester 6", sem.input_value())
    page.evaluate(SET_KB, 0)

    # 8b. Save with a single-word name -> firstName only, hardcoded ids sent.
    page.locator("input[autocomplete=name]").fill("Ravi")
    btn.tap()
    page.wait_for_timeout(600)
    saved = page.evaluate("window.__savedPayload || null")
    check("save_single_word_name", saved and saved.get("firstName") == "Ravi" and not saved.get("lastName"), str(saved))
    check("save_hardcoded_ids", saved and saved.get("universityId") == "3ab5faeb-746d-471e-a626-bfa79ce126b3" and saved.get("programId") == "a4f19e30-8dea-42ba-9f6c-8731daf3eae8", str(saved and {k: saved.get(k) for k in ("universityId", "programId")}))

    # 9. Keyboard-free layout: everything reachable by scrolling.
    page.wait_for_timeout(300)
    page.screenshot(path=f"{OUT}/{name}-top.png", full_page=False)
    page.evaluate("document.querySelector('.details-form__scroll').scrollTop = 99999")
    page.wait_for_timeout(300)
    last = page.locator("input[type=tel]")
    check("phone_reachable", last.is_visible())
    page.screenshot(path=f"{OUT}/{name}-bottom.png", full_page=False)
    check("no_js_errors", not errors, str(errors))
    r["console_errors"] = errors
    results[name] = r
    browser.close()


def main():
    import os
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as pw:
        for name, dev, engine in DEVICES:
            try:
                run(pw, name, dev, engine)
            except Exception as e:  # noqa: BLE001
                results[name] = {"error": str(e)[:800]}
    failed = 0
    for name, r in results.items():
        if "error" in r:
            failed += 1
            print(f"FAIL {name}: {r['error']}")
            continue
        ok = len(r["problems"]) == 0
        failed += 0 if ok else 1
        print(f"{'PASS' if ok else 'FAIL'} {name} ({r['engine']}, {r['viewport']['width']}x{r['viewport']['height']})")
        for p in r["problems"]:
            print("   -", p)
    json.dump(results, open("/tmp/ios-shots/results.json", "w"), indent=2)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
