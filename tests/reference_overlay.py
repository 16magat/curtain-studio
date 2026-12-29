"""Offline browser regression and optional four real demo screens."""
import base64
import json
import os
import struct
import zlib
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.environ.get("REFERENCE_DEMO_DIR")


def png(w, h):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + b"\x92\x60\x30" * w) * h)) + chunk(b"IEND", b""))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width": 1440, "height": 1100}, accept_downloads=True)
    page.set_default_timeout(30000)
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.context.set_offline(True)
    page.goto(url)
    ev = page.evaluate
    overlay = page.locator("#reference-overlay")
    preview = page.locator(".preview-canvas")
    reference = overlay.locator("img")
    controls = page.locator("#reference-controls")
    status = page.locator("#reference-status")
    toggle = page.locator("#reference-visible")
    page.locator("#reference-panel summary").click()
    assert not controls.is_visible() and not overlay.is_visible()

    def scene():
        return ev("({layers:JSON.stringify(state),history:JSON.stringify(historyList),selected:sel,pixels:cv.toDataURL()})")

    def value(key, v):
        page.locator("#reference-" + key).fill(str(v))
        assert page.locator("#reference-" + key + "-value").inner_text() == str(v) + (" px" if key in ("x", "y") else " %")

    def fixture(w, h, mime):
        data = ev("""([w,h,mime])=>{
          const c=document.createElement('canvas');c.width=w;c.height=h;
          const x=c.getContext('2d');x.fillStyle='#387c96';x.fillRect(0,0,w,h);
          x.fillStyle='#d5a77a';x.fillRect(0,0,w/3,h/2);return c.toDataURL(mime,.92);
        }""", [w, h, mime])
        assert data.startswith("data:" + mime + ";"), data[:40]
        return base64.b64decode(data.split(",", 1)[1])

    def payload(name, data, mime="image/png"):
        return {"name": name, "mimeType": mime, "buffer": data}

    def load(name, data, mime="image/png", success=True):
        page.set_input_files("#reference-file", payload(name, data, mime))
        if success:
            page.wait_for_function("n=>document.getElementById('reference-name').textContent===n", arg=name)
            assert status.inner_text() == "Референс загружен."
        else:
            page.wait_for_function("document.getElementById('reference-status').textContent.startsWith('Не удалось')")

    def geometry(w, h, scale=100, dx=0, dy=0):
        result = ev("""()=>{
          const c=cv.getBoundingClientRect(),o=document.getElementById('reference-overlay'),i=o.querySelector('img');
          const r=i.getBoundingClientRect(),b=o.getBoundingClientRect();
          return {width:r.width/c.width,height:r.height/c.height,
            x:(r.x+r.width/2-c.x)/c.width,y:(r.y+r.height/2-c.y)/c.height,
            clip:getComputedStyle(o).overflow,events:getComputedStyle(i).pointerEvents,
            cover:Math.abs(c.x-b.x)+Math.abs(c.y-b.y)+Math.abs(c.width-b.width)+Math.abs(c.height-b.height)};
        }""")
        expect = [w/max(w,h)*scale/100, h/max(w,h)*scale/100, .5+dx/1080, .5+dy/1080]
        assert all(abs(result[k]-v)<.003 for k,v in zip(("width","height","x","y"),expect)), (result,expect)
        assert result["clip"] == "hidden" and result["events"] == "none" and result["cover"] < 1

    def download(button):
        with page.expect_download(timeout=60000) as dl:
            page.click(button)
        return dl.value.path().read_bytes()

    def export(mime):
        page.select_option("#export-format", mime)
        return download("#export")

    def screenshot(name):
        if demo:
            dest=Path(demo);dest.mkdir(parents=True,exist_ok=True)
            preview.screenshot(path=dest/name)

    initial = scene()
    screenshot("01-original.png")
    # Use the program's own 2D demo, shifted in an independent local Canvas, as a reference.
    shifted = ev("""()=>{const c=document.createElement('canvas');c.width=c.height=1080;
      const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,1080,1080);
      x.drawImage(cv,30,0);return c.toDataURL('image/png').split(',')[1];}""")
    load("demo-shifted.png", base64.b64decode(shifted))
    assert controls.is_visible() and overlay.is_visible() and toggle.is_checked()
    assert page.locator("#reference-opacity").input_value() == "40"
    screenshot("02-reference-40.png")
    value("x", -30)
    screenshot("03-aligned.png")
    exported = export("image/png")
    if demo:
        (Path(demo)/"04-export.png").write_bytes(exported)
    assert scene() == initial

    load("wide.png", fixture(100,50,"image/png"));geometry(100,50)
    for a in (0,40,50,100):
        value("opacity",a)
        assert float(reference.evaluate("e=>getComputedStyle(e).opacity")) == a/100
    value("scale",150);value("x",108);value("y",-216);geometry(100,50,150,108,-216)
    value("scale",25);geometry(100,50,25,108,-216)
    value("scale",300);geometry(100,50,300,108,-216)
    page.click("#reference-reset");geometry(100,50)
    assert page.locator("#reference-opacity").input_value() == "100"
    page.locator("#reference-scale").focus();page.keyboard.press("ArrowRight")
    assert page.locator("#reference-scale").input_value()=="101" and scene()==initial
    toggle.uncheck(); assert not overlay.is_visible();toggle.check();assert overlay.is_visible()
    first_url = reference.get_attribute("src")
    ev("""()=>{window.revokedReferenceURLs=[];const revoke=URL.revokeObjectURL;
      URL.revokeObjectURL=function(url){revokedReferenceURLs.push(url);return revoke.call(URL,url);};}""")
    load("tall.jpg", fixture(60,120,"image/jpeg"),"image/jpeg");geometry(60,120)
    assert first_url in ev("revokedReferenceURLs")
    load("square.webp", fixture(100,100,"image/webp"),"image/webp");geometry(100,100)
    kept=reference.get_attribute("src")
    for name,data in (("broken.png",b"not an image"),("huge.png",png(9000,1)),("truncated.png",png(100,100)[:33])):
        load(name,data,success=False)
        assert reference.get_attribute("src")==kept
    # Delay the first decoder, then use a newer selection. Superseded URLs must be released.
    slow_data = fixture(71,37,"image/png")
    fast_data = fixture(83,51,"image/png")
    ev("""()=>{const decode=Image.prototype.decode;window.slowStarted=false;window.slowFinished=false;
      Image.prototype.decode=async function(){
        if(!window.slowStarted){window.slowStarted=true;await new Promise(r=>window.releaseSlow=r);
          try { await decode.call(this); } finally { window.slowFinished=true; }
        }else await decode.call(this);
      };window.restoreDecoder=()=>{Image.prototype.decode=decode;};}""")
    page.set_input_files("#reference-file",payload("slow.png",slow_data))
    page.wait_for_function("window.slowStarted")
    load("fast.png",fast_data)
    ev("()=>window.releaseSlow()")
    page.wait_for_function("window.slowFinished")
    ev("()=>window.restoreDecoder()")
    assert page.locator("#reference-name").inner_text()=="fast.png"
    geometry(83,51)
    assert scene()==initial

    # Exact same encoded bytes at 100% reference opacity versus hidden reference.
    load("opaque.png",fixture(108,108,"image/png"));value("opacity",100)
    for mime in ("image/png","image/jpeg","image/webp"):
        toggle.check();a=export(mime);toggle.uncheck();b=export(mime)
        assert a==b, f"{mime}: overlay leaked into export"
        assert a, mime
    toggle.check()
    # The overlay is not in the portable file or the preset, and a project can be reopened.
    with_reference=download("#project-save")
    toggle.uncheck();without_reference=download("#project-save");toggle.check()
    assert json.loads(with_reference)==json.loads(without_reference)
    assert b"opaque.png" not in with_reference
    page.fill("#custom-preset-name","Reference regression")
    page.click("#custom-preset-save")
    assert ev("Object.keys(localStorage).some(k=>localStorage.getItem(k).includes('Reference regression'))")
    assert not ev("Object.keys(localStorage).some(k=>localStorage.getItem(k).includes('opaque.png'))")
    page.set_input_files("#project-file",payload("same.curtain.json",with_reference,"application/json"))
    page.wait_for_function("document.getElementById('project-status').textContent.includes('Проект открыт')")
    assert reference.get_attribute("src") and overlay.is_visible()
    # Under a fully opaque overlay, mouse input continues to reach the original Canvas.
    preview.scroll_into_view_if_needed()
    box=preview.bounding_box();x=box["x"]+box["width"]/2;y=box["y"]+box["height"]/2
    assert ev("([x,y])=>document.elementFromPoint(x,y)===cv", [x,y])
    before_x=ev("state[sel].x");history=ev("historyList.length")
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+20,y);page.mouse.up()
    page.wait_for_function("drag===null")
    assert ev("state[sel].x")>before_x and ev("historyList.length")==history+1
    page.click("#undo");assert ev("state[sel].x")==before_x and overlay.is_visible()
    assert page.locator("#reference-opacity").input_value()=="100"
    # Reference and controls disappear in 3D and return with unchanged state.
    before_src=reference.get_attribute("src")
    before_scene=scene()
    page.click("#studio-toggle")
    page.wait_for_function("!document.getElementById('studio-front').disabled",timeout=60000)
    assert not overlay.is_visible() and not page.locator("#reference-panel").is_visible()
    page.click("#studio-toggle")
    assert overlay.is_visible() and reference.get_attribute("src")==before_src and scene()==before_scene
    value("scale",150);value("x",108);value("y",-216)
    for width in (1024,390,360):
        page.set_viewport_size({"width":width,"height":844})
        geometry(108,108,150,108,-216)
        assert ev("document.documentElement.scrollWidth <= innerWidth+1"), width
    current_url=reference.get_attribute("src")
    page.click("#reference-remove")
    assert not overlay.is_visible() and not controls.is_visible() and current_url in ev("revokedReferenceURLs")
    assert not errors,errors
    assert not external,external
    page.reload()
    assert not overlay.is_visible() and reference.count()==0
    browser.close()
    print("PASS reference overlay: formats, geometry, opacity, stale loads, invalid files, exact exports, projects, presets, Undo, 3D, mobile and offline")
