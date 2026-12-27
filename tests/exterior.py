"""Browser regression test: synthetic PNG/JPEG/WebP exterior images, no external assets."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

target = Path(os.environ.get("EDITOR", Path(__file__).resolve().parents[1] / "index.html"))
with sync_playwright() as p:
    # Force a software Canvas for reproducible pixel readback on headless macOS.
    browser = p.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"],
    )
    page = browser.new_page(viewport={"width": 1280, "height": 840})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(target.resolve().as_uri())
    evaluate = page.evaluate
    probe = evaluate("""() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 4;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(0,0,4,4);
        return Array.from(ctx.getImageData(1,1,1,1).data);
    }""")
    assert probe == [255,0,0,255], ("Canvas readback unavailable", probe)
    panel = page.locator("#window-exterior")
    status = page.locator("#exterior-status")
    assert not panel.is_visible()
    # Isolate the window for pixel comparisons using only synthetic demo data.
    evaluate("""() => {
        sel = 1;
        state.forEach((o,i) => o.hidden = i !== 1);
        sync();
    }""")
    assert panel.is_visible()
    assert page.locator("#exterior-reset").is_disabled()
    other_layers = evaluate("JSON.stringify(state.filter((_,i) => i !== 1))")

    def frame_pixels():
        return evaluate("""() => {
            const {x,y,w,h,handleHeight} = state[1];
            const d = Math.min(w,h)*.049;
            const pixel = (px,py) => Array.from(c.getImageData(
                Math.floor(x+px), Math.floor(y+py),1,1).data);
            return [pixel(d/2,h/2),pixel(w/2,h/2),
                pixel(w/2-d/2,h*handleHeight/100+10),
                pixel(w/2+d/2,h*handleHeight/100+10)];
        }""")

    def fixture(width, height, mime):
        url = evaluate("""({width,height,mime}) => {
            const cv = document.createElement("canvas");
            cv.width=width; cv.height=height;
            const ctx=cv.getContext("2d");
            for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
                ctx.fillStyle = `rgb(${20+i*60},${20+j*60},${200-i*30-j*15})`;
                ctx.fillRect(i*width/4,j*height/4,width/4,height/4);
            }
            return cv.toDataURL(mime, 1);
        }""", {"width":width,"height":height,"mime":mime})
        assert url.startswith("data:"+mime+";")
        return base64.b64decode(url.split(",",1)[1])

    def check_cover(iw, ih):
        result = evaluate("""({iw,ih}) => {
            const {x,y,w,h} = state[1];
            const d = Math.min(w,h)*.049;
            const s = Math.max((w-2*d)/iw,(h-2*d)/ih);
            const left=(w-iw*s)/2, top=(h-ih*s)/2;
            let checked=0;
            const mismatches=[];
            for(const fx of [.19,.33,.67,.81]) for(const fy of [.19,.33,.67,.81]) {
                const px=Math.floor(x+w*fx), py=Math.floor(y+h*fy);
                const u=(px-x-left)/s, v=(py-y-top)/s;
                const cellX=u*4/iw, cellY=v*4/ih;
                if(Math.abs(cellX-Math.round(cellX))<.07 ||
                   Math.abs(cellY-Math.round(cellY))<.07) continue;
                const i=Math.floor(cellX), j=Math.floor(cellY);
                const expected=[20+i*60,20+j*60,200-i*30-j*15,255];
                const actual=Array.from(c.getImageData(px,py,1,1).data);
                if(actual.some((a,k)=>Math.abs(a-expected[k])>30))
                    mismatches.push({actual,expected,fx,fy});
                checked++;
            }
            return {checked,mismatches,outside:c.getImageData(x-5,y-5,1,1).data[3]};
        }""", {"iw":iw,"ih":ih})
        assert result["checked"] >= 4
        assert not result["mismatches"], result
        assert result["outside"] == 0

    frame = frame_pixels()
    assert all(pixel[3] == 255 for pixel in frame), {
        "message": "Default window frame is not opaque before exterior import",
        "pixels": frame,
        "window": evaluate("JSON.stringify(state[1])"),
        "canvas": evaluate("[cv.width, cv.height, c.globalAlpha, c.isContextLost?.()]"),
        "page_errors": errors,
    }
    last_data = None
    for width,height,mime,ext in [(800,200,"image/png","png"),
            (200,800,"image/jpeg","jpg"), (500,500,"image/webp","webp")]:
        last_data = fixture(width,height,mime)
        evaluate("window.previousExterior = state[1].exteriorImg")
        page.set_input_files("#exterior-file", {
            "name":"demo."+ext,"mimeType":mime,"buffer":last_data,
        })
        page.wait_for_function("state[1].exteriorImg && state[1].exteriorImg !== window.previousExterior")
        assert "Пейзаж загружен" in status.inner_text()
        assert frame_pixels() == frame
        check_cover(width,height)
    assert evaluate("JSON.stringify(state.filter((_,i) => i !== 1))") == other_layers

    # Resize the window and recompute the crop from the same original image.
    evaluate("""() => { state[1].w = 650; state[1].h = 400; sync(); }""")
    check_cover(500,500)
    before_reset = evaluate("cv.toDataURL()")
    page.click("#exterior-reset")
    assert not evaluate("!!state[1].exteriorImg")
    assert evaluate("cv.toDataURL()") != before_reset
    page.click("#undo")
    assert evaluate("cv.toDataURL()") == before_reset

    # The current Canvas, including the exterior, is exported in all three formats.
    for mime,ext in [("image/png","png"),("image/jpeg","jpg"),("image/webp","webp")]:
        page.select_option("#export-format",mime)
        with page.expect_download() as dl:
            page.click("#export")
        assert dl.value.suggested_filename.endswith("."+ext)
        data = dl.value.path().read_bytes()
        if mime == "image/png":
            assert data.startswith(b"\x89PNG\r\n\x1a\n")
        elif mime == "image/jpeg":
            assert data.startswith(b"\xff\xd8\xff")
        else:
            assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"
        result = evaluate("""async ({data,mime}) => {
            const bytes=Uint8Array.from(atob(data), s=>s.charCodeAt(0));
            const img=await createImageBitmap(new Blob([bytes],{type:mime}));
            const canvas=document.createElement("canvas");
            canvas.width=img.width;canvas.height=img.height;
            const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0);
            const {x,y,w,h}=state[1];
            const px=Math.floor(x+w*.22),py=Math.floor(y+h*.22);
            const a=Array.from(c.getImageData(px,py,1,1).data);
            const b=Array.from(ctx.getImageData(px,py,1,1).data);
            return {size:[img.width,img.height],near:a.every((v,i)=>Math.abs(v-b[i])<=35)};
        }""", {"data":base64.b64encode(data).decode(),"mime":mime})
        assert result["size"] == [1080,1080] and result["near"], result

    # Error and ready-made window image isolation.
    page.set_input_files("#exterior-file", {
        "name":"broken.png","mimeType":"image/png","buffer":b"not an image",
    })
    page.wait_for_function('document.getElementById("exterior-status").textContent.includes("Не удалось")')
    assert evaluate("cv.toDataURL()") == before_reset
    page.set_input_files("#file", {
        "name":"window.webp","mimeType":"image/webp","buffer":last_data,
    })
    page.wait_for_function("!!state[1].img")
    assert not panel.is_visible()
    page.click("#undo")
    assert panel.is_visible() and evaluate("!!state[1].exteriorImg && !state[1].img")
    assert evaluate("cv.toDataURL()") == before_reset
    assert not errors, errors
    print("PASS", target)
    browser.close()
