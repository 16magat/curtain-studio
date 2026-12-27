"""Run with the same Playwright/Chromium setup as tests/smoke.py."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

target = Path(os.environ.get("EDITOR", Path(__file__).resolve().parents[1] / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 840})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(target.resolve().as_uri())
    toggle = page.locator("#guides-toggle")
    guides = page.locator("#alignment-guides")
    assert not toggle.is_checked() and not guides.is_visible()
    history = page.evaluate("historyList.length")

    def export_png():
        with page.expect_download() as dl:
            page.click("#export")
        return dl.value.path().read_bytes()

    original = export_png()
    toggle.check()
    assert guides.is_visible()
    assert page.evaluate("historyList.length") == history
    assert export_png() == original

    for viewport in [{"width": 1280, "height": 840}, {"width": 390, "height": 844}]:
        page.set_viewport_size(viewport)
        geometry = page.evaluate("""() => {
            const canvas = document.querySelector("canvas");
            const overlay = document.getElementById("alignment-guides");
            const c = canvas.getBoundingClientRect();
            const g = overlay.getBoundingClientRect();
            const m = overlay.querySelector(".guide-margin").getBoundingClientRect();
            const near = (a, b) => Math.abs(a - b) < 1;
            return near(c.x, g.x) && near(c.y, g.y) &&
              near(c.width, g.width) && near(c.height, g.height) &&
              near(m.x - g.x, g.width * .04) &&
              near(g.right - m.right, g.width * .04) &&
              near(m.y - g.y, g.height * .04) &&
              near(g.bottom - m.bottom, g.height * .04) &&
              getComputedStyle(overlay).pointerEvents === "none" &&
              near(parseFloat(getComputedStyle(overlay, "::before").left), g.width / 2) &&
              near(parseFloat(getComputedStyle(overlay, "::after").top), g.height / 2);
        }""")
        assert geometry, viewport

    page.set_viewport_size({"width": 1280, "height": 840})
    canvas = page.locator("canvas")
    box = canvas.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    before = page.evaluate("state[sel].x")
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 25, y)
    page.mouse.up()
    page.wait_for_function("drag === null")
    assert page.evaluate("state[sel].x") > before
    assert page.evaluate("historyList.length") == history + 1
    page.click("#undo")
    assert page.evaluate("state[sel].x") == before
    assert guides.is_visible()
    toggle.uncheck()
    assert not guides.is_visible()
    assert page.evaluate("historyList.length") == history
    assert export_png() == original
    assert not errors, errors
    print("PASS", target)
    browser.close()
