"""Local WebGL integration, two screenshots, and a forced unavailable-WebGL case."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("STUDIO_DEMO_DIR")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: external.append(req.url) if
        req.url.startswith(("http:", "https:")) else None)
    page.goto(url)
    evaluate = page.evaluate
    assert evaluate("!window.Curtain3DGeometry && !window.Curtain3DRenderer")
    assert page.locator("#editor-2d").is_visible()
    assert not page.locator("#studio-3d").is_visible()

    def snapshot():
        return evaluate("""({scene:JSON.stringify(state), history:JSON.stringify(historyList),
          selected:sel, pixels:cv.toDataURL()})""")

    def open_studio():
        page.click("#studio-toggle")
        page.wait_for_function("""!document.getElementById('studio-front').disabled ||
            (document.getElementById('studio-status').textContent &&
             !document.getElementById('studio-status').textContent.includes('Загрузка'))""")
        assert page.locator("#studio-front").is_enabled(), page.locator("#studio-status").inner_text()
        assert page.locator("#studio-3d").is_visible() and not page.locator("#editor-2d").is_visible()
        assert not page.locator("#editor-export").is_visible()
        assert page.locator("#studio-preview canvas").count() == 1

    def pixels():
        return evaluate("""()=>{
          const canvas=document.querySelector('#studio-preview canvas');
          const gl=canvas.getContext('webgl');
          const rgba=new Uint8Array(1080*1080*4);
          gl.readPixels(0,0,1080,1080,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
          let nonWhite=0;
          for(let i=0;i<rgba.length;i+=4)
            if(rgba[i]<248||rgba[i+1]<248||rgba[i+2]<248)nonWhite++;
          return {nonWhite,corner:Array.from(rgba.slice(0,4)),error:gl.getError(),image:canvas.toDataURL()};
        }""")

    initial = snapshot()
    open_studio()
    a = pixels()
    assert 40000 < a["nonWhite"] < 1000000, a["nonWhite"]
    assert a["corner"] == [255,255,255,255] and a["error"] == 0
    if demo:
        directory=Path(demo);directory.mkdir(parents=True,exist_ok=True)
        page.locator("#studio-preview canvas").screenshot(path=directory / "front.png")
    page.click("#studio-side")
    b = pixels()
    assert b["image"] != a["image"] and b["error"] == 0 and b["nonWhite"] > 40000
    assert page.locator("#studio-side").get_attribute("aria-pressed") == "true"
    if demo:
        page.locator("#studio-preview canvas").screenshot(path=directory / "side-30.png")
    page.click("#studio-front")
    assert pixels()["image"] == a["image"]
    page.keyboard.press("ArrowRight")
    assert snapshot() == initial, "3D must not affect 2D keyboard shortcuts or history"
    # Closing explicitly disposes the WebGL context, removes the canvas and restores everything.
    evaluate("window.closedCanvas=document.querySelector('#studio-preview canvas')")
    page.click("#studio-toggle")
    assert page.locator("#editor-2d").is_visible() and not page.locator("#studio-3d").is_visible()
    assert snapshot() == initial
    assert page.locator("#studio-preview canvas").count() == 0
    page.wait_for_function("closedCanvas.getContext('webgl').isContextLost()")
    open_studio()
    assert pixels()["image"] == a["image"]
    page.click("#studio-toggle")
    assert snapshot() == initial

    # Imported images stay on the original layer and get a clear demo-material notice.
    evaluate("""async ()=>{
      const img=new Image();img.src=cv.toDataURL();await img.decode();
      state[1].img=img;state[1].paneCount=1;sync();
    }""")
    imported=snapshot()
    open_studio()
    assert "Загруженные фото" in page.locator("#studio-notice").inner_text()
    assert pixels()["image"] != a["image"]
    page.click("#studio-toggle")
    assert snapshot() == imported
    assert not errors, errors
    assert not external, external

    # Disable only WebGL in a separate page; 2D Canvas must still function.
    fallback=browser.new_page()
    fallback_errors=[]
    fallback.on("pageerror", lambda e:fallback_errors.append(str(e)))
    fallback.add_init_script("""(() => {
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type.startsWith('webgl') ? null : get.call(this,type,...args);
      };
    })();""")
    fallback.goto(url)
    before=fallback.evaluate("cv.toDataURL()")
    fallback.click("#studio-toggle")
    fallback.wait_for_function("document.getElementById('studio-status').textContent.includes('WebGL недоступен')")
    assert fallback.locator("#studio-front").is_disabled()
    fallback.click("#studio-toggle")
    assert fallback.locator("#editor-2d").is_visible()
    assert fallback.evaluate("cv.toDataURL()") == before
    assert not fallback_errors,fallback_errors
    print("PASS 3D studio: lazy offline WebGL, frontal and 30° view, white background, repeat open, 2D preserved, no-WebGL fallback")
    browser.close()
