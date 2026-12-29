"""Regression: slow local image/project decoding, image limits and mobile editing."""
import json
import os
import struct
import zlib
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()


def png(w, h, rgb):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + bytes(rgb) * w) * h)) + chunk(b"IEND", b""))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    ev = page.evaluate

    def upload(data):
        page.set_input_files("#file", {"name": "demo.png", "mimeType": "image/png", "buffer": data})

    # Delay the first real decoder, then let a newer photo finish first.
    ev("""()=>{
      const decode=Image.prototype.decode;
      window.slowStarted=false;window.slowFinished=false;
      Image.prototype.decode=async function(){
        if(!window.slowStarted){
          window.slowStarted=true;
          await new Promise(resolve=>window.releaseSlow=resolve);
          await decode.call(this);window.slowFinished=true;
        }else await decode.call(this);
      };
      window.restoreDecoder=()=>{Image.prototype.decode=decode;};
    }""")
    upload(png(12, 12, (220, 0, 0)))
    page.wait_for_function("window.slowStarted")
    upload(png(17, 15, (0, 220, 0)))
    page.wait_for_function("state[5].img?.naturalWidth===17")
    ev("()=>window.releaseSlow()")
    page.wait_for_function("window.slowFinished")
    ev("()=>window.restoreDecoder()")
    assert ev("state[5].img.naturalWidth") == 17
    assert ev("historyList.length") == 1
    before = ev("cv.toDataURL()")
    upload(png(9000, 1, (0, 0, 220)))
    page.wait_for_function("document.getElementById('status').textContent.includes('8192')")
    assert ev("state[5].img.naturalWidth") == 17 and ev("cv.toDataURL()") == before
    assert ev("historyList.length") == 1

    # Pause the real portable-project decoder after validation and edit the 2D scene.
    raw = json.dumps(ev("async()=>await portableProject.encode(state,sel)")).encode()
    ev("""()=>{
      const decode=portableProject.decode;
      window.projectStarted=false;
      portableProject.decode=async function(data){
        window.projectStarted=true;
        await new Promise(resolve=>window.releaseProject=resolve);
        return decode(data);
      };
      window.restoreProjectDecoder=()=>{portableProject.decode=decode;};
    }""")
    payload = {"name": "demo.curtain.json", "mimeType": "application/json", "buffer": raw}
    page.set_input_files("#project-file", payload)
    page.wait_for_function("window.projectStarted")
    prior_x = ev("state[5].x")
    page.locator("#layers button").first.click()
    x_field = page.locator('input[aria-label="По горизонтали в пикселях"]')
    x_field.fill(str(prior_x + 10)); x_field.press("Enter")
    edited = ev("cv.toDataURL()")
    history = ev("historyList.length")
    ev("()=>window.releaseProject()")
    page.wait_for_function("!document.getElementById('project-open').disabled")
    assert "изменилась" in page.locator("#project-status").inner_text()
    assert ev("state[5].x") == prior_x + 10 and ev("cv.toDataURL()") == edited
    assert ev("historyList.length") == history
    ev("()=>window.restoreProjectDecoder()")
    page.set_input_files("#project-file", payload)
    page.wait_for_function("!document.getElementById('project-open').disabled")
    assert "Проект открыт" in page.locator("#project-status").inner_text()
    assert ev("cv.toDataURL()") == before
    page.click("#undo")
    assert ev("cv.toDataURL()") == edited

    page.set_viewport_size({"width": 390, "height": 844})
    assert ev("document.documentElement.scrollWidth <= innerWidth+1")
    with page.expect_download() as download:
        page.click("#export")
    assert struct.unpack(">II", download.value.path().read_bytes()[16:24]) == (1080, 1080)
    assert not errors, errors
    print("PASS editor stability: latest photo, portable limits, interrupted project load, Undo, mobile PNG")
    browser.close()
