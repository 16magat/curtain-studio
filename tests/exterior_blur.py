"""Chromium regression: real Canvas blur, sharp frame, presets and exports."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
target = Path(os.environ.get("EDITOR", root / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(target.resolve().as_uri())
    evaluate = page.evaluate
    slider = page.locator("#exterior-blur")
    assert not slider.is_visible()
    evaluate("""() => {
      sel = 1;
      state.forEach((o,i) => o.hidden = i !== 1);
      sync();
      window.snapshot = () => c.getImageData(0,0,1080,1080).data;
      window.remember = () => window.baselinePixels = snapshot();
      window.compare = () => {
        const {x,y,w,h} = state[1];
        const d = Math.min(w,h)*.049;
        const data = snapshot();
        let inside = 0, outside = 0;
        for (let py=0;py<1080;py++) for (let px=0;px<1080;px++) {
          const xx=px-x, yy=py-y;
          const inPane = margin => yy>d+margin && yy<h-d-margin &&
            ((xx>d+margin && xx<w/2-d-margin) ||
             (xx>w/2+d+margin && xx<w-d-margin));
          const i=(py*1080+px)*4;
          if (data[i]===baselinePixels[i] && data[i+1]===baselinePixels[i+1] &&
              data[i+2]===baselinePixels[i+2] && data[i+3]===baselinePixels[i+3]) continue;
          if (inPane(2)) inside++;
          else if (!inPane(-2)) outside++;
        }
        return {inside,outside};
      };
      window.framePixels = () => {
        const {x,y,w,h,handleHeight} = state[1];
        const d=Math.min(w,h)*.049;
        return [[d/2,h/2],[w/2,h/2],[w/2,d/2],
          [w/2-d/2,h*handleHeight/100+10],[w/2+d/2,h*handleHeight/100+10]]
          .map(([px,py])=>Array.from(c.getImageData(Math.floor(x+px),Math.floor(y+py),1,1).data));
      };
    }""")
    assert slider.is_visible() and slider.input_value() == "0"
    assert slider.get_attribute("min") == "0" and slider.get_attribute("max") == "20"
    assert all(pixel[3] == 255 for pixel in evaluate("framePixels()"))

    def set_blur(value):
        slider.fill(str(value))
        assert page.locator("#exterior-blur-value").inner_text() == f"{value} px"
        assert evaluate("state[1].exteriorBlur") == value

    def fixture(solid=False):
        url = evaluate("""solid => {
          const canvas=document.createElement('canvas');canvas.width=640;canvas.height=720;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle=solid?'#14283c':'#111111';ctx.fillRect(0,0,640,720);
          if(!solid){ctx.fillStyle='#eeeeee';for(let x=0;x<640;x+=64)ctx.fillRect(x,0,32,720);}
          return canvas.toDataURL();
        }""", solid)
        return base64.b64decode(url.split(",",1)[1])

    def upload(data):
        evaluate("window.previousExterior = state[1].exteriorImg")
        page.set_input_files("#exterior-file", {
            "name": "synthetic.png", "mimeType": "image/png", "buffer": data,
        })
        page.wait_for_function("state[1].exteriorImg && state[1].exteriorImg !== window.previousExterior")
        assert "Пейзаж загружен" in page.locator("#exterior-status").inner_text()

    # Demo: exactly the same outside of the panes, only extra blur inside.
    demo_frame = evaluate("framePixels()")
    evaluate("remember()")
    for value in (12, 20):
        set_blur(value)
        diff = evaluate("compare()")
        assert diff["inside"] > 1000 and diff["outside"] == 0, diff
        assert evaluate("framePixels()") == demo_frame
    set_blur(0)
    assert evaluate("compare()") == {"inside": 0, "outside": 0}

    # Uniform dark photo: no transparent/light bands even adjacent to glass edges.
    upload(fixture(solid=True))
    evaluate("remember()")
    for value in (12, 20):
        set_blur(value)
        samples = evaluate("""() => {
          const {x,y,w,h}=state[1],d=Math.min(w,h)*.049;
          const points=[];
          for(const px of [d+2,w/2-d-3,w/2+d+2,w-d-3])
            for(const py of [d+2,h/2,h-d-3])
              points.push(Array.from(c.getImageData(Math.floor(x+px),Math.floor(y+py),1,1).data));
          return points;
        }""")
        assert all(all(abs(a-b)<=3 for a,b in zip(pixel,[20,40,60,255])) for pixel in samples), samples
        assert evaluate("compare().outside") == 0

    # Stripes: real blur progressively reduces contrast, not merely an opacity overlay.
    upload(fixture())
    set_blur(0)
    evaluate("remember()")
    contrast = []
    for value in (0,12,20):
        set_blur(value)
        contrast.append(evaluate("""() => {
          const {x,y,w,h}=state[1],d=Math.min(w,h)*.049;
          const start=Math.ceil(x+d+80), end=Math.floor(x+w/2-d-60);
          const data=c.getImageData(start,Math.floor(y+h*.35),end-start,1).data;
          const values=Array.from(data).filter((_,i)=>i%4===0);
          const mean=values.reduce((a,b)=>a+b,0)/values.length;
          return Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length);
        }"""))
        assert evaluate("compare().outside") == 0
        assert evaluate("framePixels()") == demo_frame
    assert contrast[0]>80 and contrast[0]>contrast[1]>contrast[2], contrast

    # Undo groups a slider gesture, restores the input and redraws identical pixels.
    set_blur(0)
    evaluate("remember()")
    history = evaluate("historyList.length")
    # History may already have reached the limit of 18 entries.
    evaluate("""() => {
       const input=$('exterior-blur');
       for(const n of [4,8,12]){input.value=n;input.dispatchEvent(new Event('input'));}
       input.dispatchEvent(new Event('change'));
    }""")
    assert evaluate("historyList.length") == min(18,history+1)
    assert slider.input_value() == "12"
    page.click("#undo")
    assert slider.input_value() == "0" and evaluate("compare().inside") == 0
    set_blur(12)
    evaluate("window.currentExterior = state[1].exteriorImg")
    page.fill("#custom-preset-name", "Blur regression")
    page.click("#custom-preset-save")
    set_blur(20)
    page.click("#custom-preset-apply")
    assert slider.input_value() == "12" and evaluate("state[1].exteriorImg === currentExterior")
    page.click("#undo")
    assert slider.input_value() == "20"
    evaluate("""() => { state[1].w=550;state[1].h=480;sync(); }""")
    assert slider.input_value() == "20"
    assert all(pixel[3] == 255 for pixel in evaluate("framePixels()"))

    # Export all formats, decode actual downloaded pixels and compare the sharp frame
    # and blurred glass with the preview. PNG is lossless; JPEG/WebP allow compression.
    for mime, ext in [("image/png","png"),("image/jpeg","jpg"),("image/webp","webp")]:
        page.select_option("#export-format",mime)
        with page.expect_download() as dl:
            page.click("#export")
        assert dl.value.suggested_filename.endswith("."+ext)
        binary=dl.value.path().read_bytes()
        assert (binary.startswith(b"\x89PNG\r\n\x1a\n") if ext=="png" else
                binary.startswith(b"\xff\xd8\xff") if ext=="jpg" else
                binary[:4]==b"RIFF" and binary[8:12]==b"WEBP")
        result=evaluate("""async ({data,mime}) => {
          const bytes=Uint8Array.from(atob(data),s=>s.charCodeAt(0));
          const image=await createImageBitmap(new Blob([bytes],{type:mime}));
          const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
          const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
          const {x,y,w,h}=state[1], d=Math.min(w,h)*.049;
          const errors=[[d/2,h/2],[w/2,h/2],[w*.25,h*.3],[w*.75,h*.6]].map(([px,py])=>{
            const ix=Math.floor(x+px),iy=Math.floor(y+py);
            const a=c.getImageData(ix,iy,1,1).data,b=ctx.getImageData(ix,iy,1,1).data;
            return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
          });
          return {size:[image.width,image.height], errors};
        }""", {"data":base64.b64encode(binary).decode(),"mime":mime})
        assert result["size"] == [1080,1080] and max(result["errors"]) <= (0 if ext=="png" else 30), result

    # Loading a full window photo bypasses exterior blur; lock disables the slider.
    page.click("#lock")
    assert slider.is_disabled()
    page.click("#lock")
    page.set_input_files("#file", {"name":"window.png","mimeType":"image/png","buffer":fixture()})
    page.wait_for_function("!!state[1].img")
    assert not slider.is_visible()
    before=evaluate("cv.toDataURL()")
    evaluate("state[1].exteriorBlur=0;draw()")
    assert evaluate("cv.toDataURL()") == before
    assert not errors, errors
    print("PASS exterior blur: 0/12/20 px, real pixel contrast, intact frame, edge padding, Undo, presets and PNG/JPEG/WebP exports")
    browser.close()
