"""Offline WebGL controls, actual frames and optional demo captures."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
demo = os.getenv("FABRIC_DEMO_DIR")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(offline=True, viewport={"width":1440,"height":1080})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((root/"index.html").as_uri())
    ev = page.evaluate
    original = ev("cv.toDataURL()")
    page.click("#studio-toggle")
    page.wait_for_selector("#studio-front:enabled")
    page.click(".fabric-panel summary")
    preview = page.locator("#studio-preview canvas")

    def settle():
        ev("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))")
        assert not page.inner_text("#studio-status")
        assert ev("document.querySelector('#studio-preview canvas').getContext('webgl').getError()")==0

    def shot(name=""):
        settle()
        if name and demo:
            out=Path(demo)
            out.mkdir(exist_ok=True,parents=True)
            preview.screenshot(path=out/(name+".png"))
        return preview.evaluate("c=>c.toDataURL()")

    def number(key,value):
        field=page.locator("#"+key)
        field.fill(str(value))
        field.press("Tab")
        settle()

    def layer(i):
        page.select_option("#fabric-layer", index=i)

    front=shot("veil")
    number("fabric-count",9)
    assert shot()!=front
    number("fabric-depth",1)
    shallow=shot()
    number("fabric-gather",1.7)
    assert shot()!=shallow
    page.click("#fabric-reset")
    assert shot()==front
    layer(1)
    page.check("#fabric-link")
    page.check("#fabric-visible")
    number("fabric-width",40)
    grey=shot("silver")
    assert grey!=front
    layer(2)
    assert page.is_checked("#fabric-visible") and page.input_value("#fabric-width")=="40"
    page.uncheck("#fabric-link")
    page.select_option("#fabric-palette","#647448")
    assert shot()!=grey
    layer(1)
    assert page.input_value("#fabric-color")=="#aaaeb3"
    page.check("#fabric-link")
    page.select_option("#fabric-palette","#cfb99f")
    page.select_option("#fabric-style","0.62")
    sand=shot("sand")
    assert sand!=grey
    for view in ["detail","left15","right15"]:
        page.click('[data-camera-preset="'+view+'"]')
        assert shot(view)!=sand
    page.click("#studio-front")
    layer(0)
    frames=set()
    for alpha in [0,25,50,75,100]:
        number("fabric-transparency",alpha)
        frames.add(shot("opacity-"+str(100-alpha) if alpha%50==0 else ""))
    assert len(frames)==5
    hidden=shot()
    page.uncheck("#fabric-visible")
    assert shot()==hidden
    page.check("#fabric-visible")
    number("fabric-transparency",40)
    number("light-x-number",-160)
    left=shot()
    number("light-x-number",160)
    assert shot()!=left
    number("camera-focal-number",80)
    assert shot()!=left
    page.set_viewport_size({"width":390,"height":844})
    assert ev("document.documentElement.scrollWidth<=391")
    page.click("#studio-toggle")
    assert ev("cv.toDataURL()")==original
    page.click("#studio-toggle")
    page.wait_for_selector("#studio-front:enabled")
    assert shot()==front
    assert not errors,errors
    browser.close()
    print("PASS fabric: geometry, link, color, camera, light, transparency, mobile, reopen, 2D")
