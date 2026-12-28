"""Portable project: local uploads, exact offline roundtrip, Undo, invalid input."""
import base64
import copy
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
target = Path(os.environ.get("EDITOR", root / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    errors, external_requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: external_requests.append(r.url)
            if r.url.startswith(("http:", "https:")) else None)
    page.context.route(re.compile(r"^https?://"), lambda route: route.abort())
    page.goto(target.resolve().as_uri())
    evaluate = page.evaluate

    def fixture(mime, color):
        result = evaluate("""([mime,color])=>{
          const canvas=document.createElement('canvas');canvas.width=160;canvas.height=120;
          const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,110,120);
          ctx.fillStyle='#459dc6';ctx.fillRect(10,10,75,60);
          return canvas.toDataURL(mime,.91);
        }""", [mime, color])
        assert result.startswith("data:" + mime), result[:32]
        return base64.b64decode(result.split(",", 1)[1])

    def upload(i, selector, key, mime, color):
        evaluate("i=>{sel=i;sync()}", i)
        data = fixture(mime, color)
        page.set_input_files(selector, {"name":"demo."+mime.split("/")[1],
            "mimeType":mime,"buffer":data})
        page.wait_for_function("([i,key])=>!!state[i][key]", arg=[i,key])
        return base64.b64encode(data).decode()

    original = {}
    original[0,"img"] = upload(0,"#file","img","image/jpeg","#d7c6af")
    original[1,"exteriorImg"] = upload(1,"#exterior-file","exteriorImg","image/webp","#567c38")
    original[2,"sillTexture"] = upload(2,"#sill-texture-file","sillTexture","image/png","#9e6946")
    original[3,"img"] = upload(3,"#file","img","image/png","#724918")
    original[4,"img"] = upload(4,"#file","img","image/webp","#cccccc")
    original[5,"img"] = upload(5,"#file","img","image/png","#9c235c")
    evaluate("""()=>{
      Object.assign(state[1],{paneCount:1,exteriorBlur:12,handleHeight:64,color:'#383e42',w:690});
      Object.assign(state[2],{w:800,h:42,a:88,color:'#ab957b'});
      Object.assign(state[4],{x:170,y:100,w:660,h:760,a:47,sillOffset:23,hidden:true});
      Object.assign(state[5],{x:205,y:82,w:700,h:700,brightness:143,a:91,
        flipHorizontal:true,locked:true,ratio:1,sillOffset:-13});sel=1;sync();
    }""")
    before = evaluate("cv.toDataURL()")
    with page.expect_download() as dl:
        page.click("#project-save")
    download = dl.value
    assert download.suggested_filename.endswith(".curtain.json")
    raw = download.path().read_bytes()
    data = json.loads(raw)
    assert data["format"] == "curtain-studio" and data["version"] == 1
    assert data["selected"] == 1 and len(data["layers"]) == 6
    for (i,key), payload in original.items():
        assert data["layers"][i][key]["base64"] == payload, (i,key)
    assert data["layers"][1]["paneCount"] == 1
    assert data["layers"][1]["exteriorBlur"] == 12
    assert data["layers"][5]["flipHorizontal"] and data["layers"][5]["locked"]

    def load(payload, success):
        page.set_input_files("#project-file", {"name":"demo.curtain.json",
            "mimeType":"application/json","buffer":payload})
        page.wait_for_function("!document.getElementById('project-open').disabled")
        status = page.locator("#project-status").inner_text()
        assert ("Проект открыт" if success else "Не удалось открыть") in status, status

    # Fresh page with no external network: exact pixel roundtrip and all properties.
    page.reload()
    demo = evaluate("cv.toDataURL()")
    assert demo != before
    load(raw, True)
    assert evaluate("cv.toDataURL()") == before
    assert evaluate("sel === 1 && state[1].paneCount===1 && state[5].locked")
    assert evaluate("historyList.length") == 1
    with page.expect_download() as dl:
        page.click("#project-save")
    assert json.loads(dl.value.path().read_bytes()) == data
    # Export of restored scene in all existing formats.
    for mime, sig in [("image/png",b"\x89PNG"),("image/jpeg",b"\xff\xd8"),("image/webp",b"RIFF")]:
        page.select_option("#export-format",mime)
        with page.expect_download() as dl:
            page.click("#export")
        assert dl.value.path().read_bytes().startswith(sig)
    # Undo the open, then reopen and verify ordinary editing is still available.
    page.click("#undo")
    assert evaluate("cv.toDataURL()") == demo
    load(raw,True)
    page.select_option("#window-panes","2")
    assert evaluate("state[1].paneCount") == 2 and evaluate("cv.toDataURL()") != before
    page.click("#undo")
    assert evaluate("cv.toDataURL()") == before
    # Applying and undoing a preset keeps embedded image objects.
    page.fill("#custom-preset-name","Portable demo")
    page.click("#custom-preset-save")
    page.select_option("#window-panes","2")
    page.click("#custom-preset-apply")
    assert evaluate("cv.toDataURL()") == before

    bad_files = [b"", b"{invalid json", b"[]"]
    for change in (
        lambda d: d.update(version=99),
        lambda d: d.update(selected=6),
        lambda d: d["layers"].pop(),
        lambda d: d["layers"][1].update(paneCount=3),
        lambda d: d["layers"][5].update(x=1000000),
        lambda d: d["layers"][0]["img"].update(base64="https://example.com/image.jpg"),
        lambda d: d["layers"][0]["img"].update(mime="image/svg+xml"),
        lambda d: d["layers"][0]["img"].update(width=100000),
        lambda d: d["layers"][0]["img"].update(width=100),
        lambda d: d["layers"][4]["img"].update(base64="AAAA"),
        lambda d: d["layers"][1].update(name="<img src=x onerror=alert(1)>"),
        lambda d: d["layers"][1].update(__proto__={"hidden":True}),
        lambda d: d["layers"][0]["img"].update(mime="image/png"),
    ):
        bad = copy.deepcopy(data)
        change(bad)
        bad_files.append(json.dumps(bad).encode())
    for bad in bad_files:
        prior = evaluate("({scene:cv.toDataURL(),history:historyList.length,sel})")
        load(bad, False)
        assert evaluate("({scene:cv.toDataURL(),history:historyList.length,sel})") == prior
    assert not errors, errors
    assert not external_requests, external_requests
    # Optional synthetic demo file for manual review (no private photos).
    if os.getenv("PORTABLE_DEMO"):
        Path(os.environ["PORTABLE_DEMO"]).write_bytes(raw)
    print("PASS portable project: offline roundtrip, original images, Undo, presets, exports, invalid files")
    browser.close()
