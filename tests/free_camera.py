"""Interactive camera regression and five real browser demo captures."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("CAMERA_DEMO_DIR")
keys = ("x", "distance", "height", "yaw", "pitch", "focal")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width": 1440, "height": 1050}, device_scale_factor=1)
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.goto(url)
    assert page.evaluate("!window.Curtain3DCamera && !window.Curtain3DCameraControls")
    original = page.evaluate("({state:JSON.stringify(state),history:JSON.stringify(historyList),sel,pixels:cv.toDataURL()})")
    page.click("#studio-toggle")
    page.wait_for_function("!document.getElementById('studio-front').disabled")
    plan = page.locator("#studio-plan canvas")
    preview = page.locator("#studio-preview canvas")
    assert plan.is_visible() and preview.is_visible()
    assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"]) < 2

    def settle():
        page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
        assert page.evaluate("document.querySelector('#studio-preview canvas').getContext('webgl').getError()") == 0
        assert page.locator("#studio-status").inner_text() == ""

    def image():
        return page.evaluate("document.querySelector('#studio-preview canvas').toDataURL()")

    def values():
        return {key:float(page.locator(f"#camera-{key}-number").input_value()) for key in keys}

    def set_number(key, value):
        field=page.locator(f"#camera-{key}-number")
        field.fill(str(value))
        field.press("Enter")
        settle()
        return float(field.input_value())

    def capture(name, full=False):
        if demo:
            out=Path(demo);out.mkdir(parents=True,exist_ok=True)
            (page.locator(".studio-workspace") if full else preview).screenshot(path=out / name)

    def marker(name):
        rect=plan.bounding_box()
        x=float(plan.get_attribute(f"data-{name}-x"))
        y=float(plan.get_attribute(f"data-{name}-y"))
        return rect["x"]+x*rect["width"],rect["y"]+y*rect["height"]

    def drag(name, dx, dy):
        x,y=marker(name)
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+dx,y+dy,steps=6)
        page.mouse.up()
        settle()

    settle()
    base=values();front=image()
    capture("front.png")
    assert base["focal"]==50 and abs(base["yaw"])<.1
    page.click("#studio-side");settle()
    assert abs(values()["yaw"]+30)<.2 and image()!=front
    capture("side-30.png")
    page.click("#studio-front");settle()
    assert values()==base and image()==front
    shots=set()
    for focal in (24,50,85,120):
        assert set_number("focal",focal)==focal
        assert float(page.locator("#camera-focal-range").input_value())==focal
        shots.add(image())
    assert len(shots)==4
    page.click("#studio-camera-reset");settle()
    assert values()==base and image()==front
    # Slider and numeric value share the same camera model.
    page.locator("#camera-focal-range").focus()
    page.keyboard.press("End");settle()
    assert values()["focal"]==120
    page.click("#studio-camera-reset");settle()
    before=values()
    drag("camera",18,-25)
    after=values()
    assert abs(after["x"]-before["x"])>1 and abs(after["distance"]-before["distance"])>1
    drag("target",-15,0)
    target=values()
    assert abs(target["yaw"]-after["yaw"])>.2
    assert target["x"]==after["x"] and target["distance"]==after["distance"] and target["height"]==after["height"]
    assert page.locator("#studio-front").get_attribute("aria-pressed")=="false"
    page.click("#studio-camera-reset");settle()
    for key in keys:
        for endpoint in ("min","max"):
            field=page.locator(f"#camera-{key}-number")
            actual=set_number(key,field.get_attribute(endpoint))
            assert abs(float(page.locator(f"#camera-{key}-range").input_value())-actual)<.11
            assert -100000<actual<100000
        page.click("#studio-camera-reset");settle()
    assert image()==front
    # Real high-angle and close-up captures, not generated illustrations.
    set_number("height",base["height"]+160)
    assert values()["pitch"] < -10 and image()!=front
    capture("high-angle.png")
    page.click("#studio-camera-reset");settle()
    set_number("distance",65)
    set_number("focal",120)
    assert image()!=front
    capture("fabric-closeup.png")
    page.click("#studio-side");settle()
    capture("interface.png",full=True)
    # Responsive layout remains usable with both panels present.
    page.set_viewport_size({"width":390,"height":844});settle()
    assert preview.is_visible() and plan.is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"])<2
    page.set_viewport_size({"width":1440,"height":1050})
    page.click("#studio-toggle")
    assert page.evaluate("({state:JSON.stringify(state),history:JSON.stringify(historyList),sel,pixels:cv.toDataURL()})")==original
    assert not plan.count()
    page.click("#studio-toggle")
    page.wait_for_function("!document.getElementById('studio-front').disabled")
    settle();assert values()==base and image()==front
    page.click("#studio-toggle")
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS free camera: interactive drag, controls, 24/50/85/120 mm, extrema, reset, responsive preview, 2D and offline")
