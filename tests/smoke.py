"""Run with Python, Playwright and Chromium."""
from pathlib import Path
import os, struct, tempfile
from playwright.sync_api import sync_playwright

target = Path(os.environ.get("EDITOR", Path(__file__).resolve().parents[1] / "index.html"))
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width":1280,"height":840})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(4000)
    page.goto(target.resolve().as_uri())
    assert page.locator("#layers button").count() == 6
    evaluate = page.evaluate
    click = page.click
    click("#ratio")
    field = page.locator("input[type=number]").first
    field.fill("399")
    field.press("Enter")
    assert evaluate("state[5].w===399 && state[5].h===433")
    click("#rod")
    assert evaluate("state[5].y===58")
    click("#sill")
    assert evaluate("state[5].y+state[5].h===870")
    click("#lock")
    assert field.is_disabled()
    click("#lock")
    click("#reset")
    page.locator("canvas").hover()
    page.mouse.down()
    page.mouse.move(640,350)
    page.mouse.up()
    page.wait_for_function("drag===null")
    assert evaluate("state[5].y!==44")
    click("#undo")
    assert evaluate("state[5].y===44")
    page.locator("#layers button").nth(1).click()
    page.locator("[data-field=a]").fill("65")
    click("#hide")
    assert evaluate("state[4].hidden")
    click("#hide")
    assert evaluate("!state[4].hidden && state[4].a===65")
    image = Path(tmp)/"demo.png"
    page.locator("canvas").screenshot(path=image)
    page.set_input_files("#file", image)
    page.wait_for_selector('#status:has-text("загружено")')
    page.select_option("#preset","#383e42")
    with page.expect_download() as dl:
        click("#export")
    data=dl.value.path().read_bytes()
    assert struct.unpack(">II",data[16:24])==(1080,1080)
    page.set_viewport_size({"width":390,"height":844})
    assert evaluate("document.body.scrollWidth <= 390")
    assert not errors, errors
    print("PASS",target)
    browser.close()
