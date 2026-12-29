"""One position, two references. Run with CHROMIUM pointing to Chromium."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1300, "height": 940})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((root / "index.html").as_uri())
    slider = page.locator("[data-field=y]")
    number = slider.locator("..").locator("input[type=number]")

    def check(value):
        assert slider.input_value() == number.input_value() == str(value), (
            slider.input_value(), number.input_value(), value)

    assert not page.locator("[data-field=sillOffset]").count()
    page.click("#sill")
    check(0)
    top = page.evaluate("state[sel].y")
    count = page.evaluate("historyList.length")
    page.click("#sill")
    page.select_option("#vertical-reference", "canvas")
    check(top)
    page.select_option("#vertical-reference", "sill")
    assert page.evaluate("historyList.length") == count
    number.fill("-12")
    number.press("Enter")
    check(-12)
    assert page.evaluate("state[sel].y") == top - 12
    page.locator("[data-field=h]").press("ArrowRight")
    check(-11)
    page.click("#undo")
    check(-12)
    page.keyboard.press("ArrowDown")
    check(-11)
    page.click("#lock")
    assert slider.is_disabled() and number.is_disabled()
    page.click("#lock")
    canvas = page.locator(".preview-canvas canvas")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y + 20)
    moved = page.evaluate("state[sel].y + state[sel].h - state[2].y")
    assert moved > -11
    check(moved)
    page.mouse.up()
    page.click("#undo")
    check(-11)
    page.set_viewport_size({"width": 375, "height": 820})
    slider.press("ArrowLeft")
    check(-12)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option("#preset", "#383e42")
    page.evaluate("state[2].color = '#112233'; sync()")
    assert page.input_value("#preset") == ""
    assert not errors, errors
    browser.close()
    print("PASS editor controls: position, alignment, undo, lock, mobile, colors")
